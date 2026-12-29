import { createHash, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import {
  ConnectionStatus,
  MessagingPlatform,
  WebhookEventStatus,
} from '../../generated/prisma/enums.js';
import { EncryptionService } from '../../common/crypto/encryption.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import {
  extractMetaIncomingMessages,
  MetaMessagingService,
} from '../../integrations/meta/meta-messaging.service.js';
import { MessagingInboxService } from '../messaging/messaging-inbox.service.js';
import {
  CreateWebhookEventDto,
  ListWebhookEventsDto,
  PaginatedWebhookEventsResponseDto,
  PublicMetaWebhookDto,
  PublicWebhookAckDto,
  UpdateWebhookEventStatusDto,
  WebhookEventResponseDto,
} from './dto/webhook-events.dto.js';

const MAX_WEBHOOK_PAYLOAD_BYTES = 65_536;

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function parseIsoDateOrNull(
  raw: string | null | undefined,
  label: string,
): Date | null {
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`${label} must be a valid ISO-8601 date.`);
  }
  return parsed;
}

function sha256Digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function constantTimeEquals(a: string, b: string): boolean {
  return timingSafeEqual(sha256Digest(a), sha256Digest(b));
}

export function normalizeMessagingPlatformParam(
  raw: string,
): MessagingPlatform {
  const normalized = raw.trim().toUpperCase();
  if (normalized === MessagingPlatform.WHATSAPP) {
    return MessagingPlatform.WHATSAPP;
  }
  if (normalized === MessagingPlatform.MESSENGER) {
    return MessagingPlatform.MESSENGER;
  }
  throw new BadRequestException(
    'Platform parameter must be whatsapp or messenger.',
  );
}

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryptionService: EncryptionService,
    @Optional() private readonly metaMessaging?: MetaMessagingService,
    @Optional() private readonly messagingInbox?: MessagingInboxService,
  ) {}

  private validatePayloadSize(payload: Record<string, unknown>): void {
    if (
      Buffer.byteLength(JSON.stringify(payload), 'utf8') >
      MAX_WEBHOOK_PAYLOAD_BYTES
    ) {
      throw new BadRequestException(
        'Webhook payload exceeds the 64KB payload limit.',
      );
    }
  }

  private resolveStatusAndTimestamps(
    status: WebhookEventStatus,
    errorMessage: string | null | undefined,
    processedAtInput?: string | null,
  ): {
    status: WebhookEventStatus;
    errorMessage: string | null;
    processedAt: Date | null;
  } {
    if (status === WebhookEventStatus.FAILED) {
      if (!errorMessage || errorMessage.trim().length === 0) {
        throw new BadRequestException(
          'FAILED webhook events require a non-empty errorMessage.',
        );
      }
      return {
        status,
        errorMessage: errorMessage.trim(),
        processedAt:
          parseIsoDateOrNull(processedAtInput, 'processedAt') ?? new Date(),
      };
    }

    if (status === WebhookEventStatus.RECEIVED) {
      return {
        status,
        errorMessage: errorMessage ?? null,
        processedAt: null,
      };
    }

    return {
      status,
      errorMessage: errorMessage ?? null,
      processedAt:
        parseIsoDateOrNull(processedAtInput, 'processedAt') ?? new Date(),
    };
  }

  async createEvent(
    userId: string,
    dto: CreateWebhookEventDto,
  ): Promise<WebhookEventResponseDto> {
    this.validatePayloadSize(dto.payload);

    if (dto.channelId) {
      const channel = await this.prisma.messagingChannel.findFirst({
        where: { id: dto.channelId, userId },
        select: { id: true, channel: true },
      });
      if (!channel) {
        throw new NotFoundException('Messaging channel not found.');
      }
      if (channel.channel !== dto.platform) {
        throw new BadRequestException(
          `Channel platform (${channel.channel}) does not match webhook platform (${dto.platform}).`,
        );
      }
    }

    const status = dto.status ?? WebhookEventStatus.RECEIVED;
    const lifecycle = this.resolveStatusAndTimestamps(
      status,
      dto.errorMessage,
      dto.processedAt,
    );

    try {
      return await this.prisma.webhookEventLog.create({
        data: {
          userId,
          channelId: dto.channelId ?? null,
          platform: dto.platform,
          externalEventId: dto.externalEventId,
          eventType: dto.eventType,
          status: lifecycle.status,
          payload: dto.payload as Prisma.InputJsonValue,
          errorMessage: lifecycle.errorMessage,
          processedAt: lifecycle.processedAt,
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A webhook event with this platform and externalEventId already exists.',
        );
      }
      throw error;
    }
  }

  async listEvents(
    userId: string,
    query: ListWebhookEventsDto,
  ): Promise<PaginatedWebhookEventsResponseDto> {
    const fromDate = parseIsoDateOrNull(query.from, 'from');
    const toDate = parseIsoDateOrNull(query.to, 'to');
    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException(
        'from date must be before or equal to to date.',
      );
    }

    const where: Prisma.WebhookEventLogWhereInput = {
      userId,
      ...(query.platform ? { platform: query.platform } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.channelId ? { channelId: query.channelId } : {}),
      ...(query.eventType
        ? { eventType: { contains: query.eventType, mode: 'insensitive' } }
        : {}),
      ...(fromDate || toDate
        ? {
            receivedAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      this.prisma.webhookEventLog.findMany({
        where,
        orderBy: [{ receivedAt: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.webhookEventLog.count({ where }),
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

  async findOne(userId: string, id: string): Promise<WebhookEventResponseDto> {
    const event = await this.prisma.webhookEventLog.findFirst({
      where: { id, userId },
    });
    if (!event) {
      throw new NotFoundException('Webhook event log not found.');
    }
    return event;
  }

  async updateStatus(
    userId: string,
    id: string,
    dto: UpdateWebhookEventStatusDto,
  ): Promise<WebhookEventResponseDto> {
    const existing = await this.prisma.webhookEventLog.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Webhook event log not found.');
    }

    const lifecycle = this.resolveStatusAndTimestamps(
      dto.status,
      dto.errorMessage,
      null,
    );

    return this.prisma.webhookEventLog.update({
      where: { id: existing.id },
      data: {
        status: lifecycle.status,
        errorMessage: lifecycle.errorMessage,
        processedAt: lifecycle.processedAt,
      },
    });
  }

  async verifyMetaChallenge(
    rawPlatform: string,
    mode?: string,
    verifyToken?: string,
    challenge?: string,
  ): Promise<string> {
    const platform = normalizeMessagingPlatformParam(rawPlatform);
    if (
      mode !== 'subscribe' ||
      !verifyToken ||
      !verifyToken.trim() ||
      !challenge ||
      !challenge.trim()
    ) {
      throw new BadRequestException(
        'hub.mode=subscribe, hub.verify_token, and hub.challenge are required.',
      );
    }

    const candidates = await this.prisma.messagingChannel.findMany({
      where: {
        channel: platform,
        encryptedVerifyToken: { not: null },
      },
      select: { id: true, status: true, encryptedVerifyToken: true },
    });

    for (const ch of candidates) {
      if (!ch.encryptedVerifyToken) continue;
      try {
        const plainToken = this.encryptionService.decrypt(
          ch.encryptedVerifyToken,
        );
        if (constantTimeEquals(plainToken, verifyToken)) {
          if (ch.id && ch.status !== ConnectionStatus.CONNECTED) {
            await this.prisma.messagingChannel.update({
              where: { id: ch.id },
              data: {
                status: ConnectionStatus.CONNECTED,
                connectedAt: new Date(),
              },
            });
          }
          return challenge;
        }
      } catch {
        continue;
      }
    }

    throw new ForbiddenException('Webhook verification failed.');
  }

  async ingestMetaWebhook(
    rawPlatform: string,
    rawInput: PublicMetaWebhookDto | Record<string, unknown>,
    rawBody?: Buffer,
    signatureHeader?: string,
  ): Promise<PublicWebhookAckDto> {
    const platform = normalizeMessagingPlatformParam(rawPlatform);
    const inputObj = rawInput as Record<string, unknown>;

    // Real Meta webhook payload format ({ object, entry: [...] })
    if (Array.isArray(inputObj?.entry)) {
      if (
        this.metaMessaging &&
        !this.metaMessaging.verifyWebhookSignature(rawBody, signatureHeader)
      ) {
        throw new ForbiddenException('Invalid Meta webhook HMAC signature.');
      }

      this.validatePayloadSize(inputObj);
      const parsedMessages = extractMetaIncomingMessages(platform, inputObj);
      if (parsedMessages.length === 0) {
        return {
          accepted: true,
          duplicate: false,
          status: WebhookEventStatus.IGNORED,
        };
      }

      let lastStatus: WebhookEventStatus = WebhookEventStatus.IGNORED;
      let anyNew = false;

      for (const msg of parsedMessages) {
        const matched = await this.prisma.messagingChannel.findFirst({
          where: {
            channel: platform,
            externalAccountId: msg.externalAccountId,
            status: ConnectionStatus.CONNECTED,
          },
          select: { id: true, userId: true },
        });

        let eventId: string | null = null;
        try {
          const created = await this.prisma.webhookEventLog.create({
            data: {
              userId: matched?.userId ?? null,
              channelId: matched?.id ?? null,
              platform,
              externalEventId: msg.externalMessageId,
              eventType: 'message_received',
              status: matched
                ? WebhookEventStatus.RECEIVED
                : WebhookEventStatus.IGNORED,
              payload: msg.rawPayload as Prisma.InputJsonValue,
              processedAt: matched ? null : new Date(),
            },
            select: { id: true, status: true },
          });
          eventId = created.id;
          lastStatus = created.status;
          anyNew = true;
        } catch (error) {
          if (isUniqueViolation(error)) {
            continue;
          }
          throw error;
        }

        if (matched && eventId && this.messagingInbox) {
          try {
            await this.messagingInbox.ingestIncomingMessage(
              matched.userId,
              matched.id,
              {
                externalCustomerId: msg.externalCustomerId,
                customerName: msg.customerName,
                externalMessageId: msg.externalMessageId,
                bodyText: msg.bodyText,
                rawPayload: msg.rawPayload,
              },
            );
            await this.prisma.webhookEventLog.update({
              where: { id: eventId },
              data: {
                status: WebhookEventStatus.PROCESSED,
                processedAt: new Date(),
              },
            });
            lastStatus = WebhookEventStatus.PROCESSED;
          } catch (err) {
            const errMsg =
              err instanceof Error ? err.message : 'Inbox ingestion failed.';
            this.logger.warn(
              `Meta webhook message ${msg.externalMessageId} failed ingestion: ${errMsg}`,
            );
            await this.prisma.webhookEventLog
              .update({
                where: { id: eventId },
                data: {
                  status: WebhookEventStatus.FAILED,
                  errorMessage: errMsg.slice(0, 1900),
                  processedAt: new Date(),
                },
              })
              .catch(() => undefined);
            lastStatus = WebhookEventStatus.FAILED;
          }
        }
      }

      return {
        accepted: true,
        duplicate: !anyNew,
        status: lastStatus,
      };
    }

    // Legacy / structured DTO webhook format ({ externalEventId, eventType, payload })
    const dto = rawInput as PublicMetaWebhookDto;
    if (
      !dto ||
      typeof dto.externalEventId !== 'string' ||
      typeof dto.eventType !== 'string' ||
      !dto.payload ||
      typeof dto.payload !== 'object'
    ) {
      throw new BadRequestException(
        'Invalid webhook payload. Expected Meta entry[] format or { externalEventId, eventType, payload }.',
      );
    }

    this.validatePayloadSize(dto.payload);

    let userId: string | null = null;
    let channelId: string | null = null;
    let status: WebhookEventStatus = WebhookEventStatus.IGNORED;
    let processedAt: Date | null = new Date();

    if (dto.externalAccountId) {
      const matched = await this.prisma.messagingChannel.findFirst({
        where: {
          channel: platform,
          externalAccountId: dto.externalAccountId,
          status: ConnectionStatus.CONNECTED,
        },
        select: { id: true, userId: true },
      });
      if (matched) {
        userId = matched.userId;
        channelId = matched.id;
        status = WebhookEventStatus.RECEIVED;
        processedAt = null;
      }
    }

    try {
      const created = await this.prisma.webhookEventLog.create({
        data: {
          userId,
          channelId,
          platform,
          externalEventId: dto.externalEventId,
          eventType: dto.eventType,
          status,
          payload: dto.payload as Prisma.InputJsonValue,
          processedAt,
        },
        select: { status: true },
      });
      return {
        accepted: true,
        duplicate: false,
        status: created.status,
      };
    } catch (error) {
      if (isUniqueViolation(error)) {
        const existing = await this.prisma.webhookEventLog.findUnique({
          where: {
            platform_externalEventId: {
              platform,
              externalEventId: dto.externalEventId,
            },
          },
          select: { status: true },
        });
        return {
          accepted: true,
          duplicate: true,
          status: existing?.status ?? status,
        };
      }
      throw error;
    }
  }
}
