import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ConnectionStatus,
  ContentStatus,
  ContentType,
  Platform,
  PublishingStatus,
  PublishingTargetType,
  SocialAccountPlatform,
  VariantStatus,
  WebsiteType,
} from '../../../generated/prisma/enums.js';

export class PublishingContentSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiPropertyOptional({ nullable: true })
  slug!: string | null;

  @ApiProperty({ enum: ContentType })
  contentType!: ContentType;

  @ApiProperty({ enum: ContentStatus })
  status!: ContentStatus;
}

export class PublishingVersionSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  versionNumber!: number;

  @ApiProperty()
  title!: string;
}

export class PublishingVariantSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: Platform })
  platform!: Platform;

  @ApiProperty({ enum: VariantStatus })
  status!: VariantStatus;

  @ApiPropertyOptional({ nullable: true })
  title!: string | null;
}

export class PublishingSocialTargetSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: SocialAccountPlatform })
  platform!: SocialAccountPlatform;

  @ApiProperty()
  displayName!: string;

  @ApiPropertyOptional({ nullable: true })
  handle!: string | null;

  @ApiProperty({ enum: ConnectionStatus })
  status!: ConnectionStatus;
}

export class PublishingWebsiteTargetSummaryDto {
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

export class PublishingJobResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ format: 'uuid' })
  contentId!: string;

  @ApiProperty({ format: 'uuid' })
  sourceVersionId!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  contentVariantId!: string | null;

  @ApiProperty({ enum: PublishingTargetType })
  targetType!: PublishingTargetType;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  socialAccountId!: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  websiteIntegrationId!: string | null;

  @ApiProperty({ enum: Platform })
  platform!: Platform;

  @ApiProperty({ enum: PublishingStatus })
  status!: PublishingStatus;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  scheduledAt!: Date | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  queuedAt!: Date | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  publishedAt!: Date | null;

  @ApiProperty()
  attemptCount!: number;

  @ApiProperty()
  maxAttempts!: number;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  nextRetryAt!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  idempotencyKey!: string | null;

  @ApiPropertyOptional({ nullable: true })
  externalPostId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  externalPostUrl!: string | null;

  @ApiPropertyOptional({ nullable: true })
  errorMessage!: string | null;

  @ApiProperty({ type: 'object', additionalProperties: true })
  payloadSnapshot!: unknown;

  @ApiProperty()
  latestReach!: number;

  @ApiProperty()
  latestLikes!: number;

  @ApiProperty()
  latestComments!: number;

  @ApiProperty()
  latestShares!: number;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  metricsSyncedAt!: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;

  @ApiProperty({ type: PublishingContentSummaryDto })
  content!: PublishingContentSummaryDto;

  @ApiProperty({ type: PublishingVersionSummaryDto })
  sourceVersion!: PublishingVersionSummaryDto;

  @ApiPropertyOptional({ type: PublishingVariantSummaryDto, nullable: true })
  contentVariant!: PublishingVariantSummaryDto | null;

  @ApiPropertyOptional({
    type: PublishingSocialTargetSummaryDto,
    nullable: true,
  })
  socialAccount!: PublishingSocialTargetSummaryDto | null;

  @ApiPropertyOptional({
    type: PublishingWebsiteTargetSummaryDto,
    nullable: true,
  })
  websiteIntegration!: PublishingWebsiteTargetSummaryDto | null;
}

export class PaginatedPublishingJobsResponseDto {
  @ApiProperty({ type: [PublishingJobResponseDto] })
  items!: PublishingJobResponseDto[];

  @ApiProperty({
    example: { total: 1, page: 1, limit: 20, totalPages: 1 },
  })
  meta!: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export class CalendarPublishingResponseDto {
  @ApiProperty({ type: String, format: 'date-time' })
  from!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  to!: Date;

  @ApiProperty({ type: [PublishingJobResponseDto] })
  items!: PublishingJobResponseDto[];
}
