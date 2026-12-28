import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

function emptyStringToUndefined({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

function parseOptionalMultipartInt({ value }: { value: unknown }): unknown {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) return undefined;
    if (!/^-?\d+$/.test(trimmed)) return Number.NaN;
    return Number.parseInt(trimmed, 10);
  }
  return value;
}

export class UploadMediaDto {
  @ApiPropertyOptional({
    example: 'Dhaka Metro Rail evening train arriving at station',
    maxLength: 500,
  })
  @IsOptional()
  @Transform(emptyStringToUndefined)
  @IsString()
  @MaxLength(500)
  altText?: string;

  @ApiPropertyOptional({ example: 1200, minimum: 1, maximum: 50000 })
  @IsOptional()
  @Transform(parseOptionalMultipartInt)
  @IsInt()
  @Min(1)
  @Max(50_000)
  width?: number;

  @ApiPropertyOptional({ example: 630, minimum: 1, maximum: 50000 })
  @IsOptional()
  @Transform(parseOptionalMultipartInt)
  @IsInt()
  @Min(1)
  @Max(50_000)
  height?: number;
}
