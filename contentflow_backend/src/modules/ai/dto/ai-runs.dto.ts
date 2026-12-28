import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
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
  ValidateIf,
} from 'class-validator';
import {
  AiGenerationStatus,
  AiGenerationTaskType,
  Platform,
} from '../../../generated/prisma/enums.js';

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

export class CreateAiGenerationRunDto {
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  contentId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  sourceVersionId?: string | null;

  @ApiProperty({ enum: AiGenerationTaskType })
  @IsEnum(AiGenerationTaskType)
  taskType!: AiGenerationTaskType;

  @ApiProperty({ enum: AiGenerationStatus })
  @IsEnum(AiGenerationStatus)
  status!: AiGenerationStatus;

  @ApiProperty({ maxLength: 100, example: 'gemini-2.5-flash' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  modelName!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 50, example: 'English' })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(50)
  language?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    maxLength: 50,
    example: 'Journalistic',
  })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(50)
  tone?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 50, example: 'Medium' })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(50)
  targetLength?: string | null;

  @ApiPropertyOptional({ enum: Platform, nullable: true })
  @IsOptional()
  @IsEnum(Platform)
  targetPlatform?: Platform | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 2000 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(2000)
  promptSummary?: string | null;

  @ApiPropertyOptional({
    type: [String],
    example: ['metro', 'dhaka', 'commuters'],
  })
  @IsOptional()
  @Transform(normalizeKeywords)
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  inputKeywords?: string[];

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  @IsOptional()
  @IsObject()
  outputSnapshot?: Record<string, unknown> | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0, maximum: 10_000_000 })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  promptTokens?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0, maximum: 10_000_000 })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  completionTokens?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0, maximum: 3_600_000 })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsInt()
  @Min(0)
  @Max(3_600_000)
  durationMs?: number | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 2000 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(2000)
  errorMessage?: string | null;
}

export class StudioPreviewAssistDto {
  @ApiProperty({
    enum: AiGenerationTaskType,
    example: AiGenerationTaskType.GENERATE_ARTICLE,
  })
  @IsEnum(AiGenerationTaskType)
  taskType!: AiGenerationTaskType;

  @ApiProperty({
    maxLength: 280,
    example: 'Dhaka Metro Rail Extends Evening Service Hours',
  })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(280)
  topic!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 25_000 })
  @Transform(emptyStringToNull)
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(25_000)
  sourceText?: string | null;

  @ApiPropertyOptional({
    type: [String],
    example: ['Metro Rail', 'Dhaka', 'Transit'],
  })
  @IsOptional()
  @Transform(normalizeKeywords)
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  keywords?: string[];

  @ApiPropertyOptional({ default: 'English', maxLength: 50 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  language?: string;

  @ApiPropertyOptional({ default: 'Journalistic', maxLength: 50 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  tone?: string;

  @ApiPropertyOptional({ default: 'Medium', maxLength: 50 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  targetLength?: string;

  @ApiPropertyOptional({ enum: Platform, nullable: true })
  @IsOptional()
  @IsEnum(Platform)
  targetPlatform?: Platform | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  contentId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  sourceVersionId?: string | null;
}

export class ListAiRunsDto {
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

  @ApiPropertyOptional({ enum: AiGenerationTaskType })
  @IsOptional()
  @IsEnum(AiGenerationTaskType)
  taskType?: AiGenerationTaskType;

  @ApiPropertyOptional({ enum: AiGenerationStatus })
  @IsOptional()
  @IsEnum(AiGenerationStatus)
  status?: AiGenerationStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  contentId?: string;

  @ApiPropertyOptional({ enum: Platform })
  @IsOptional()
  @IsEnum(Platform)
  targetPlatform?: Platform;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;
}

export class AiGenerationRunResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  contentId!: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  sourceVersionId!: string | null;

  @ApiProperty({ enum: AiGenerationTaskType })
  taskType!: AiGenerationTaskType;

  @ApiProperty({ enum: AiGenerationStatus })
  status!: AiGenerationStatus;

  @ApiProperty()
  modelName!: string;

  @ApiPropertyOptional({ nullable: true })
  language!: string | null;

  @ApiPropertyOptional({ nullable: true })
  tone!: string | null;

  @ApiPropertyOptional({ nullable: true })
  targetLength!: string | null;

  @ApiPropertyOptional({ enum: Platform, nullable: true })
  targetPlatform!: Platform | null;

  @ApiPropertyOptional({ nullable: true })
  promptSummary!: string | null;

  @ApiProperty({ type: [String] })
  inputKeywords!: string[];

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  outputSnapshot!: unknown;

  @ApiPropertyOptional({ nullable: true })
  promptTokens!: number | null;

  @ApiPropertyOptional({ nullable: true })
  completionTokens!: number | null;

  @ApiPropertyOptional({ nullable: true })
  durationMs!: number | null;

  @ApiPropertyOptional({ nullable: true })
  errorMessage!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;
}

export class PaginatedAiRunsResponseDto {
  @ApiProperty({ type: [AiGenerationRunResponseDto] })
  items!: AiGenerationRunResponseDto[];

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

export class AiTaskTypeStatDto {
  @ApiProperty({ enum: AiGenerationTaskType })
  taskType!: AiGenerationTaskType;

  @ApiProperty()
  count!: number;
}

export class AiTelemetrySummaryResponseDto {
  @ApiProperty()
  totalRuns!: number;

  @ApiProperty()
  succeededRuns!: number;

  @ApiProperty()
  failedRuns!: number;

  @ApiProperty()
  successRate!: number;

  @ApiProperty()
  totalPromptTokens!: number;

  @ApiProperty()
  totalCompletionTokens!: number;

  @ApiProperty()
  avgDurationMs!: number;

  @ApiProperty({ type: [AiTaskTypeStatDto] })
  byTaskType!: AiTaskTypeStatDto[];
}

export class StudioPreviewResponseDto {
  @ApiProperty({ type: AiGenerationRunResponseDto })
  run!: AiGenerationRunResponseDto;

  @ApiProperty({ type: 'object', additionalProperties: true })
  preview!: Record<string, unknown>;
}
