import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
} from 'class-validator';
import {
  ConnectionStatus,
  SocialAccountPlatform,
} from '../../../generated/prisma/enums.js';

function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function emptyStringToNull({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export class ConnectSocialAccountDto {
  @ApiProperty({ enum: SocialAccountPlatform })
  @IsEnum(SocialAccountPlatform)
  platform!: SocialAccountPlatform;

  @ApiProperty({ example: 'fb_page_10483921', maxLength: 160 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  externalAccountId!: string;

  @ApiProperty({ example: 'Daily Horizon News', maxLength: 160 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  displayName!: string;

  @ApiPropertyOptional({ example: '@dailyhorizonnews', nullable: true })
  @IsOptional()
  @Transform(emptyStringToNull)
  @IsString()
  @MaxLength(120)
  handle?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyStringToNull)
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    require_tld: false,
  })
  @MaxLength(1000)
  avatarUrl?: string | null;

  @ApiPropertyOptional({ minimum: 0, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  followersCount?: number | null;

  @ApiPropertyOptional({
    description: 'OAuth access token (sealed via AES-256-GCM before storage)',
    nullable: true,
  })
  @IsOptional()
  @Transform(emptyStringToNull)
  @IsString()
  @MaxLength(4000)
  accessToken?: string | null;

  @ApiPropertyOptional({
    description: 'OAuth refresh token (sealed via AES-256-GCM before storage)',
    nullable: true,
  })
  @IsOptional()
  @Transform(emptyStringToNull)
  @IsString()
  @MaxLength(4000)
  refreshToken?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601()
  tokenExpiresAt?: string | null;

  @ApiPropertyOptional({ type: [String], example: ['pages_manage_posts'] })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @Transform(({ value }) =>
    Array.isArray(value)
      ? value.map((v) => (typeof v === 'string' ? v.trim() : v))
      : value,
  )
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  scopes?: string[];
}

export class ListSocialAccountsDto {
  @ApiPropertyOptional({ enum: SocialAccountPlatform })
  @IsOptional()
  @IsEnum(SocialAccountPlatform)
  platform?: SocialAccountPlatform;

  @ApiPropertyOptional({ enum: ConnectionStatus })
  @IsOptional()
  @IsEnum(ConnectionStatus)
  status?: ConnectionStatus;
}
