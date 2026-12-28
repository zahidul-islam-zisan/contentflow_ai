import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import {
  AiGenerationStatus,
  AiGenerationTaskType,
  AiHandoverPolicy,
  AiReplyMode,
  AutomationLogStatus,
  ConnectionStatus,
  ConversationStatus,
  MessageDeliveryStatus,
  MessageSender,
  NotificationTone,
  OutOfScopePolicy,
} from '../../generated/prisma/enums.js';
import { EncryptionService } from '../../common/crypto/encryption.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { GeminiService } from '../../integrations/gemini/gemini.service.js';
import { MetaMessagingService } from '../../integrations/meta/meta-messaging.service.js';
import { KnowledgeRetrievalMatchDto } from '../knowledge/dto/knowledge.dto.js';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  ApproveDraftReplyDto,
  AutomationLogResponseDto,
  AutomationOverviewResponseDto,
  ConversationDetailResponseDto,
  ConversationSummaryResponseDto,
  IngestIncomingMessageDto,
  IngestMessageResultDto,
  ListAutomationLogsDto,
  ListConversationsDto,
  MessageResponseDto,
  PaginatedAutomationLogsResponseDto,
  PaginatedConversationsResponseDto,
  SendHumanReplyDto,
  UpdateConversationDto,
} from './dto/inbox.dto.js';
import { toMessagingChannelResponse } from './messaging-channels.service.js';

const MAX_RAW_PAYLOAD_BYTES = 32_768;

const MESSAGE_SELECT = {
  id: true,
  conversationId: true,
  channelId: true,
  sender: true,
  deliveryStatus: true,
  replyModeUsed: true,
  bodyText: true,
  externalMessageId: true,
  confidenceScore: true,
  retrievedSources: true,
  isEdited: true,
  isApproved: true,
  approvedAt: true,
  sentAt: true,
  errorMessage: true,
  createdAt: true,
} satisfies Prisma.MessageSelect;

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function parseIsoDateOrNull(
  raw: string | undefined,
  label: string,
): Date | null {
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`${label} must be a valid ISO-8601 date.`);
  }
  return parsed;
}

function isWithinBusinessHours(
  timezone: string,
  startHHMM: string | null,
  endHHMM: string | null,
  now: Date,
): boolean {
  if (!startHHMM || !endHHMM) return true;
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(now);
    const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
    const currentHHMM = `${hour === '24' ? '00' : hour}:${minute}`;
    if (startHHMM <= endHHMM) {
      return currentHHMM >= startHHMM && currentHHMM <= endHHMM;
    }
    return currentHHMM >= startHHMM || currentHHMM <= endHHMM;
  } catch {
    return true;
  }
}

function buildGroundedDraft(
  matches: KnowledgeRetrievalMatchDto[],
  fallbackMessage: string | null,
  welcomeMessage: string | null,
  outOfHoursNotice: string | null,
): {
  bodyText: string;
  confidenceScore: number;
  retrievedSources: Array<{
    sourceId: string;
    sourceTitle: string;
    category: string;
    excerpt: string;
    score: number;
  }>;
} {
  const retrievedSources = matches.map((m) => ({
    sourceId: m.sourceId,
    sourceTitle: m.sourceTitle,
    category: m.category,
    excerpt: m.excerpt,
    score: m.score,
  }));

  if (outOfHoursNotice) {
    return {
      bodyText: outOfHoursNotice,
      confidenceScore: Math.max(0.8, matches[0]?.score ?? 0.8),
      retrievedSources,
    };
  }

  if (matches.length > 0 && matches[0]) {
    const top = matches[0];
    const greeting = welcomeMessage ? `${welcomeMessage} ` : '';
    return {
      bodyText: `${greeting}Based on our ${top.sourceTitle}: ${top.excerpt}`,
      confidenceScore: top.score,
      retrievedSources,
    };
  }

  return {
    bodyText:
      fallbackMessage ??
      'Thank you for reaching out to our team. An editor will review your message shortly.',
    confidenceScore: 0.35,
    retrievedSources: [],
  };
}

@Injectable()
export class MessagingInboxService {
  private readonly logger = new Logger(MessagingInboxService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly knowledgeService: KnowledgeService,
    private readonly notificationsService: NotificationsService,
    @Optional() private readonly geminiService?: GeminiService,
    @Optional() private readonly metaMessaging?: MetaMessagingService,
    @Optional() private readonly encryptionService?: EncryptionService,
  ) {}

  private async deliverOutboundMessageIfLive(input: {
    userId: string;
    channelId: string;
    recipientExternalId: string;
    messageId: string;
    bodyText: string;
  }): Promise<void> {
    if (
      !this.metaMessaging?.isLiveDeliveryEnabled() ||
      !this.encryptionService
    ) {
      return;
    }

    const channel = await this.prisma.messagingChannel.findFirst({
      where: { id: input.channelId, userId: input.userId },
      select: {
        channel: true,
        externalAccountId: true,
        encryptedAccessToken: true,
      },
    });
    if (!channel?.encryptedAccessToken) {
      return;
    }

    try {
      const accessToken = this.encryptionService.decrypt(
        channel.encryptedAccessToken,
      );
      const sent = await this.metaMessaging.sendTextMessage({
        platform: channel.channel,
        externalAccountId: channel.externalAccountId,
        accessToken,
        recipientId: input.recipientExternalId,
        text: input.bodyText,
      });
      await this.prisma.message.update({
        where: { id: input.messageId },
        data: { externalMessageId: sent.externalMessageId },
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Meta outbound delivery failed.';
      this.logger.warn(
        `Live outbound delivery failed for message ${input.messageId}: ${msg}`,
      );
      await this.prisma.message
        .update({
          where: { id: input.messageId },
          data: {
            deliveryStatus: MessageDeliveryStatus.FAILED,
            errorMessage: msg.slice(0, 1900),
          },
        })
        .catch(() => undefined);
      await this.prisma.automationLog
        .updateMany({
          where: { replyMessageId: input.messageId, userId: input.userId },
          data: {
            status: AutomationLogStatus.FAILED,
            errorMessage: msg.slice(0, 1900),
          },
        })
        .catch(() => undefined);
    }
  }

  private async generateGroundedAiReply(input: {
    userId: string;
    customerMessage: string;
    matches: KnowledgeRetrievalMatchDto[];
    channelName: string;
    welcomeMessage: string | null;
    fallbackMessage: string | null;
    outOfHoursNotice: string | null;
    aiTone?: string | null;
    recentHistory?: Array<{ sender: MessageSender; bodyText: string }>;
  }): Promise<{
    bodyText: string;
    confidenceScore: number;
    retrievedSources: Array<{
      sourceId: string;
      sourceTitle: string;
      category: string;
      excerpt: string;
      score: number;
    }>;
  }> {
    const fallbackDraft = buildGroundedDraft(
      input.matches,
      input.fallbackMessage,
      input.welcomeMessage,
      input.outOfHoursNotice,
    );

    if (
      input.outOfHoursNotice ||
      input.matches.length === 0 ||
      !this.geminiService?.isConfigured()
    ) {
      return fallbackDraft;
    }

    const tone = input.aiTone?.trim() || 'Friendly & professional';
    const contextBlocks = input.matches
      .map(
        (m, idx) =>
          `[Source ${idx + 1}: ${m.sourceTitle} (${Math.round(m.score * 100)}%)]\n${m.excerpt}`,
      )
      .join('\n\n');

    const historyText = (input.recentHistory ?? [])
      .slice(-4)
      .map((m) => `${m.sender === MessageSender.CUSTOMER ? 'Customer' : 'Agent'}: ${m.bodyText}`)
      .join('\n');

    const systemInstruction = [
      `You are the customer support AI assistant for "${input.channelName}" on ContentFlow AI.`,
      `Tone: ${tone}.`,
      'Answer strictly using ONLY the provided Knowledge Base sources.',
      'Do NOT invent prices, policies, dates, links, or facts not present in the sources.',
      'If the sources only partially answer the question, share the verified part clearly and offer human support for the rest.',
      'Reply in the same language the customer used (English or Bangla).',
      'Keep the reply concise, helpful, and natural for WhatsApp/Messenger (plain text, no JSON, no markdown headings).',
    ].join(' ');

    const prompt = [
      input.welcomeMessage ? `Brand greeting hint: ${input.welcomeMessage}` : '',
      historyText ? `Recent conversation:\n${historyText}` : '',
      `Verified Knowledge Base sources:\n${contextBlocks}`,
      `Customer message: ${input.customerMessage}`,
      'Write the reply directly:',
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const result = await this.geminiService.generateText({
        systemInstruction,
        prompt,
        temperature: 0.3,
        maxOutputTokens: 512,
      });

      await this.prisma.aiGenerationRun
        .create({
          data: {
            userId: input.userId,
            taskType: AiGenerationTaskType.GENERATE_REPLY,
            status: AiGenerationStatus.SUCCEEDED,
            modelName: result.modelName,
            tone,
            promptSummary: input.customerMessage.slice(0, 280),
            outputSnapshot: {
              reply: result.text,
              sources: fallbackDraft.retrievedSources.map((s) => s.sourceTitle),
            } as Prisma.InputJsonValue,
            promptTokens: result.promptTokens,
            completionTokens: result.completionTokens,
            durationMs: result.durationMs,
          },
        })
        .catch(() => undefined);

      return {
        bodyText: result.text,
        confidenceScore: fallbackDraft.confidenceScore,
        retrievedSources: fallbackDraft.retrievedSources,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini reply error';
      this.logger.warn(
        `Gemini grounded reply failed; using deterministic KB fallback: ${msg}`,
      );
      await this.prisma.aiGenerationRun
        .create({
          data: {
            userId: input.userId,
            taskType: AiGenerationTaskType.GENERATE_REPLY,
            status: AiGenerationStatus.FAILED,
            modelName: this.geminiService.getModelName(),
            tone,
            promptSummary: input.customerMessage.slice(0, 280),
            errorMessage: msg.slice(0, 1900),
          },
        })
        .catch(() => undefined);
      return fallbackDraft;
    }
  }

  private async lockOwnedConversation(
    tx: Prisma.TransactionClient,
    userId: string,
    conversationId: string,
  ) {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM conversations
      WHERE id = ${conversationId}::uuid AND user_id = ${userId}::uuid
      FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new NotFoundException('Conversation not found.');
    }
    const conversation = await tx.conversation.findFirst({
      where: { id: conversationId, userId },
      include: { messagingChannel: true },
    });
    if (!conversation) {
      throw new NotFoundException('Conversation not found.');
    }
    return conversation;
  }

  async ingestIncomingMessage(
    userId: string,
    channelId: string,
    dto: IngestIncomingMessageDto,
  ): Promise<IngestMessageResultDto> {
    if (dto.rawPayload !== undefined && dto.rawPayload !== null) {
      if (
        Buffer.byteLength(JSON.stringify(dto.rawPayload), 'utf8') >
        MAX_RAW_PAYLOAD_BYTES
      ) {
        throw new BadRequestException(
          'rawPayload exceeds the 32KB payload limit.',
        );
      }
    }

    const channelCheck = await this.prisma.messagingChannel.findFirst({
      where: { id: channelId, userId },
      select: { id: true, status: true },
    });
    if (!channelCheck) {
      throw new NotFoundException('Messaging channel not found.');
    }
    if (channelCheck.status !== ConnectionStatus.CONNECTED) {
      throw new BadRequestException(
        'Cannot ingest messages into a disconnected messaging channel.',
      );
    }

    const startedMs = Date.now();
    const [matches, prefs, channelMeta] = await Promise.all([
      this.knowledgeService.retrieveRelevantChunks(userId, dto.bodyText, 3),
      this.prisma.workspacePreference.findUnique({
        where: { userId },
        select: {
          aiHandoverPolicy: true,
          aiConfidenceThreshold: true,
          aiDefaultTone: true,
          notifyIncomingMessages: true,
          notifyPendingApprovals: true,
        },
      }),
      this.prisma.messagingChannel.findFirst({
        where: { id: channelId, userId },
        select: {
          displayName: true,
          isAutomationEnabled: true,
          welcomeMessage: true,
          fallbackMessage: true,
          businessHoursEnabled: true,
          businessHoursTimezone: true,
          businessHoursStart: true,
          businessHoursEnd: true,
          outOfHoursMessage: true,
        },
      }),
    ]);

    // Pre-generate the grounded Gemini reply OUTSIDE the DB transaction so no row locks wait on HTTP.
    let precomputedDraft: Awaited<
      ReturnType<MessagingInboxService['generateGroundedAiReply']>
    > | null = null;
    if (channelMeta?.isAutomationEnabled) {
      const preNow = new Date();
      const withinHours =
        !channelMeta.businessHoursEnabled ||
        isWithinBusinessHours(
          channelMeta.businessHoursTimezone,
          channelMeta.businessHoursStart,
          channelMeta.businessHoursEnd,
          preNow,
        );
      const outOfHoursNotice =
        !withinHours && channelMeta.outOfHoursMessage
          ? channelMeta.outOfHoursMessage
          : null;

      precomputedDraft = await this.generateGroundedAiReply({
        userId,
        customerMessage: dto.bodyText,
        matches,
        channelName: channelMeta.displayName,
        welcomeMessage: channelMeta.welcomeMessage,
        fallbackMessage: channelMeta.fallbackMessage,
        outOfHoursNotice,
        aiTone: prefs?.aiDefaultTone ?? null,
      });
    }

    let result: IngestMessageResultDto;
    let notifyChannelDisplayName = '';

    try {
      result = await this.prisma.$transaction(async (tx) => {
        const lockedCh = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM messaging_channels
          WHERE id = ${channelId}::uuid AND user_id = ${userId}::uuid
          FOR UPDATE
        `;
        if (lockedCh.length === 0) {
          throw new NotFoundException('Messaging channel not found.');
        }

        const channel = await tx.messagingChannel.findFirst({
          where: { id: channelId, userId },
        });
        if (!channel) {
          throw new NotFoundException('Messaging channel not found.');
        }
        if (channel.status !== ConnectionStatus.CONNECTED) {
          throw new BadRequestException(
            'Cannot ingest messages into a disconnected messaging channel.',
          );
        }
        notifyChannelDisplayName = channel.displayName;

        const now = new Date();
        let conversation = await tx.conversation.findUnique({
          where: {
            channelId_externalCustomerId: {
              channelId: channel.id,
              externalCustomerId: dto.externalCustomerId,
            },
          },
        });

        if (conversation) {
          await tx.$queryRaw`
            SELECT id FROM conversations
            WHERE id = ${conversation.id}::uuid
            FOR UPDATE
          `;
          conversation = await tx.conversation.update({
            where: { id: conversation.id },
            data: {
              customerName: dto.customerName,
              ...(dto.customerLocation !== undefined
                ? { customerLocation: dto.customerLocation }
                : {}),
              ...(dto.customerAvatarUrl !== undefined
                ? { customerAvatarUrl: dto.customerAvatarUrl }
                : {}),
              unreadCount: { increment: 1 },
              lastMessageAt: now,
              lastCustomerMessageAt: now,
            },
          });
        } else {
          conversation = await tx.conversation.create({
            data: {
              userId,
              channelId: channel.id,
              channel: channel.channel,
              externalCustomerId: dto.externalCustomerId,
              customerName: dto.customerName,
              customerLocation: dto.customerLocation ?? null,
              customerAvatarUrl: dto.customerAvatarUrl ?? null,
              status: channel.isAutomationEnabled
                ? ConversationStatus.AI_HANDLED
                : ConversationStatus.HUMAN_HANDLED,
              unreadCount: 1,
              firstContactAt: now,
              lastMessageAt: now,
              lastCustomerMessageAt: now,
            },
          });
        }

        const incomingMessage = await tx.message.create({
          data: {
            userId,
            conversationId: conversation.id,
            channelId: channel.id,
            sender: MessageSender.CUSTOMER,
            deliveryStatus: MessageDeliveryStatus.RECEIVED,
            bodyText: dto.bodyText,
            externalMessageId: dto.externalMessageId ?? null,
            isApproved: false,
            ...(dto.rawPayload !== undefined
              ? {
                  rawPayload:
                    dto.rawPayload === null
                      ? Prisma.JsonNull
                      : (dto.rawPayload as Prisma.InputJsonValue),
                }
              : {}),
          },
          select: MESSAGE_SELECT,
        });

        let aiRepliesIncrement = 0;
        let generatedReply: MessageResponseDto | null = null;
        let automationOutcome: AutomationLogStatus | null = null;
        let nextConvStatus = conversation.status;

        const canAutomate =
          channel.isAutomationEnabled && !conversation.isAutomationPaused;

        if (canAutomate) {
          const lowerBody = dto.bodyText.toLowerCase();
          const keywordHit =
            channel.handoverEnabled &&
            channel.handoverKeywords.some(
              (kw) =>
                kw.trim().length > 0 && lowerBody.includes(kw.toLowerCase()),
            );

          const withinHours =
            !channel.businessHoursEnabled ||
            isWithinBusinessHours(
              channel.businessHoursTimezone,
              channel.businessHoursStart,
              channel.businessHoursEnd,
              now,
            );
          const outOfHoursNotice =
            !withinHours && channel.outOfHoursMessage
              ? channel.outOfHoursMessage
              : null;

          const draft =
            precomputedDraft ??
            buildGroundedDraft(
              matches,
              channel.fallbackMessage,
              channel.welcomeMessage,
              outOfHoursNotice,
            );

          const effectiveThreshold = channel.confidenceThreshold;
          const isBelowThreshold = draft.confidenceScore < effectiveThreshold;
          const forceHandover =
            keywordHit ||
            prefs?.aiHandoverPolicy === AiHandoverPolicy.ALWAYS ||
            (isBelowThreshold &&
              channel.outOfScopePolicy === OutOfScopePolicy.HANDOVER &&
              !outOfHoursNotice);

          const elapsedMs = Math.max(1, Date.now() - startedMs);

          if (forceHandover) {
            nextConvStatus = ConversationStatus.ESCALATED;
            automationOutcome = AutomationLogStatus.ESCALATED;
            await tx.automationLog.create({
              data: {
                userId,
                channelId: channel.id,
                conversationId: conversation.id,
                incomingMessageId: incomingMessage.id,
                replyMessageId: null,
                channel: channel.channel,
                customerName: conversation.customerName,
                incomingText: incomingMessage.bodyText,
                generatedReplyText: null,
                modeUsed: channel.replyMode,
                status: AutomationLogStatus.ESCALATED,
                confidenceScore: draft.confidenceScore,
                retrievedSources:
                  draft.retrievedSources as unknown as Prisma.InputJsonValue,
                responseTimeMs: elapsedMs,
              },
            });
          } else if (
            isBelowThreshold &&
            channel.outOfScopePolicy === OutOfScopePolicy.IGNORE &&
            !outOfHoursNotice
          ) {
            nextConvStatus = ConversationStatus.HUMAN_HANDLED;
          } else if (channel.replyMode === AiReplyMode.AUTOMATIC) {
            const replyTimestamp = new Date();
            generatedReply = await tx.message.create({
              data: {
                userId,
                conversationId: conversation.id,
                channelId: channel.id,
                sender: MessageSender.AI,
                deliveryStatus: MessageDeliveryStatus.SENT,
                replyModeUsed: AiReplyMode.AUTOMATIC,
                bodyText: draft.bodyText,
                confidenceScore: draft.confidenceScore,
                retrievedSources:
                  draft.retrievedSources as unknown as Prisma.InputJsonValue,
                isApproved: true,
                approvedAt: replyTimestamp,
                sentAt: replyTimestamp,
              },
              select: MESSAGE_SELECT,
            });
            aiRepliesIncrement = 1;
            nextConvStatus = ConversationStatus.AI_HANDLED;
            automationOutcome = AutomationLogStatus.AUTO_REPLIED;

            await tx.automationLog.create({
              data: {
                userId,
                channelId: channel.id,
                conversationId: conversation.id,
                incomingMessageId: incomingMessage.id,
                replyMessageId: generatedReply.id,
                channel: channel.channel,
                customerName: conversation.customerName,
                incomingText: incomingMessage.bodyText,
                generatedReplyText: generatedReply.bodyText,
                modeUsed: AiReplyMode.AUTOMATIC,
                status: AutomationLogStatus.AUTO_REPLIED,
                confidenceScore: draft.confidenceScore,
                retrievedSources:
                  draft.retrievedSources as unknown as Prisma.InputJsonValue,
                responseTimeMs: elapsedMs,
              },
            });
          } else {
            generatedReply = await tx.message.create({
              data: {
                userId,
                conversationId: conversation.id,
                channelId: channel.id,
                sender: MessageSender.AI,
                deliveryStatus: MessageDeliveryStatus.DRAFT_PENDING,
                replyModeUsed: AiReplyMode.MANUAL,
                bodyText: draft.bodyText,
                confidenceScore: draft.confidenceScore,
                retrievedSources:
                  draft.retrievedSources as unknown as Prisma.InputJsonValue,
                isApproved: false,
              },
              select: MESSAGE_SELECT,
            });
            nextConvStatus = ConversationStatus.PENDING_APPROVAL;
            automationOutcome = AutomationLogStatus.PENDING_APPROVAL;

            await tx.automationLog.create({
              data: {
                userId,
                channelId: channel.id,
                conversationId: conversation.id,
                incomingMessageId: incomingMessage.id,
                replyMessageId: generatedReply.id,
                channel: channel.channel,
                customerName: conversation.customerName,
                incomingText: incomingMessage.bodyText,
                generatedReplyText: generatedReply.bodyText,
                modeUsed: AiReplyMode.MANUAL,
                status: AutomationLogStatus.PENDING_APPROVAL,
                confidenceScore: draft.confidenceScore,
                retrievedSources:
                  draft.retrievedSources as unknown as Prisma.InputJsonValue,
                responseTimeMs: elapsedMs,
              },
            });
          }
        }

        await tx.messagingChannel.update({
          where: { id: channel.id },
          data: {
            receivedCount: { increment: 1 },
            ...(aiRepliesIncrement > 0
              ? { aiRepliesCount: { increment: aiRepliesIncrement } }
              : {}),
          },
        });

        const finalConversation = await tx.conversation.update({
          where: { id: conversation.id },
          data: {
            status: nextConvStatus,
            ...(generatedReply
              ? { lastMessageAt: generatedReply.createdAt }
              : {}),
          },
          include: {
            messages: {
              select: MESSAGE_SELECT,
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            },
          },
        });

        return {
          conversation: {
            ...finalConversation,
            lastMessage:
              finalConversation.messages[
                finalConversation.messages.length - 1
              ] ?? null,
          },
          incomingMessage,
          generatedReply,
          automationOutcome,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'An incoming message with this externalMessageId has already been processed.',
        );
      }
      throw error;
    }

    if (
      result.automationOutcome === AutomationLogStatus.AUTO_REPLIED &&
      result.generatedReply
    ) {
      await this.deliverOutboundMessageIfLive({
        userId,
        channelId,
        recipientExternalId: result.conversation.externalCustomerId,
        messageId: result.generatedReply.id,
        bodyText: result.generatedReply.bodyText,
      });
    }

    if (!prefs || prefs.notifyIncomingMessages) {
      await this.notificationsService.createForUser(userId, {
        category: 'messaging',
        title: `New message on ${notifyChannelDisplayName}`,
        detail: `${dto.customerName}: ${dto.bodyText.slice(0, 120)}`,
        tone: NotificationTone.INFO,
        entityType: 'conversation',
        entityId: result.conversation.id,
      });
    }

    if (
      result.automationOutcome === AutomationLogStatus.PENDING_APPROVAL &&
      (!prefs || prefs.notifyPendingApprovals)
    ) {
      await this.notificationsService.createForUser(userId, {
        category: 'automation',
        title: 'AI reply draft awaiting approval',
        detail: `Suggested reply for ${dto.customerName} is ready for review.`,
        tone: NotificationTone.WARNING,
        entityType: 'conversation',
        entityId: result.conversation.id,
      });
    } else if (result.automationOutcome === AutomationLogStatus.ESCALATED) {
      await this.notificationsService.createForUser(userId, {
        category: 'automation',
        title: 'Conversation escalated to human desk',
        detail: `${dto.customerName} triggered human handover rules.`,
        tone: NotificationTone.WARNING,
        entityType: 'conversation',
        entityId: result.conversation.id,
      });
    }

    return result;
  }

  async listConversations(
    userId: string,
    query: ListConversationsDto,
  ): Promise<PaginatedConversationsResponseDto> {
    const where: Prisma.ConversationWhereInput = {
      userId,
      ...(query.channel ? { channel: query.channel } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.unreadOnly !== undefined
        ? query.unreadOnly
          ? { unreadCount: { gt: 0 } }
          : { unreadCount: 0 }
        : {}),
      ...(query.isAutomationPaused !== undefined
        ? { isAutomationPaused: query.isAutomationPaused }
        : {}),
      ...(query.search
        ? {
            OR: [
              { customerName: { contains: query.search, mode: 'insensitive' } },
              {
                externalCustomerId: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                messages: {
                  some: {
                    bodyText: { contains: query.search, mode: 'insensitive' },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;

    const [rows, total] = await Promise.all([
      this.prisma.conversation.findMany({
        where,
        include: {
          messages: {
            select: MESSAGE_SELECT,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 1,
          },
        },
        orderBy: [{ lastMessageAt: 'desc' }, { updatedAt: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.conversation.count({ where }),
    ]);

    const items: ConversationSummaryResponseDto[] = rows.map((row) => ({
      ...row,
      lastMessage: row.messages[0] ?? null,
    }));

    return {
      items,
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async findConversation(
    userId: string,
    id: string,
  ): Promise<ConversationDetailResponseDto> {
    const row = await this.prisma.conversation.findFirst({
      where: { id, userId },
      include: {
        messages: {
          select: MESSAGE_SELECT,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!row) {
      throw new NotFoundException('Conversation not found.');
    }
    return {
      ...row,
      lastMessage: row.messages[row.messages.length - 1] ?? null,
    };
  }

  async updateConversation(
    userId: string,
    id: string,
    dto: UpdateConversationDto,
  ): Promise<ConversationDetailResponseDto> {
    const existing = await this.prisma.conversation.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Conversation not found.');
    }

    const updated = await this.prisma.conversation.update({
      where: { id: existing.id },
      data: {
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.isAutomationPaused !== undefined
          ? { isAutomationPaused: dto.isAutomationPaused }
          : {}),
        ...(dto.tags !== undefined ? { tags: dto.tags } : {}),
        ...(dto.internalNote !== undefined
          ? { internalNote: dto.internalNote }
          : {}),
        ...(dto.markAsRead ? { unreadCount: 0 } : {}),
      },
      include: {
        messages: {
          select: MESSAGE_SELECT,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    return {
      ...updated,
      lastMessage: updated.messages[updated.messages.length - 1] ?? null,
    };
  }

  async markRead(
    userId: string,
    id: string,
  ): Promise<ConversationDetailResponseDto> {
    return this.updateConversation(userId, id, { markAsRead: true });
  }

  async takeoverConversation(
    userId: string,
    id: string,
  ): Promise<ConversationDetailResponseDto> {
    return this.updateConversation(userId, id, {
      status: ConversationStatus.HUMAN_HANDLED,
      isAutomationPaused: true,
      markAsRead: true,
    });
  }

  async resumeAutomation(
    userId: string,
    id: string,
  ): Promise<ConversationDetailResponseDto> {
    return this.updateConversation(userId, id, {
      status: ConversationStatus.AI_HANDLED,
      isAutomationPaused: false,
    });
  }

  async approveDraftReply(
    userId: string,
    conversationId: string,
    messageId: string,
    dto: ApproveDraftReplyDto,
  ): Promise<MessageResponseDto> {
    const updatedMsg = await this.prisma.$transaction(async (tx) => {
      const conversation = await this.lockOwnedConversation(
        tx,
        userId,
        conversationId,
      );
      if (conversation.messagingChannel.status !== ConnectionStatus.CONNECTED) {
        throw new BadRequestException(
          'Cannot send reply while messaging channel is disconnected.',
        );
      }

      const msg = await tx.message.findFirst({
        where: { id: messageId, conversationId: conversation.id, userId },
      });
      if (!msg) {
        throw new NotFoundException('Message not found.');
      }
      if (
        msg.sender !== MessageSender.AI ||
        msg.deliveryStatus !== MessageDeliveryStatus.DRAFT_PENDING
      ) {
        throw new ConflictException(
          'Only pending AI draft replies can be approved and sent.',
        );
      }

      const nextBody = dto.bodyText ?? msg.bodyText;
      const isEdited =
        dto.bodyText !== undefined && dto.bodyText !== msg.bodyText;
      const now = new Date();

      const updatedMsg = await tx.message.update({
        where: { id: msg.id },
        data: {
          bodyText: nextBody,
          deliveryStatus: MessageDeliveryStatus.SENT,
          isApproved: true,
          isEdited: msg.isEdited || isEdited,
          approvedAt: now,
          sentAt: now,
        },
        select: MESSAGE_SELECT,
      });

      await tx.messagingChannel.update({
        where: { id: conversation.channelId },
        data: { aiRepliesCount: { increment: 1 } },
      });

      await tx.conversation.update({
        where: { id: conversation.id },
        data: {
          status: ConversationStatus.AI_HANDLED,
          unreadCount: 0,
          lastMessageAt: now,
        },
      });

      await tx.automationLog.updateMany({
        where: { replyMessageId: msg.id, userId },
        data: {
          generatedReplyText: nextBody,
          status:
            msg.isEdited || isEdited
              ? AutomationLogStatus.HUMAN_REPLIED
              : AutomationLogStatus.AUTO_REPLIED,
        },
      });

      return updatedMsg;
    });

    return this.deliverSavedMessageById(userId, conversationId, updatedMsg);
  }

  private async deliverSavedMessageById(
    userId: string,
    conversationId: string,
    msg: MessageResponseDto,
  ): Promise<MessageResponseDto> {
    if (!this.metaMessaging?.isLiveDeliveryEnabled()) {
      return msg;
    }
    const conv = await this.prisma.conversation.findFirst({
      where: { id: conversationId, userId },
      select: { channelId: true, externalCustomerId: true },
    });
    if (conv) {
      await this.deliverOutboundMessageIfLive({
        userId,
        channelId: conv.channelId,
        recipientExternalId: conv.externalCustomerId,
        messageId: msg.id,
        bodyText: msg.bodyText,
      });
    }
    return msg;
  }

  async regenerateDraftReply(
    userId: string,
    conversationId: string,
    messageId: string,
  ): Promise<MessageResponseDto> {
    const existingConv = await this.prisma.conversation.findFirst({
      where: { id: conversationId, userId },
      include: { messagingChannel: true },
    });
    if (!existingConv) {
      throw new NotFoundException('Conversation not found.');
    }

    const [recentMsgs, prefs] = await Promise.all([
      this.prisma.message.findMany({
        where: { conversationId, userId },
        orderBy: [{ createdAt: 'desc' }],
        take: 4,
        select: { sender: true, bodyText: true },
      }),
      this.prisma.workspacePreference.findUnique({
        where: { userId },
        select: { aiDefaultTone: true },
      }),
    ]);
    const latestCustomerMsg = recentMsgs.find(
      (m) => m.sender === MessageSender.CUSTOMER,
    );

    const matches = latestCustomerMsg
      ? await this.knowledgeService.retrieveRelevantChunks(
          userId,
          latestCustomerMsg.bodyText,
          3,
        )
      : [];

    // Generate Gemini draft OUTSIDE the DB transaction.
    const precomputedDraft = latestCustomerMsg
      ? await this.generateGroundedAiReply({
          userId,
          customerMessage: latestCustomerMsg.bodyText,
          matches,
          channelName: existingConv.messagingChannel.displayName,
          welcomeMessage: existingConv.messagingChannel.welcomeMessage,
          fallbackMessage: existingConv.messagingChannel.fallbackMessage,
          outOfHoursNotice: null,
          aiTone: prefs?.aiDefaultTone ?? null,
          recentHistory: [...recentMsgs].reverse(),
        })
      : buildGroundedDraft(
          matches,
          existingConv.messagingChannel.fallbackMessage,
          existingConv.messagingChannel.welcomeMessage,
          null,
        );

    return this.prisma.$transaction(async (tx) => {
      const conversation = await this.lockOwnedConversation(
        tx,
        userId,
        conversationId,
      );
      const msg = await tx.message.findFirst({
        where: { id: messageId, conversationId: conversation.id, userId },
      });
      if (!msg) {
        throw new NotFoundException('Message not found.');
      }
      if (
        msg.sender !== MessageSender.AI ||
        msg.deliveryStatus !== MessageDeliveryStatus.DRAFT_PENDING
      ) {
        throw new ConflictException(
          'Only pending AI draft replies can be regenerated.',
        );
      }

      const draft = precomputedDraft;

      const updatedMsg = await tx.message.update({
        where: { id: msg.id },
        data: {
          bodyText: draft.bodyText,
          confidenceScore: draft.confidenceScore,
          retrievedSources:
            draft.retrievedSources as unknown as Prisma.InputJsonValue,
          isEdited: false,
        },
        select: MESSAGE_SELECT,
      });

      await tx.automationLog.updateMany({
        where: { replyMessageId: msg.id, userId },
        data: {
          generatedReplyText: draft.bodyText,
          confidenceScore: draft.confidenceScore,
          retrievedSources:
            draft.retrievedSources as unknown as Prisma.InputJsonValue,
        },
      });

      return updatedMsg;
    });
  }

  async sendHumanReply(
    userId: string,
    conversationId: string,
    dto: SendHumanReplyDto,
  ): Promise<MessageResponseDto> {
    const created = await this.prisma.$transaction(async (tx) => {
      const conversation = await this.lockOwnedConversation(
        tx,
        userId,
        conversationId,
      );
      if (conversation.messagingChannel.status !== ConnectionStatus.CONNECTED) {
        throw new BadRequestException(
          'Cannot send manual reply while messaging channel is disconnected.',
        );
      }

      const now = new Date();
      await tx.message.updateMany({
        where: {
          conversationId: conversation.id,
          userId,
          sender: MessageSender.AI,
          deliveryStatus: MessageDeliveryStatus.DRAFT_PENDING,
        },
        data: {
          deliveryStatus: MessageDeliveryStatus.FAILED,
          errorMessage: 'Superseded by manual human reply.',
        },
      });

      const created = await tx.message.create({
        data: {
          userId,
          conversationId: conversation.id,
          channelId: conversation.channelId,
          sender: MessageSender.HUMAN,
          deliveryStatus: MessageDeliveryStatus.SENT,
          bodyText: dto.bodyText,
          isApproved: true,
          approvedAt: now,
          sentAt: now,
        },
        select: MESSAGE_SELECT,
      });

      await tx.messagingChannel.update({
        where: { id: conversation.channelId },
        data: { humanRepliesCount: { increment: 1 } },
      });

      await tx.conversation.update({
        where: { id: conversation.id },
        data: {
          status: ConversationStatus.HUMAN_HANDLED,
          unreadCount: 0,
          lastMessageAt: now,
          ...(dto.pauseAutomation !== undefined
            ? { isAutomationPaused: dto.pauseAutomation }
            : {}),
        },
      });

      const pendingLog = await tx.automationLog.findFirst({
        where: {
          conversationId: conversation.id,
          userId,
          status: {
            in: [
              AutomationLogStatus.PENDING_APPROVAL,
              AutomationLogStatus.ESCALATED,
            ],
          },
        },
        orderBy: [{ createdAt: 'desc' }],
      });

      if (pendingLog) {
        await tx.automationLog.update({
          where: { id: pendingLog.id },
          data: {
            replyMessageId: created.id,
            generatedReplyText: created.bodyText,
            status: AutomationLogStatus.HUMAN_REPLIED,
          },
        });
      }

      return created;
    });

    return this.deliverSavedMessageById(userId, conversationId, created);
  }

  async getAutomationOverview(
    userId: string,
  ): Promise<AutomationOverviewResponseDto> {
    const [channels, logCounts, recentLogs] = await Promise.all([
      this.prisma.messagingChannel.findMany({
        where: { userId },
        orderBy: [{ channel: 'asc' }, { createdAt: 'desc' }],
      }),
      this.prisma.automationLog.groupBy({
        by: ['status'],
        where: { userId },
        _count: { _all: true },
      }),
      this.prisma.automationLog.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }],
        take: 10,
      }),
    ]);

    let connectedChannels = 0;
    let totalIncomingMessages = 0;
    let aiRepliesCount = 0;
    let humanRepliesCount = 0;

    for (const ch of channels) {
      if (ch.status === ConnectionStatus.CONNECTED) connectedChannels += 1;
      totalIncomingMessages += ch.receivedCount;
      aiRepliesCount += ch.aiRepliesCount;
      humanRepliesCount += ch.humanRepliesCount;
    }

    let pendingApprovalsCount = 0;
    let escalatedCount = 0;
    let autoRepliedLogs = 0;
    let totalLogs = 0;

    for (const group of logCounts) {
      const c = group._count._all;
      totalLogs += c;
      if (group.status === AutomationLogStatus.PENDING_APPROVAL) {
        pendingApprovalsCount += c;
      } else if (group.status === AutomationLogStatus.ESCALATED) {
        escalatedCount += c;
      } else if (group.status === AutomationLogStatus.AUTO_REPLIED) {
        autoRepliedLogs += c;
      }
    }

    const totalReplies = aiRepliesCount + humanRepliesCount;
    const automationSuccessRate =
      totalReplies > 0
        ? Number(((aiRepliesCount / totalReplies) * 100).toFixed(2))
        : totalLogs > 0
          ? Number(((autoRepliedLogs / totalLogs) * 100).toFixed(2))
          : 0;

    return {
      connectedChannels,
      totalIncomingMessages,
      aiRepliesCount,
      humanRepliesCount,
      pendingApprovalsCount,
      escalatedCount,
      automationSuccessRate,
      channels: channels.map(toMessagingChannelResponse),
      recentActivity: recentLogs,
    };
  }

  async listAutomationLogs(
    userId: string,
    query: ListAutomationLogsDto,
  ): Promise<PaginatedAutomationLogsResponseDto> {
    const fromDate = parseIsoDateOrNull(query.from, 'from');
    const toDate = parseIsoDateOrNull(query.to, 'to');
    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException(
        'from date must be before or equal to to date.',
      );
    }

    const where: Prisma.AutomationLogWhereInput = {
      userId,
      ...(query.channel ? { channel: query.channel } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.modeUsed ? { modeUsed: query.modeUsed } : {}),
      ...(query.conversationId ? { conversationId: query.conversationId } : {}),
      ...(fromDate || toDate
        ? {
            createdAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { customerName: { contains: query.search, mode: 'insensitive' } },
              { incomingText: { contains: query.search, mode: 'insensitive' } },
              {
                generatedReplyText: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      this.prisma.automationLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.automationLog.count({ where }),
    ]);

    return {
      items,
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async findAutomationLog(
    userId: string,
    id: string,
  ): Promise<AutomationLogResponseDto> {
    const log = await this.prisma.automationLog.findFirst({
      where: { id, userId },
    });
    if (!log) {
      throw new NotFoundException('Automation log not found.');
    }
    return log;
  }
}
