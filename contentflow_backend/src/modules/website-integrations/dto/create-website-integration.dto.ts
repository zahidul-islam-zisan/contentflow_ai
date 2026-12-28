import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
} from 'class-validator';
import {
  ConnectionStatus,
  WebsiteAuthType,
  WebsiteType,
} from '../../../generated/prisma/enums.js';

function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateWebsiteIntegrationDto {
  @ApiProperty({ example: 'Daily Horizon Portal', maxLength: 160 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name!: string;

  @ApiProperty({ example: 'https://dailyhorizon.news', maxLength: 500 })
  @Transform(trimString)
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    require_tld: false,
  })
  @MaxLength(500)
  siteUrl!: string;

  @ApiProperty({ enum: WebsiteType })
  @IsEnum(WebsiteType)
  type!: WebsiteType;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isPublishingActive?: boolean;

  @ApiPropertyOptional({ default: 'News', maxLength: 80 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  defaultCategory?: string;

  @ApiPropertyOptional({
    description: 'WordPress username (required for WORDPRESS only)',
    maxLength: 160,
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  wpUsername?: string;

  @ApiPropertyOptional({
    description: 'WordPress application password (required for WORDPRESS)',
    maxLength: 500,
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  applicationPassword?: string;

  @ApiPropertyOptional({
    enum: WebsiteAuthType,
    description: 'Custom API authentication scheme (required for CUSTOM_API)',
  })
  @IsOptional()
  @IsEnum(WebsiteAuthType)
  authType?: WebsiteAuthType;

  @ApiPropertyOptional({
    example: 'https://api.horizontech.io',
    description: 'Custom API base URL (required for CUSTOM_API)',
    maxLength: 500,
  })
  @IsOptional()
  @Transform(trimString)
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    require_tld: false,
  })
  @MaxLength(500)
  apiBaseUrl?: string;

  @ApiPropertyOptional({
    example: '/v1/articles',
    description: 'Custom API publish endpoint path (required for CUSTOM_API)',
    maxLength: 300,
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  publishEndpoint?: string;

  @ApiPropertyOptional({
    description:
      'Bearer token, API key value, or Basic password for CUSTOM_API',
    maxLength: 4000,
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  apiToken?: string;

  @ApiPropertyOptional({
    description: 'Header name when authType is API_KEY_HEADER',
    example: 'X-API-Key',
    maxLength: 120,
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  apiKeyHeader?: string;

  @ApiPropertyOptional({
    description: 'Username when authType is BASIC_AUTH',
    maxLength: 160,
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  basicUsername?: string;
}

export class ListWebsiteIntegrationsDto {
  @ApiPropertyOptional({ enum: WebsiteType })
  @IsOptional()
  @IsEnum(WebsiteType)
  type?: WebsiteType;

  @ApiPropertyOptional({ enum: ConnectionStatus })
  @IsOptional()
  @IsEnum(ConnectionStatus)
  status?: ConnectionStatus;
}
