import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import {
  CalendarQueryDto,
  CreateBatchPublishingJobsDto,
  CreatePublishingJobDto,
  ListPublishingJobsDto,
  UpdatePublishingJobDto,
} from './dto/create-publishing-job.dto.js';
import {
  CalendarPublishingResponseDto,
  PaginatedPublishingJobsResponseDto,
  PublishingJobResponseDto,
} from './dto/publishing-response.dto.js';
import { PublishingService } from './publishing.service.js';

@ApiTags('Publishing')
@ApiBearerAuth('bearer')
@ApiUnauthorizedResponse({
  description: 'Missing or invalid access token',
  type: ErrorResponseDto,
})
@Controller('publishing')
export class PublishingController {
  constructor(private readonly publishingService: PublishingService) {}

  @Post('jobs')
  @ApiOperation({
    summary:
      'Create a multi-platform or website publishing job with immutable payload snapshot',
  })
  @ApiCreatedResponse({ type: PublishingJobResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  createJob(
    @CurrentUser('id') userId: string,
    @Body() dto: CreatePublishingJobDto,
  ): Promise<PublishingJobResponseDto> {
    return this.publishingService.createJob(userId, dto);
  }

  @Post('jobs/batch')
  @ApiOperation({
    summary:
      'Create independent publishing jobs for multiple selected destinations atomically',
  })
  @ApiCreatedResponse({ type: [PublishingJobResponseDto] })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  createBatch(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateBatchPublishingJobsDto,
  ): Promise<PublishingJobResponseDto[]> {
    return this.publishingService.createBatch(userId, dto);
  }

  @Get('jobs')
  @ApiOperation({
    summary:
      'List publishing queue, published posts, and website publishing history',
  })
  @ApiOkResponse({ type: PaginatedPublishingJobsResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  listJobs(
    @CurrentUser('id') userId: string,
    @Query() query: ListPublishingJobsDto,
  ): Promise<PaginatedPublishingJobsResponseDto> {
    return this.publishingService.listJobs(userId, query);
  }

  @Get('calendar')
  @ApiOperation({
    summary: 'List scheduled and published jobs inside a calendar date window',
  })
  @ApiOkResponse({ type: CalendarPublishingResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  getCalendar(
    @CurrentUser('id') userId: string,
    @Query() query: CalendarQueryDto,
  ): Promise<CalendarPublishingResponseDto> {
    return this.publishingService.getCalendar(userId, query);
  }

  @Get('jobs/:id')
  @ApiOperation({ summary: 'Retrieve a single publishing job by ID' })
  @ApiOkResponse({ type: PublishingJobResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  findOne(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PublishingJobResponseDto> {
    return this.publishingService.findOne(userId, id);
  }

  @Patch('jobs/:id')
  @ApiOperation({
    summary:
      'Reschedule or edit a draft/scheduled/failed publishing job before publication',
  })
  @ApiOkResponse({ type: PublishingJobResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  updateJob(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePublishingJobDto,
  ): Promise<PublishingJobResponseDto> {
    return this.publishingService.updateJob(userId, id, dto);
  }

  @Post('jobs/:id/publish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Dispatch a draft, scheduled, queued, or failed job now',
  })
  @ApiOkResponse({ type: PublishingJobResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  publishNow(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PublishingJobResponseDto> {
    return this.publishingService.publishNow(userId, id);
  }

  @Post('jobs/:id/retry')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Re-queue a failed publishing job for retry' })
  @ApiOkResponse({ type: PublishingJobResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  retryJob(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PublishingJobResponseDto> {
    return this.publishingService.retryJob(userId, id);
  }

  @Post('jobs/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a draft, scheduled, or queued job' })
  @ApiOkResponse({ type: PublishingJobResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  cancelJob(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PublishingJobResponseDto> {
    return this.publishingService.cancelJob(userId, id);
  }

  @Delete('jobs/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Delete an unpublished/cancelled job (published records are preserved)',
  })
  @ApiNoContentResponse({ description: 'Publishing job deleted' })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  removeJob(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.publishingService.removeJob(userId, id);
  }
}
