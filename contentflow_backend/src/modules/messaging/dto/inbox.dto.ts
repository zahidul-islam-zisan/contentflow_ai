import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  AiReplyMode,
  AutomationLogStatus,
  ConversationStatus,
  MessageDeliveryStatus,
  MessageSender,
  MessagingPlatform,
} from '../../../generated/prisma/enums.js';

function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function emptyStringToNull({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function parseQueryBoolean({ value }: { value: unknown }): unknown {
  if (value === undefined) return undefined;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
  }
  return value;
}

export class IngestIncomingMessageDto {
  @ApiProperty({ maxLength: 160, example: 'wa_user_8801700001111' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  externalCustomerId!: string;

  @ApiProperty({ maxLength: 160, example: 'Farhana Rahman' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  customerName!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 160, example: 'Dhaka, BD' })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(160)
  customerLocation?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 2000 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(2000)
  customerAvatarUrl?: string | null;

  @ApiProperty({
    maxLength: 8000,
    example: 'How much is the monthly digital subscription?',
  })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(8000)
  bodyText!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 160 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(160)
  externalMessageId?: string | null;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  @IsOptional()
  @IsObject()
  rawPayload?: Record<string, unknown> | null;
}

export class ListConversationsDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({ enum: MessagingPlatform })
  @IsOptional()
  @IsEnum(MessagingPlatform)
  channel?: MessagingPlatform;

  @ApiPropertyOptional({ enum: ConversationStatus })
  @IsOptional()
  @IsEnum(ConversationStatus)
  status?: ConversationStatus;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(parseQueryBoolean)
  @IsBoolean()
  unreadOnly?: boolean;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(parseQueryBoolean)
  @IsBoolean()
  isAutomationPaused?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  search?: string;
}

export class UpdateConversationDto {
  @ApiPropertyOptional({ enum: ConversationStatus })
  @IsOptional()
  @IsEnum(ConversationStatus)
  status?: ConversationStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isAutomationPaused?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  tags?: string[];

  @ApiPropertyOptional({ nullable: true, maxLength: 2000 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(2000)
  internalNote?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  markAsRead?: boolean;
}

export class ApproveDraftReplyDto {
  @ApiPropertyOptional({
    maxLength: 8000,
    description: 'Optional edited reply text',
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(8000)
  bodyText?: string;
}

export class SendHumanReplyDto {
  @ApiProperty({ maxLength: 8000 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(8000)
  bodyText!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  pauseAutomation?: boolean;
}

export class ListAutomationLogsDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({ enum: MessagingPlatform })
  @IsOptional()
  @IsEnum(MessagingPlatform)
  channel?: MessagingPlatform;

  @ApiPropertyOptional({ enum: AutomationLogStatus })
  @IsOptional()
  @IsEnum(AutomationLogStatus)
  status?: AutomationLogStatus;

  @ApiPropertyOptional({ enum: AiReplyMode })
  @IsOptional()
  @IsEnum(AiReplyMode)
  modeUsed?: AiReplyMode;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  search?: string;
}

export class MessageResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  conversationId!: string;

  @ApiProperty({ format: 'uuid' })
  channelId!: string;

  @ApiProperty({ enum: MessageSender })
  sender!: MessageSender;

  @ApiProperty({ enum: MessageDeliveryStatus })
  deliveryStatus!: MessageDeliveryStatus;

  @ApiPropertyOptional({ enum: AiReplyMode, nullable: true })
  replyModeUsed!: AiReplyMode | null;

  @ApiProperty()
  bodyText!: string;

  @ApiPropertyOptional({ nullable: true })
  externalMessageId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  confidenceScore!: number | null;

  @ApiPropertyOptional({ type: Array, nullable: true })
  retrievedSources!: unknown;

  @ApiProperty()
  isEdited!: boolean;

  @ApiProperty()
  isApproved!: boolean;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  approvedAt!: Date | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  sentAt!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  errorMessage!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;
}

export class ConversationSummaryResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ format: 'uuid' })
  channelId!: string;

  @ApiProperty({ enum: MessagingPlatform })
  channel!: MessagingPlatform;

  @ApiProperty()
  externalCustomerId!: string;

  @ApiProperty()
  customerName!: string;

  @ApiPropertyOptional({ nullable: true })
  customerLocation!: string | null;

  @ApiPropertyOptional({ nullable: true })
  customerAvatarUrl!: string | null;

  @ApiProperty({ enum: ConversationStatus })
  status!: ConversationStatus;

  @ApiProperty()
  isAutomationPaused!: boolean;

  @ApiProperty()
  unreadCount!: number;

  @ApiProperty()
  totalConversationsCount!: number;

  @ApiProperty({ type: [String] })
  tags!: string[];

  @ApiPropertyOptional({ nullable: true })
  internalNote!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  firstContactAt!: Date;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  lastMessageAt!: Date | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  lastCustomerMessageAt!: Date | null;

  @ApiPropertyOptional({ type: MessageResponseDto, nullable: true })
  lastMessage!: MessageResponseDto | null;
}

export class ConversationDetailResponseDto extends ConversationSummaryResponseDto {
  @ApiProperty({ type: [MessageResponseDto] })
  messages!: MessageResponseDto[];
}

export class PaginatedConversationsResponseDto {
  @ApiProperty({ type: [ConversationSummaryResponseDto] })
  items!: ConversationSummaryResponseDto[];

  @ApiProperty({
    example: { total: 1, page: 1, limit: 20, totalPages: 1 },
  })
  meta!: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export class IngestMessageResultDto {
  @ApiProperty({ type: ConversationDetailResponseDto })
  conversation!: ConversationDetailResponseDto;

  @ApiProperty({ type: MessageResponseDto })
  incomingMessage!: MessageResponseDto;

  @ApiPropertyOptional({ type: MessageResponseDto, nullable: true })
  generatedReply!: MessageResponseDto | null;

  @ApiPropertyOptional({ enum: AutomationLogStatus, nullable: true })
  automationOutcome!: AutomationLogStatus | null;
}

export class AutomationLogResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  channelId!: string;

  @ApiProperty({ format: 'uuid' })
  conversationId!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  incomingMessageId!: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  replyMessageId!: string | null;

  @ApiProperty({ enum: MessagingPlatform })
  channel!: MessagingPlatform;

  @ApiProperty()
  customerName!: string;

  @ApiProperty()
  incomingText!: string;

  @ApiPropertyOptional({ nullable: true })
  generatedReplyText!: string | null;

  @ApiProperty({ enum: AiReplyMode })
  modeUsed!: AiReplyMode;

  @ApiProperty({ enum: AutomationLogStatus })
  status!: AutomationLogStatus;

  @ApiPropertyOptional({ nullable: true })
  confidenceScore!: number | null;

  @ApiProperty({ type: Array })
  retrievedSources!: unknown;

  @ApiPropertyOptional({ nullable: true })
  responseTimeMs!: number | null;

  @ApiPropertyOptional({ nullable: true })
  errorMessage!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;
}

export class PaginatedAutomationLogsResponseDto {
  @ApiProperty({ type: [AutomationLogResponseDto] })
  items!: AutomationLogResponseDto[];

  @ApiProperty({
    example: { total: 1, page: 1, limit: 20, totalPages: 1 },
  })
  meta!: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export class AutomationOverviewResponseDto {
  @ApiProperty()
  connectedChannels!: number;

  @ApiProperty()
  totalIncomingMessages!: number;

  @ApiProperty()
  aiRepliesCount!: number;

  @ApiProperty()
  humanRepliesCount!: number;

  @ApiProperty()
  pendingApprovalsCount!: number;

  @ApiProperty()
  escalatedCount!: number;

  @ApiProperty()
  automationSuccessRate!: number;

  @ApiProperty({ type: Array })
  channels!: unknown[];

  @ApiProperty({ type: [AutomationLogResponseDto] })
  recentActivity!: AutomationLogResponseDto[];
}
