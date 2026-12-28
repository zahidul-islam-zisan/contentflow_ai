import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MessagingChannel, Prisma } from '../../generated/prisma/client.js';
import { ConnectionStatus } from '../../generated/prisma/enums.js';
import { EncryptionService } from '../../common/crypto/encryption.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import {
  ConnectMessagingChannelDto,
  ListMessagingChannelsDto,
  MessagingChannelResponseDto,
  ReconnectMessagingChannelDto,
  UpdateMessagingChannelDto,
} from './dto/channel.dto.js';

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function parseOptionalIsoDate(
  raw: string | null | undefined,
  label: string,
): Date | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`${label} must be a valid ISO-8601 date.`);
  }
  return parsed;
}

function validateTimezone(tz: string): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
  } catch {
    throw new BadRequestException(
      `businessHoursTimezone "${tz}" is not a valid IANA timezone.`,
    );
  }
}

function validateBusinessHours(
  enabled: boolean,
  start: string | null,
  end: string | null,
  timezone: string,
): void {
  validateTimezone(timezone);
  if (enabled && (!start || !end)) {
    throw new BadRequestException(
      'businessHoursStart and businessHoursEnd are required when businessHoursEnabled is true.',
    );
  }
}

export function toMessagingChannelResponse(
  channel: MessagingChannel,
): MessagingChannelResponseDto {
  return {
    id: channel.id,
    userId: channel.userId,
    channel: channel.channel,
    status: channel.status,
    isAutomationEnabled: channel.isAutomationEnabled,
    replyMode: channel.replyMode,
    displayName: channel.displayName,
    phoneNumber: channel.phoneNumber,
    externalAccountId: channel.externalAccountId,
    hasAccessToken: Boolean(channel.encryptedAccessToken),
    hasVerifyToken: Boolean(channel.encryptedVerifyToken),
    tokenExpiresAt: channel.tokenExpiresAt,
    welcomeMessage: channel.welcomeMessage,
    fallbackMessage: channel.fallbackMessage,
    handoverEnabled: channel.handoverEnabled,
    handoverKeywords: channel.handoverKeywords,
    confidenceThreshold: channel.confidenceThreshold,
    businessHoursEnabled: channel.businessHoursEnabled,
    businessHoursTimezone: channel.businessHoursTimezone,
    businessHoursStart: channel.businessHoursStart,
    businessHoursEnd: channel.businessHoursEnd,
    outOfHoursMessage: channel.outOfHoursMessage,
    outOfScopePolicy: channel.outOfScopePolicy,
    receivedCount: channel.receivedCount,
    aiRepliesCount: channel.aiRepliesCount,
    humanRepliesCount: channel.humanRepliesCount,
    connectedAt: channel.connectedAt,
    createdAt: channel.createdAt,
    updatedAt: channel.updatedAt,
  };
}

@Injectable()
export class MessagingChannelsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryptionService: EncryptionService,
  ) {}

  private sealOptionalToken(
    token: string | null | undefined,
  ): string | null | undefined {
    if (token === undefined) return undefined;
    if (token === null) return null;
    return this.encryptionService.encrypt(token);
  }

  private async findOwnedOrThrow(
    userId: string,
    id: string,
  ): Promise<MessagingChannel> {
    const channel = await this.prisma.messagingChannel.findFirst({
      where: { id, userId },
    });
    if (!channel) {
      throw new NotFoundException('Messaging channel not found.');
    }
    return channel;
  }

  async connect(
    userId: string,
    dto: ConnectMessagingChannelDto,
  ): Promise<MessagingChannelResponseDto> {
    const hoursEnabled = dto.businessHoursEnabled ?? false;
    const hoursStart = dto.businessHoursStart ?? null;
    const hoursEnd = dto.businessHoursEnd ?? null;
    const timezone = dto.businessHoursTimezone ?? 'UTC';
    validateBusinessHours(hoursEnabled, hoursStart, hoursEnd, timezone);

    const tokenExpiresAt = parseOptionalIsoDate(
      dto.tokenExpiresAt,
      'tokenExpiresAt',
    );
    const now = new Date();

    try {
      const created = await this.prisma.messagingChannel.create({
        data: {
          userId,
          channel: dto.channel,
          status: ConnectionStatus.CONNECTED,
          displayName: dto.displayName,
          externalAccountId: dto.externalAccountId,
          phoneNumber: dto.phoneNumber ?? null,
          encryptedAccessToken: this.sealOptionalToken(dto.accessToken) ?? null,
          encryptedVerifyToken: this.sealOptionalToken(dto.verifyToken) ?? null,
          tokenExpiresAt: tokenExpiresAt ?? null,
          isAutomationEnabled: dto.isAutomationEnabled ?? false,
          ...(dto.replyMode ? { replyMode: dto.replyMode } : {}),
          welcomeMessage: dto.welcomeMessage ?? null,
          fallbackMessage: dto.fallbackMessage ?? null,
          handoverEnabled: dto.handoverEnabled ?? true,
          handoverKeywords: dto.handoverKeywords ?? [],
          confidenceThreshold: dto.confidenceThreshold ?? 0.75,
          businessHoursEnabled: hoursEnabled,
          businessHoursTimezone: timezone,
          businessHoursStart: hoursStart,
          businessHoursEnd: hoursEnd,
          outOfHoursMessage: dto.outOfHoursMessage ?? null,
          ...(dto.outOfScopePolicy
            ? { outOfScopePolicy: dto.outOfScopePolicy }
            : {}),
          connectedAt: now,
        },
      });
      return toMessagingChannelResponse(created);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'This messaging channel account is already connected.',
        );
      }
      throw error;
    }
  }

  async list(
    userId: string,
    query: ListMessagingChannelsDto,
  ): Promise<MessagingChannelResponseDto[]> {
    const channels = await this.prisma.messagingChannel.findMany({
      where: {
        userId,
        ...(query.channel ? { channel: query.channel } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
      orderBy: [{ createdAt: 'desc' }],
    });
    return channels.map(toMessagingChannelResponse);
  }

  async findOne(
    userId: string,
    id: string,
  ): Promise<MessagingChannelResponseDto> {
    const channel = await this.findOwnedOrThrow(userId, id);
    return toMessagingChannelResponse(channel);
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateMessagingChannelDto,
  ): Promise<MessagingChannelResponseDto> {
    const existing = await this.findOwnedOrThrow(userId, id);

    const nextHoursEnabled =
      dto.businessHoursEnabled ?? existing.businessHoursEnabled;
    const nextStart =
      dto.businessHoursStart !== undefined
        ? dto.businessHoursStart
        : existing.businessHoursStart;
    const nextEnd =
      dto.businessHoursEnd !== undefined
        ? dto.businessHoursEnd
        : existing.businessHoursEnd;
    const nextTimezone =
      dto.businessHoursTimezone ?? existing.businessHoursTimezone;
    validateBusinessHours(nextHoursEnabled, nextStart, nextEnd, nextTimezone);

    const tokenExpiresAt = parseOptionalIsoDate(
      dto.tokenExpiresAt,
      'tokenExpiresAt',
    );
    const sealedAccess = this.sealOptionalToken(dto.accessToken);
    const sealedVerify = this.sealOptionalToken(dto.verifyToken);

    const updated = await this.prisma.messagingChannel.update({
      where: { id: existing.id },
      data: {
        ...(dto.displayName !== undefined
          ? { displayName: dto.displayName }
          : {}),
        ...(dto.phoneNumber !== undefined
          ? { phoneNumber: dto.phoneNumber }
          : {}),
        ...(sealedAccess !== undefined
          ? { encryptedAccessToken: sealedAccess }
          : {}),
        ...(sealedVerify !== undefined
          ? { encryptedVerifyToken: sealedVerify }
          : {}),
        ...(tokenExpiresAt !== undefined ? { tokenExpiresAt } : {}),
        ...(dto.isAutomationEnabled !== undefined
          ? { isAutomationEnabled: dto.isAutomationEnabled }
          : {}),
        ...(dto.replyMode !== undefined ? { replyMode: dto.replyMode } : {}),
        ...(dto.welcomeMessage !== undefined
          ? { welcomeMessage: dto.welcomeMessage }
          : {}),
        ...(dto.fallbackMessage !== undefined
          ? { fallbackMessage: dto.fallbackMessage }
          : {}),
        ...(dto.handoverEnabled !== undefined
          ? { handoverEnabled: dto.handoverEnabled }
          : {}),
        ...(dto.handoverKeywords !== undefined
          ? { handoverKeywords: dto.handoverKeywords }
          : {}),
        ...(dto.confidenceThreshold !== undefined
          ? { confidenceThreshold: dto.confidenceThreshold }
          : {}),
        businessHoursEnabled: nextHoursEnabled,
        businessHoursTimezone: nextTimezone,
        businessHoursStart: nextStart,
        businessHoursEnd: nextEnd,
        ...(dto.outOfHoursMessage !== undefined
          ? { outOfHoursMessage: dto.outOfHoursMessage }
          : {}),
        ...(dto.outOfScopePolicy !== undefined
          ? { outOfScopePolicy: dto.outOfScopePolicy }
          : {}),
      },
    });
    return toMessagingChannelResponse(updated);
  }

  async reconnect(
    userId: string,
    id: string,
    dto: ReconnectMessagingChannelDto,
  ): Promise<MessagingChannelResponseDto> {
    const existing = await this.findOwnedOrThrow(userId, id);
    const tokenExpiresAt = parseOptionalIsoDate(
      dto.tokenExpiresAt,
      'tokenExpiresAt',
    );
    const sealedAccess = this.sealOptionalToken(dto.accessToken);
    const sealedVerify = this.sealOptionalToken(dto.verifyToken);

    const updated = await this.prisma.messagingChannel.update({
      where: { id: existing.id },
      data: {
        status: ConnectionStatus.CONNECTED,
        connectedAt: new Date(),
        ...(sealedAccess !== undefined
          ? { encryptedAccessToken: sealedAccess }
          : {}),
        ...(sealedVerify !== undefined
          ? { encryptedVerifyToken: sealedVerify }
          : {}),
        ...(tokenExpiresAt !== undefined ? { tokenExpiresAt } : {}),
      },
    });
    return toMessagingChannelResponse(updated);
  }

  async disconnect(
    userId: string,
    id: string,
  ): Promise<MessagingChannelResponseDto> {
    const existing = await this.findOwnedOrThrow(userId, id);
    const updated = await this.prisma.messagingChannel.update({
      where: { id: existing.id },
      data: {
        status: ConnectionStatus.DISCONNECTED,
        isAutomationEnabled: false,
      },
    });
    return toMessagingChannelResponse(updated);
  }

  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.findOwnedOrThrow(userId, id);
    if (existing.status === ConnectionStatus.CONNECTED) {
      throw new ConflictException(
        'Disconnect the messaging channel before deleting it.',
      );
    }
    await this.prisma.messagingChannel.deleteMany({
      where: { id: existing.id, userId },
    });
  }
}
