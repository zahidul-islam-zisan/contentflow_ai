import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  AiHandoverPolicy,
  AiReplyMode,
  PublishBehavior,
  SocialAccountPlatform,
} from '../../../generated/prisma/enums.js';

function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class UpdateSettingsDto {
  @ApiPropertyOptional({ nullable: true, maxLength: 160 })
  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  })
  @IsString()
  @MaxLength(160)
  organizationName?: string | null;

  @ApiPropertyOptional({ example: 'English', maxLength: 60 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  defaultLanguage?: string;

  @ApiPropertyOptional({ example: 'Asia/Dhaka', maxLength: 64 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({ example: 'Professional', maxLength: 60 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  defaultTone?: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  defaultWebsiteId?: string | null;

  @ApiPropertyOptional({ enum: PublishBehavior })
  @IsOptional()
  @IsEnum(PublishBehavior)
  defaultPublishBehavior?: PublishBehavior;

  @ApiPropertyOptional({
    enum: SocialAccountPlatform,
    isArray: true,
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsEnum(SocialAccountPlatform, { each: true })
  defaultPlatforms?: SocialAccountPlatform[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  autoPublish?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  bestTimeOptimization?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  seoAutoMeta?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  seoAutoSlug?: boolean;

  @ApiPropertyOptional({ enum: AiReplyMode })
  @IsOptional()
  @IsEnum(AiReplyMode)
  aiDefaultMode?: AiReplyMode;

  @ApiPropertyOptional({ example: 'Journalistic', maxLength: 60 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  aiDefaultTone?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 1, example: 0.75 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1)
  aiConfidenceThreshold?: number;

  @ApiPropertyOptional({ enum: AiHandoverPolicy })
  @IsOptional()
  @IsEnum(AiHandoverPolicy)
  aiHandoverPolicy?: AiHandoverPolicy;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  kbAutoReindex?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  kbStaleReminder?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyIncomingMessages?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyPendingApprovals?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyPublishSuccess?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyPublishFailures?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyAutomationErrors?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyWeeklyDigest?: boolean;
}
