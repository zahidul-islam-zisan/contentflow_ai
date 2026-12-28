import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AiHandoverPolicy,
  AiReplyMode,
  ConnectionStatus,
  PublishBehavior,
  SocialAccountPlatform,
  WebsiteType,
} from '../../../generated/prisma/enums.js';

export class DefaultWebsiteSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  siteUrl!: string;

  @ApiProperty({ enum: WebsiteType })
  type!: WebsiteType;

  @ApiProperty({ enum: ConnectionStatus })
  status!: ConnectionStatus;
}

export class SettingsResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiPropertyOptional({ nullable: true })
  organizationName!: string | null;

  @ApiProperty()
  defaultLanguage!: string;

  @ApiProperty()
  timezone!: string;

  @ApiProperty()
  defaultTone!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  defaultWebsiteId!: string | null;

  @ApiPropertyOptional({ type: DefaultWebsiteSummaryDto, nullable: true })
  defaultWebsite!: DefaultWebsiteSummaryDto | null;

  @ApiProperty({ enum: PublishBehavior })
  defaultPublishBehavior!: PublishBehavior;

  @ApiProperty({ enum: SocialAccountPlatform, isArray: true })
  defaultPlatforms!: SocialAccountPlatform[];

  @ApiProperty()
  autoPublish!: boolean;

  @ApiProperty()
  bestTimeOptimization!: boolean;

  @ApiProperty()
  seoAutoMeta!: boolean;

  @ApiProperty()
  seoAutoSlug!: boolean;

  @ApiProperty({ enum: AiReplyMode })
  aiDefaultMode!: AiReplyMode;

  @ApiProperty()
  aiDefaultTone!: string;

  @ApiProperty()
  aiConfidenceThreshold!: number;

  @ApiProperty({ enum: AiHandoverPolicy })
  aiHandoverPolicy!: AiHandoverPolicy;

  @ApiProperty()
  kbAutoReindex!: boolean;

  @ApiProperty()
  kbStaleReminder!: boolean;

  @ApiProperty()
  notifyIncomingMessages!: boolean;

  @ApiProperty()
  notifyPendingApprovals!: boolean;

  @ApiProperty()
  notifyPublishSuccess!: boolean;

  @ApiProperty()
  notifyPublishFailures!: boolean;

  @ApiProperty()
  notifyAutomationErrors!: boolean;

  @ApiProperty()
  notifyWeeklyDigest!: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}
