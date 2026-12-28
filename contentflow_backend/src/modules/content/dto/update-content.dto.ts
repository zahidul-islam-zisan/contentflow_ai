import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { IsRichTextJson } from '../../../common/validators/rich-text.validator.js';
import { ContentStatus, ContentType } from '../../../generated/prisma/enums.js';
import {
  normalizeNullableSlug,
  normalizeOptionalText,
  SLUG_REGEX,
} from './create-content.dto.js';

export class UpdateContentDto {
  @ApiPropertyOptional({ example: 'Updated News Headline' })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Title cannot be empty.' })
  @MaxLength(280)
  title?: string;

  @ApiPropertyOptional({ nullable: true, example: 'updated-news-headline' })
  @Transform(({ value }) => normalizeNullableSlug(value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(160)
  @Matches(SLUG_REGEX, {
    message:
      'Slug must contain lowercase letters, numbers, and single hyphens only.',
  })
  slug?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'Transport' })
  @Transform(({ value }) => normalizeOptionalText(value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(80)
  category?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'Updated concise summary.' })
  @Transform(({ value }) => normalizeOptionalText(value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional({ enum: ContentType })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(ContentType)
  contentType?: ContentType;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @ValidateIf((_, value) => value !== undefined)
  @IsRichTextJson()
  body?: Record<string, unknown>;

  @ApiPropertyOptional({
    enum: [ContentStatus.DRAFT, ContentStatus.READY],
    description:
      'Use /archive and /restore endpoints for ARCHIVED transitions.',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn([ContentStatus.DRAFT, ContentStatus.READY], {
    message:
      'Status via PATCH must be DRAFT or READY; use /archive or /restore for ARCHIVED.',
  })
  status?: ContentStatus;
}
