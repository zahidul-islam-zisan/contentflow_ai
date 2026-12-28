import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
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
import { AiRunsService } from './ai-runs.service.js';
import {
  AiGenerationRunResponseDto,
  AiTelemetrySummaryResponseDto,
  CreateAiGenerationRunDto,
  ListAiRunsDto,
  PaginatedAiRunsResponseDto,
  StudioPreviewAssistDto,
  StudioPreviewResponseDto,
} from './dto/ai-runs.dto.js';

@ApiTags('AI Telemetry & Studio')
@ApiBearerAuth('bearer')
@ApiUnauthorizedResponse({
  description: 'Missing or invalid access token',
  type: ErrorResponseDto,
})
@Controller('ai')
export class AiRunsController {
  constructor(private readonly aiRunsService: AiRunsService) {}

  @Post('runs')
  @ApiOperation({
    summary: 'Record an AI content generation run and token telemetry',
  })
  @ApiCreatedResponse({ type: AiGenerationRunResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  createRun(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateAiGenerationRunDto,
  ): Promise<AiGenerationRunResponseDto> {
    return this.aiRunsService.createRun(userId, dto);
  }

  @Post('studio/preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Generate a structured Content Studio draft preview (stubbed locally) and log an AI run',
  })
  @ApiOkResponse({ type: StudioPreviewResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  createStudioPreview(
    @CurrentUser('id') userId: string,
    @Body() dto: StudioPreviewAssistDto,
  ): Promise<StudioPreviewResponseDto> {
    return this.aiRunsService.createStudioPreview(userId, dto);
  }

  @Get('runs/summary')
  @ApiOperation({
    summary:
      'Aggregate AI generation success rate, token usage, and latency metrics',
  })
  @ApiOkResponse({ type: AiTelemetrySummaryResponseDto })
  getSummary(
    @CurrentUser('id') userId: string,
  ): Promise<AiTelemetrySummaryResponseDto> {
    return this.aiRunsService.getSummary(userId);
  }

  @Get('runs')
  @ApiOperation({
    summary: 'List AI generation runs with filters and pagination',
  })
  @ApiOkResponse({ type: PaginatedAiRunsResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  listRuns(
    @CurrentUser('id') userId: string,
    @Query() query: ListAiRunsDto,
  ): Promise<PaginatedAiRunsResponseDto> {
    return this.aiRunsService.listRuns(userId, query);
  }

  @Get('runs/:id')
  @ApiOperation({ summary: 'Retrieve a specific AI generation run' })
  @ApiOkResponse({ type: AiGenerationRunResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  findOne(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AiGenerationRunResponseDto> {
    return this.aiRunsService.findOne(userId, id);
  }
}
