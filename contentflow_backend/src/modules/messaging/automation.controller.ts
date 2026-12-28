import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import {
  AutomationLogResponseDto,
  AutomationOverviewResponseDto,
  ListAutomationLogsDto,
  PaginatedAutomationLogsResponseDto,
} from './dto/inbox.dto.js';
import { MessagingInboxService } from './messaging-inbox.service.js';

@ApiTags('Automation')
@ApiBearerAuth('bearer')
@ApiUnauthorizedResponse({
  description: 'Missing or invalid access token',
  type: ErrorResponseDto,
})
@Controller('automation')
export class AutomationController {
  constructor(private readonly inboxService: MessagingInboxService) {}

  @Get('overview')
  @ApiOperation({
    summary:
      'Retrieve AI message automation overview, connected channel stats, and recent logs',
  })
  @ApiOkResponse({ type: AutomationOverviewResponseDto })
  getOverview(
    @CurrentUser('id') userId: string,
  ): Promise<AutomationOverviewResponseDto> {
    return this.inboxService.getAutomationOverview(userId);
  }

  @Get('logs')
  @ApiOperation({
    summary: 'List AI automation history logs with filters and pagination',
  })
  @ApiOkResponse({ type: PaginatedAutomationLogsResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  listLogs(
    @CurrentUser('id') userId: string,
    @Query() query: ListAutomationLogsDto,
  ): Promise<PaginatedAutomationLogsResponseDto> {
    return this.inboxService.listAutomationLogs(userId, query);
  }

  @Get('logs/:id')
  @ApiOperation({ summary: 'Retrieve a specific automation history entry' })
  @ApiOkResponse({ type: AutomationLogResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  findLog(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AutomationLogResponseDto> {
    return this.inboxService.findAutomationLog(userId, id);
  }
}
