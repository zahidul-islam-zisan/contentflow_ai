import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ConnectionStatus,
  WebsiteAuthType,
  WebsiteType,
} from '../../../generated/prisma/enums.js';

export class WebsiteIntegrationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  siteUrl!: string;

  @ApiProperty({ enum: WebsiteType })
  type!: WebsiteType;

  @ApiProperty({ enum: ConnectionStatus })
  status!: ConnectionStatus;

  @ApiProperty()
  isPublishingActive!: boolean;

  @ApiProperty()
  defaultCategory!: string;

  @ApiPropertyOptional({ nullable: true })
  wpUsername!: string | null;

  @ApiPropertyOptional({ enum: WebsiteAuthType, nullable: true })
  authType!: WebsiteAuthType | null;

  @ApiPropertyOptional({ nullable: true })
  apiBaseUrl!: string | null;

  @ApiPropertyOptional({ nullable: true })
  publishEndpoint!: string | null;

  @ApiProperty({
    description:
      'True when sealed credentials exist in storage; secrets are never returned',
  })
  hasCredentials!: boolean;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  connectedAt!: Date | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  lastSyncAt!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  lastError!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class WebsiteTestConnectionResponseDto {
  @ApiProperty()
  success!: boolean;

  @ApiProperty()
  message!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  checkedAt!: Date;

  @ApiProperty({ type: WebsiteIntegrationResponseDto })
  integration!: WebsiteIntegrationResponseDto;
}
