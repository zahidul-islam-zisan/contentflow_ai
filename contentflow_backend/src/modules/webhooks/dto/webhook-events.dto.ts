import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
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
  MessagingPlatform,
  WebhookEventStatus,
} from '../../../generated/prisma/enums.js';

function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function emptyStringToNull({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export class CreateWebhookEventDto {
  @ApiProperty({ enum: MessagingPlatform })
  @IsEnum(MessagingPlatform)
  platform!: MessagingPlatform;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  channelId?: string | null;

  @ApiProperty({ maxLength: 200, example: 'wamid.HBgM8801711000001' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  externalEventId!: string;

  @ApiProperty({ maxLength: 100, example: 'messages.received' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  eventType!: string;

  @ApiPropertyOptional({
    enum: WebhookEventStatus,
    default: WebhookEventStatus.RECEIVED,
  })
  @IsOptional()
  @IsEnum(WebhookEventStatus)
  status?: WebhookEventStatus;

  @ApiProperty({ type: 'object', additionalProperties: true })
  @IsObject()
  payload!: Record<string, unknown>;

  @ApiPropertyOptional({ nullable: true, maxLength: 2000 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(2000)
  errorMessage?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true })
  processedAt?: string | null;
}

export class UpdateWebhookEventStatusDto {
  @ApiProperty({ enum: WebhookEventStatus })
  @IsEnum(WebhookEventStatus)
  status!: WebhookEventStatus;

  @ApiPropertyOptional({ nullable: true, maxLength: 2000 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(2000)
  errorMessage?: string | null;
}

export class ListWebhookEventsDto {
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
  platform?: MessagingPlatform;

  @ApiPropertyOptional({ enum: WebhookEventStatus })
  @IsOptional()
  @IsEnum(WebhookEventStatus)
  status?: WebhookEventStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  channelId?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  eventType?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;
}

export class PublicMetaWebhookDto {
  @ApiProperty({ maxLength: 200, example: 'meta_evt_10023' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  externalEventId!: string;

  @ApiProperty({ maxLength: 100, example: 'messages' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  eventType!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 160 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(160)
  externalAccountId?: string | null;

  @ApiProperty({ type: 'object', additionalProperties: true })
  @IsObject()
  payload!: Record<string, unknown>;
}

export class WebhookEventResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  userId!: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  channelId!: string | null;

  @ApiProperty({ enum: MessagingPlatform })
  platform!: MessagingPlatform;

  @ApiProperty()
  externalEventId!: string;

  @ApiProperty()
  eventType!: string;

  @ApiProperty({ enum: WebhookEventStatus })
  status!: WebhookEventStatus;

  @ApiProperty({ type: 'object', additionalProperties: true })
  payload!: unknown;

  @ApiPropertyOptional({ nullable: true })
  errorMessage!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  receivedAt!: Date;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  processedAt!: Date | null;
}

export class PaginatedWebhookEventsResponseDto {
  @ApiProperty({ type: [WebhookEventResponseDto] })
  items!: WebhookEventResponseDto[];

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

export class PublicWebhookAckDto {
  @ApiProperty()
  accepted!: boolean;

  @ApiProperty()
  duplicate!: boolean;

  @ApiProperty({ enum: WebhookEventStatus })
  status!: WebhookEventStatus;
}
