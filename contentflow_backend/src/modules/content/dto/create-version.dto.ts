import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { IsRichTextJson } from '../../../common/validators/rich-text.validator.js';
import { ContentType } from '../../../generated/prisma/enums.js';
import {
  normalizeNullableSlug,
  normalizeOptionalText,
  SLUG_REGEX,
} from './create-content.dto.js';

export class CreateContentVersionDto {
  @ApiPropertyOptional({ example: 'Revised News Headline' })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(280)
  title?: string;

  @ApiPropertyOptional({ nullable: true })
  @Transform(({ value }) => normalizeNullableSlug(value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(160)
  @Matches(SLUG_REGEX, {
    message:
      'Slug must contain lowercase letters, numbers, and single hyphens only.',
  })
  slug?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(({ value }) => normalizeOptionalText(value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(80)
  category?: string | null;

  @ApiPropertyOptional({ nullable: true })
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
}
