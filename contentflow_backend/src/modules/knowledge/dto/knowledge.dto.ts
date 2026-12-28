import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  KnowledgeCategory,
  KnowledgeIndexStatus,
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

export class CreateKnowledgeSourceDto {
  @ApiProperty({ enum: KnowledgeCategory })
  @IsEnum(KnowledgeCategory)
  category!: KnowledgeCategory;

  @ApiProperty({ maxLength: 200, example: 'Editorial Subscription Pricing' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiProperty({
    maxLength: 100_000,
    example:
      'Monthly digital pass costs $9/month; annual institutional newsroom licenses start at $99/year.',
  })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100_000)
  contentText!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 2000 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2000)
  sourceUrl?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 255 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(255)
  fileName?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    maxLength: 80,
    example: 'application/pdf',
  })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(80)
  fileType?: string | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0, maximum: 104_857_600 })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsInt()
  @Min(0)
  @Max(104_857_600)
  fileSizeBytes?: number | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 500 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(500)
  storageKey?: string | null;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown> | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  autoIndex?: boolean;
}

export class UpdateKnowledgeSourceDto {
  @ApiPropertyOptional({ enum: KnowledgeCategory })
  @IsOptional()
  @IsEnum(KnowledgeCategory)
  category?: KnowledgeCategory;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ maxLength: 100_000 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100_000)
  contentText?: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 2000 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2000)
  sourceUrl?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 255 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(255)
  fileName?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 80 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(80)
  fileType?: string | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0, maximum: 104_857_600 })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsInt()
  @Min(0)
  @Max(104_857_600)
  fileSizeBytes?: number | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 500 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(500)
  storageKey?: string | null;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown> | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  autoIndex?: boolean;
}

export class ListKnowledgeSourcesDto {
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

  @ApiPropertyOptional({ enum: KnowledgeCategory })
  @IsOptional()
  @IsEnum(KnowledgeCategory)
  category?: KnowledgeCategory;

  @ApiPropertyOptional({ enum: KnowledgeIndexStatus })
  @IsOptional()
  @IsEnum(KnowledgeIndexStatus)
  indexingStatus?: KnowledgeIndexStatus;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(parseQueryBoolean)
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  search?: string;
}

export class SearchKnowledgeQueryDto {
  @ApiProperty({ maxLength: 500 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  q!: string;

  @ApiPropertyOptional({ default: 5, minimum: 1, maximum: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  limit = 5;
}

export class KnowledgeChunkResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  chunkIndex!: number;

  @ApiProperty()
  chunkText!: string;

  @ApiProperty()
  tokenCount!: number;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  metadata!: unknown;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;
}

export class KnowledgeSourceResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ enum: KnowledgeCategory })
  category!: KnowledgeCategory;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  contentText!: string;

  @ApiProperty({ enum: KnowledgeIndexStatus })
  indexingStatus!: KnowledgeIndexStatus;

  @ApiPropertyOptional({ nullable: true })
  sourceUrl!: string | null;

  @ApiPropertyOptional({ nullable: true })
  fileName!: string | null;

  @ApiPropertyOptional({ nullable: true })
  fileType!: string | null;

  @ApiPropertyOptional({ nullable: true })
  fileSizeBytes!: number | null;

  @ApiPropertyOptional({ nullable: true })
  storageKey!: string | null;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  metadata!: unknown;

  @ApiProperty()
  chunksCount!: number;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  indexedAt!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  errorMessage!: string | null;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class KnowledgeSourceDetailResponseDto extends KnowledgeSourceResponseDto {
  @ApiProperty({ type: [KnowledgeChunkResponseDto] })
  chunks!: KnowledgeChunkResponseDto[];
}

export class KnowledgeSummaryDto {
  @ApiProperty()
  totalSources!: number;

  @ApiProperty()
  indexedSources!: number;

  @ApiProperty()
  pendingSources!: number;

  @ApiProperty()
  failedSources!: number;

  @ApiProperty()
  totalChunks!: number;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  lastUpdatedAt!: Date | null;
}

export class PaginatedKnowledgeSourcesResponseDto {
  @ApiProperty({ type: [KnowledgeSourceResponseDto] })
  items!: KnowledgeSourceResponseDto[];

  @ApiProperty({ type: KnowledgeSummaryDto })
  summary!: KnowledgeSummaryDto;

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

export class KnowledgeRetrievalMatchDto {
  @ApiProperty({ format: 'uuid' })
  sourceId!: string;

  @ApiProperty()
  sourceTitle!: string;

  @ApiProperty({ enum: KnowledgeCategory })
  category!: KnowledgeCategory;

  @ApiProperty({ format: 'uuid' })
  chunkId!: string;

  @ApiProperty()
  chunkIndex!: number;

  @ApiProperty()
  excerpt!: string;

  @ApiProperty()
  score!: number;
}
