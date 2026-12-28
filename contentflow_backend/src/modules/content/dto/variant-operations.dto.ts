import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { IsRichTextJson } from '../../../common/validators/rich-text.validator.js';
import { Platform, VariantStatus } from '../../../generated/prisma/enums.js';
import { normalizeOptionalText } from './create-content.dto.js';
import { normalizeHashtags } from './create-variants.dto.js';

export class ListVariantsDto {
  @ApiPropertyOptional({ enum: Platform })
  @IsOptional()
  @IsEnum(Platform)
  platform?: Platform;

  @ApiPropertyOptional({ enum: VariantStatus })
  @IsOptional()
  @IsEnum(VariantStatus)
  status?: VariantStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  sourceVersionId?: string;
}

export class UpdateVariantDto {
  @ApiPropertyOptional({ nullable: true })
  @Transform(({ value }) => normalizeOptionalText(value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(280)
  title?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(({ value }) => normalizeOptionalText(value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(5000)
  caption?: string | null;

  @ApiPropertyOptional({ type: [String] })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }) => normalizeHashtags(value))
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  hashtags?: string[];

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @ValidateIf((_, value) => value !== undefined)
  @IsRichTextJson()
  body?: Record<string, unknown>;

  @ApiPropertyOptional({ enum: [VariantStatus.DRAFT, VariantStatus.READY] })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn([VariantStatus.DRAFT, VariantStatus.READY], {
    message:
      'Status via PATCH must be DRAFT or READY; use /archive or /regenerate.',
  })
  status?: VariantStatus;
}

export class RegenerateVariantDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Target ContentVersion ID; defaults to currentVersionId',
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

  @ApiPropertyOptional({ nullable: true })
  @Transform(({ value }) => normalizeOptionalText(value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(280)
  title?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(({ value }) => normalizeOptionalText(value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(5000)
  caption?: string | null;

  @ApiPropertyOptional({ type: [String] })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }) => normalizeHashtags(value))
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  hashtags?: string[];

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @ValidateIf((_, value) => value !== undefined)
  @IsRichTextJson()
  body?: Record<string, unknown>;
}
