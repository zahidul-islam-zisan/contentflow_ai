import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  AiReplyMode,
  ConnectionStatus,
  MessagingPlatform,
  OutOfScopePolicy,
} from '../../../generated/prisma/enums.js';

const HH_MM_REGEX = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function emptyStringToNull({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function normalizeKeywords({ value }: { value: unknown }): unknown {
  if (!Array.isArray(value)) return value;
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : item))
    .filter((item) => typeof item !== 'string' || item.length > 0);
}

export class ConnectMessagingChannelDto {
  @ApiProperty({ enum: MessagingPlatform })
  @IsEnum(MessagingPlatform)
  channel!: MessagingPlatform;

  @ApiProperty({ maxLength: 160, example: 'Newsroom Desk WhatsApp' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  displayName!: string;

  @ApiProperty({ maxLength: 160, example: 'waba_phone_998877' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  externalAccountId!: string;

  @ApiPropertyOptional({
    nullable: true,
    maxLength: 40,
    example: '+8801711000000',
  })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(40)
  phoneNumber?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 4096 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(4096)
  accessToken?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 1024 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(1024)
  verifyToken?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true })
  tokenExpiresAt?: string | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isAutomationEnabled?: boolean;

  @ApiPropertyOptional({ enum: AiReplyMode, default: AiReplyMode.MANUAL })
  @IsOptional()
  @IsEnum(AiReplyMode)
  replyMode?: AiReplyMode;

  @ApiPropertyOptional({ nullable: true, maxLength: 1000 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(1000)
  welcomeMessage?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 1000 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(1000)
  fallbackMessage?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  handoverEnabled?: boolean;

  @ApiPropertyOptional({
    type: [String],
    example: ['complaint', 'refund', 'urgent'],
  })
  @IsOptional()
  @Transform(normalizeKeywords)
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  handoverKeywords?: string[];

  @ApiPropertyOptional({ minimum: 0, maximum: 1, default: 0.75 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  confidenceThreshold?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  businessHoursEnabled?: boolean;

  @ApiPropertyOptional({ default: 'UTC', maxLength: 80 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  businessHoursTimezone?: string;

  @ApiPropertyOptional({ nullable: true, example: '09:00' })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @Matches(HH_MM_REGEX, {
    message: 'businessHoursStart must be in HH:MM 24-hour format.',
  })
  businessHoursStart?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '18:00' })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @Matches(HH_MM_REGEX, {
    message: 'businessHoursEnd must be in HH:MM 24-hour format.',
  })
  businessHoursEnd?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 1000 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(1000)
  outOfHoursMessage?: string | null;

  @ApiPropertyOptional({
    enum: OutOfScopePolicy,
    default: OutOfScopePolicy.FALLBACK,
  })
  @IsOptional()
  @IsEnum(OutOfScopePolicy)
  outOfScopePolicy?: OutOfScopePolicy;
}

export class UpdateMessagingChannelDto {
  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  displayName?: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 40 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(40)
  phoneNumber?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 4096 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(4096)
  accessToken?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 1024 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(1024)
  verifyToken?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true })
  tokenExpiresAt?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isAutomationEnabled?: boolean;

  @ApiPropertyOptional({ enum: AiReplyMode })
  @IsOptional()
  @IsEnum(AiReplyMode)
  replyMode?: AiReplyMode;

  @ApiPropertyOptional({ nullable: true, maxLength: 1000 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(1000)
  welcomeMessage?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 1000 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(1000)
  fallbackMessage?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  handoverEnabled?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @Transform(normalizeKeywords)
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  handoverKeywords?: string[];

  @ApiPropertyOptional({ minimum: 0, maximum: 1 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  confidenceThreshold?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  businessHoursEnabled?: boolean;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  businessHoursTimezone?: string;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @Matches(HH_MM_REGEX, {
    message: 'businessHoursStart must be in HH:MM 24-hour format.',
  })
  businessHoursStart?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @Matches(HH_MM_REGEX, {
    message: 'businessHoursEnd must be in HH:MM 24-hour format.',
  })
  businessHoursEnd?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 1000 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(1000)
  outOfHoursMessage?: string | null;

  @ApiPropertyOptional({ enum: OutOfScopePolicy })
  @IsOptional()
  @IsEnum(OutOfScopePolicy)
  outOfScopePolicy?: OutOfScopePolicy;
}

export class ReconnectMessagingChannelDto {
  @ApiPropertyOptional({ nullable: true, maxLength: 4096 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(4096)
  accessToken?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 1024 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(1024)
  verifyToken?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true })
  tokenExpiresAt?: string | null;
}

export class ListMessagingChannelsDto {
  @ApiPropertyOptional({ enum: MessagingPlatform })
  @IsOptional()
  @IsEnum(MessagingPlatform)
  channel?: MessagingPlatform;

  @ApiPropertyOptional({ enum: ConnectionStatus })
  @IsOptional()
  @IsEnum(ConnectionStatus)
  status?: ConnectionStatus;
}

export class MessagingChannelResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ enum: MessagingPlatform })
  channel!: MessagingPlatform;

  @ApiProperty({ enum: ConnectionStatus })
  status!: ConnectionStatus;

  @ApiProperty()
  isAutomationEnabled!: boolean;

  @ApiProperty({ enum: AiReplyMode })
  replyMode!: AiReplyMode;

  @ApiProperty()
  displayName!: string;

  @ApiPropertyOptional({ nullable: true })
  phoneNumber!: string | null;

  @ApiProperty()
  externalAccountId!: string;

  @ApiProperty()
  hasAccessToken!: boolean;

  @ApiProperty()
  hasVerifyToken!: boolean;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  tokenExpiresAt!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  welcomeMessage!: string | null;

  @ApiPropertyOptional({ nullable: true })
  fallbackMessage!: string | null;

  @ApiProperty()
  handoverEnabled!: boolean;

  @ApiProperty({ type: [String] })
  handoverKeywords!: string[];

  @ApiProperty()
  confidenceThreshold!: number;

  @ApiProperty()
  businessHoursEnabled!: boolean;

  @ApiProperty()
  businessHoursTimezone!: string;

  @ApiPropertyOptional({ nullable: true })
  businessHoursStart!: string | null;

  @ApiPropertyOptional({ nullable: true })
  businessHoursEnd!: string | null;

  @ApiPropertyOptional({ nullable: true })
  outOfHoursMessage!: string | null;

  @ApiProperty({ enum: OutOfScopePolicy })
  outOfScopePolicy!: OutOfScopePolicy;

  @ApiProperty()
  receivedCount!: number;

  @ApiProperty()
  aiRepliesCount!: number;

  @ApiProperty()
  humanRepliesCount!: number;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  connectedAt!: Date | null;

  @ApiPropertyOptional({
    description: 'Meta Webhook Callback URL for verifying this channel',
  })
  webhookUrl?: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}
