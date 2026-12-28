import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { IsRichTextJson } from '../../../common/validators/rich-text.validator.js';
import { Platform, VariantStatus } from '../../../generated/prisma/enums.js';
import { normalizeOptionalText } from './create-content.dto.js';

export function normalizeHashtags(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((item) => (typeof item === 'string' ? item.trim() : item));
}

export class CreateVariantItemDto {
  @ApiProperty({ enum: Platform, example: Platform.FACEBOOK })
  @IsEnum(Platform)
  platform!: Platform;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Source ContentVersion ID; defaults to the Content currentVersionId',
  })
  @IsOptional()
  @IsUUID()
  sourceVersionId?: string;

  @ApiPropertyOptional({
    enum: [VariantStatus.DRAFT, VariantStatus.READY],
    default: VariantStatus.DRAFT,
  })
  @IsOptional()
  @IsIn([VariantStatus.DRAFT, VariantStatus.READY])
  status?: VariantStatus;

  @ApiPropertyOptional({ nullable: true, example: 'Dhaka Metro Rail Update' })
  @Transform(({ value }) => normalizeOptionalText(value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(280)
  title?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    example: 'Evening metro services extended to 11 PM starting next month.',
  })
  @Transform(({ value }) => normalizeOptionalText(value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(5000)
  caption?: string | null;

  @ApiPropertyOptional({
    type: [String],
    example: ['#DhakaMetro', '#NewsUpdate'],
  })
  @IsOptional()
  @Transform(({ value }) => normalizeHashtags(value))
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  hashtags?: string[];

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    example: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Facebook post body' }],
        },
      ],
    },
  })
  @IsRichTextJson()
  body!: Record<string, unknown>;
}

export class CreateContentVariantsDto {
  @ApiProperty({
    type: [CreateVariantItemDto],
    description:
      'Selected platform variants to create (only for platforms specified)',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => CreateVariantItemDto)
  variants!: CreateVariantItemDto[];
}
