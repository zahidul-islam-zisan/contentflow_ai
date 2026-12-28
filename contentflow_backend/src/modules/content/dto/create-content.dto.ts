import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { IsRichTextJson } from '../../../common/validators/rich-text.validator.js';
import { ContentStatus, ContentType } from '../../../generated/prisma/enums.js';

export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function normalizeNullableSlug(value: unknown): unknown {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim().toLowerCase();
  return trimmed === '' ? null : trimmed;
}

export function normalizeOptionalText(value: unknown): unknown {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

export class CreateContentDto {
  @ApiProperty({ example: 'Dhaka Metro Rail Extends Evening Service Hours' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Title is required.' })
  @MaxLength(280)
  title!: string;

  @ApiPropertyOptional({
    nullable: true,
    example: 'dhaka-metro-rail-evening-hours',
    description:
      'Unique kebab-case slug per owner; omit or null for unslugged posts',
  })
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

  @ApiPropertyOptional({
    nullable: true,
    example:
      'Metro Rail services will extend evening operations until 11 PM starting next month.',
  })
  @Transform(({ value }) => normalizeOptionalText(value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiProperty({ enum: ContentType, example: ContentType.ARTICLE })
  @IsEnum(ContentType)
  contentType!: ContentType;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    example: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Dhaka Metro Rail will run until 11 PM.' },
          ],
        },
      ],
    },
  })
  @IsRichTextJson()
  body!: Record<string, unknown>;

  @ApiPropertyOptional({
    enum: [ContentStatus.DRAFT, ContentStatus.READY],
    default: ContentStatus.DRAFT,
  })
  @IsOptional()
  @IsIn([ContentStatus.DRAFT, ContentStatus.READY], {
    message: 'Initial content status must be DRAFT or READY.',
  })
  status?: ContentStatus;
}
