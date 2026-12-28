import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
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
} from 'class-validator';
import { MediaType } from '../../../generated/prisma/enums.js';

export class CreateMediaAssetDto {
  @ApiProperty({ example: 'https://cdn.example.com/media/hero-image.jpg' })
  @IsUrl({ require_protocol: true, require_tld: false })
  @MaxLength(2048)
  url!: string;

  @ApiPropertyOptional({ example: 'uploads/2026/12/hero-image.jpg' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  storageKey?: string;

  @ApiProperty({ example: 'hero-image.jpg' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fileName!: string;

  @ApiProperty({ example: 'image/jpeg' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(127)
  mimeType!: string;

  @ApiProperty({ enum: MediaType, example: MediaType.IMAGE })
  @IsEnum(MediaType)
  mediaType!: MediaType;

  @ApiProperty({ example: 245760, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500 * 1024 * 1024)
  sizeBytes!: number;

  @ApiPropertyOptional({ example: 1200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50_000)
  width?: number;

  @ApiPropertyOptional({ example: 630 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50_000)
  height?: number;

  @ApiPropertyOptional({
    example: 'Dhaka Metro Rail evening train arriving at station',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  altText?: string;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}
