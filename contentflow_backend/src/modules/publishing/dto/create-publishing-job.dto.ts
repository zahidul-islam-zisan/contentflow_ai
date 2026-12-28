import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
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
  ValidateNested,
} from 'class-validator';
import {
  Platform,
  PublishingStatus,
  PublishingTargetType,
} from '../../../generated/prisma/enums.js';

function emptyStringToNull({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export enum InitialPublishingMode {
  DRAFT = 'DRAFT',
  SCHEDULED = 'SCHEDULED',
  QUEUED = 'QUEUED',
}

export class CreatePublishingJobDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  contentId!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Defaults to content.currentVersionId when omitted',
  })
  @IsOptional()
  @IsUUID()
  sourceVersionId?: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  contentVariantId?: string | null;

  @ApiProperty({ enum: PublishingTargetType })
  @IsEnum(PublishingTargetType)
  targetType!: PublishingTargetType;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  socialAccountId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  websiteIntegrationId?: string | null;

  @ApiPropertyOptional({
    enum: InitialPublishingMode,
    default: InitialPublishingMode.DRAFT,
  })
  @IsOptional()
  @IsEnum(InitialPublishingMode)
  status?: InitialPublishingMode;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true })
  scheduledAt?: string | null;

  @ApiPropertyOptional({ minimum: 1, maximum: 10, default: 3 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  maxAttempts?: number;

  @ApiPropertyOptional({ nullable: true, maxLength: 160 })
  @IsOptional()
  @Transform(emptyStringToNull)
  @IsString()
  @MaxLength(160)
  idempotencyKey?: string | null;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description:
      'Optional website/social metadata overrides merged into frozen payloadSnapshot',
  })
  @IsOptional()
  @IsObject()
  payloadOverrides?: Record<string, unknown>;
}

export class PublishingBatchTargetDto {
  @ApiProperty({ enum: PublishingTargetType })
  @IsEnum(PublishingTargetType)
  targetType!: PublishingTargetType;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  socialAccountId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  websiteIntegrationId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  contentVariantId?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 160 })
  @IsOptional()
  @Transform(emptyStringToNull)
  @IsString()
  @MaxLength(160)
  idempotencyKey?: string | null;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @IsOptional()
  @IsObject()
  payloadOverrides?: Record<string, unknown>;
}

export class CreateBatchPublishingJobsDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  contentId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  sourceVersionId?: string;

  @ApiPropertyOptional({
    enum: InitialPublishingMode,
    default: InitialPublishingMode.QUEUED,
  })
  @IsOptional()
  @IsEnum(InitialPublishingMode)
  status?: InitialPublishingMode;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true })
  scheduledAt?: string | null;

  @ApiProperty({ type: [PublishingBatchTargetDto], minItems: 1, maxItems: 15 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(15)
  @ValidateNested({ each: true })
  @Type(() => PublishingBatchTargetDto)
  targets!: PublishingBatchTargetDto[];
}

export class UpdatePublishingJobDto {
  @ApiPropertyOptional({ enum: InitialPublishingMode })
  @IsOptional()
  @IsEnum(InitialPublishingMode)
  status?: InitialPublishingMode;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true })
  scheduledAt?: string | null;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @IsOptional()
  @IsObject()
  payloadOverrides?: Record<string, unknown>;
}

export enum PublishingSortBy {
  SCHEDULED_AT = 'scheduledAt',
  PUBLISHED_AT = 'publishedAt',
  UPDATED_AT = 'updatedAt',
  CREATED_AT = 'createdAt',
  LATEST_REACH = 'latestReach',
}

export class ListPublishingJobsDto {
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

  @ApiPropertyOptional({ enum: PublishingStatus })
  @IsOptional()
  @IsEnum(PublishingStatus)
  status?: PublishingStatus;

  @ApiPropertyOptional({ enum: PublishingTargetType })
  @IsOptional()
  @IsEnum(PublishingTargetType)
  targetType?: PublishingTargetType;

  @ApiPropertyOptional({ enum: Platform })
  @IsOptional()
  @IsEnum(Platform)
  platform?: Platform;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  contentId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  socialAccountId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  websiteIntegrationId?: string;

  @ApiPropertyOptional({ description: 'Search by content headline' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({
    enum: PublishingSortBy,
    default: PublishingSortBy.UPDATED_AT,
  })
  @IsOptional()
  @IsEnum(PublishingSortBy)
  sortBy: PublishingSortBy = PublishingSortBy.UPDATED_AT;
}

export class CalendarQueryDto {
  @ApiProperty({ type: String, format: 'date-time' })
  @IsISO8601({ strict: true })
  from!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  @IsISO8601({ strict: true })
  to!: string;

  @ApiPropertyOptional({ enum: Platform })
  @IsOptional()
  @IsEnum(Platform)
  platform?: Platform;

  @ApiPropertyOptional({ enum: PublishingTargetType })
  @IsOptional()
  @IsEnum(PublishingTargetType)
  targetType?: PublishingTargetType;

  @ApiPropertyOptional({ enum: PublishingStatus })
  @IsOptional()
  @IsEnum(PublishingStatus)
  status?: PublishingStatus;
}
