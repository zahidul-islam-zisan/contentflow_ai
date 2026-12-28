import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import {
  AnalyticsRangeDto,
  JobSnapshotsListResponseDto,
  ListJobSnapshotsDto,
  MessagingAnalyticsOverviewDto,
  MessagingAnalyticsRangeDto,
  MetricSnapshotResponseDto,
  PublishingAnalyticsOverviewDto,
  RecordMetricSnapshotDto,
} from './dto/analytics.dto.js';
import { AnalyticsService } from './analytics.service.js';

@ApiTags('Analytics')
@ApiBearerAuth('bearer')
@ApiUnauthorizedResponse({
  description: 'Missing or invalid access token',
  type: ErrorResponseDto,
})
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Post('publishing/jobs/:jobId/snapshots')
  @ApiOperation({
    summary:
      'Record a publication metric snapshot and sync latest job counters',
  })
  @ApiCreatedResponse({ type: MetricSnapshotResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  recordSnapshot(
    @CurrentUser('id') userId: string,
    @Param('jobId', ParseUUIDPipe) jobId: string,
    @Body() dto: RecordMetricSnapshotDto,
  ): Promise<MetricSnapshotResponseDto> {
    return this.analyticsService.recordSnapshot(userId, jobId, dto);
  }

  @Get('publishing/jobs/:jobId/snapshots')
  @ApiOperation({
    summary: 'List metric snapshots recorded for a publishing job',
  })
  @ApiOkResponse({ type: JobSnapshotsListResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  listJobSnapshots(
    @CurrentUser('id') userId: string,
    @Param('jobId', ParseUUIDPipe) jobId: string,
    @Query() query: ListJobSnapshotsDto,
  ): Promise<JobSnapshotsListResponseDto> {
    return this.analyticsService.listJobSnapshots(userId, jobId, query);
  }

  @Get('publishing/overview')
  @ApiOperation({
    summary:
      'Compute publishing and content overview analytics from PostgreSQL records',
  })
  @ApiOkResponse({ type: PublishingAnalyticsOverviewDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  getPublishingOverview(
    @CurrentUser('id') userId: string,
    @Query() query: AnalyticsRangeDto,
  ): Promise<PublishingAnalyticsOverviewDto> {
    return this.analyticsService.getPublishingOverview(userId, query);
  }

  @Get('messaging/overview')
  @ApiOperation({
    summary:
      'Compute WhatsApp & Messenger automation analytics strictly from PostgreSQL records',
  })
  @ApiOkResponse({ type: MessagingAnalyticsOverviewDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  getMessagingOverview(
    @CurrentUser('id') userId: string,
    @Query() query: MessagingAnalyticsRangeDto,
  ): Promise<MessagingAnalyticsOverviewDto> {
    return this.analyticsService.getMessagingOverview(userId, query);
  }
}
