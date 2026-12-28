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
  CreateWebsiteIntegrationDto,
  ListWebsiteIntegrationsDto,
} from './dto/create-website-integration.dto.js';
import {
  ReconnectWebsiteIntegrationDto,
  UpdateWebsiteIntegrationDto,
} from './dto/update-website-integration.dto.js';
import {
  WebsiteIntegrationResponseDto,
  WebsiteTestConnectionResponseDto,
} from './dto/website-integration-response.dto.js';
import { WebsiteIntegrationsService } from './website-integrations.service.js';

@ApiTags('Website Integrations')
@ApiBearerAuth('bearer')
@ApiUnauthorizedResponse({
  description: 'Missing or invalid access token',
  type: ErrorResponseDto,
})
@Controller('website-integrations')
export class WebsiteIntegrationsController {
  constructor(
    private readonly websiteIntegrationsService: WebsiteIntegrationsService,
  ) {}

  @Post()
  @ApiOperation({
    summary:
      'Connect a WordPress or Custom REST API website with sealed credentials',
  })
  @ApiCreatedResponse({ type: WebsiteIntegrationResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  create(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateWebsiteIntegrationDto,
  ): Promise<WebsiteIntegrationResponseDto> {
    return this.websiteIntegrationsService.create(userId, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List website integrations for the authenticated user',
  })
  @ApiOkResponse({ type: [WebsiteIntegrationResponseDto] })
  list(
    @CurrentUser('id') userId: string,
    @Query() query: ListWebsiteIntegrationsDto,
  ): Promise<WebsiteIntegrationResponseDto[]> {
    return this.websiteIntegrationsService.list(userId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single website integration' })
  @ApiOkResponse({ type: WebsiteIntegrationResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  findOne(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<WebsiteIntegrationResponseDto> {
    return this.websiteIntegrationsService.findOne(userId, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update website integration settings/credentials' })
  @ApiOkResponse({ type: WebsiteIntegrationResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWebsiteIntegrationDto,
  ): Promise<WebsiteIntegrationResponseDto> {
    return this.websiteIntegrationsService.update(userId, id, dto);
  }

  @Post(':id/test-connection')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Verify sealed credentials and connection readiness',
  })
  @ApiOkResponse({ type: WebsiteTestConnectionResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  testConnection(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<WebsiteTestConnectionResponseDto> {
    return this.websiteIntegrationsService.testConnection(userId, id);
  }

  @Post(':id/disconnect')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Disconnect website integration' })
  @ApiOkResponse({ type: WebsiteIntegrationResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  disconnect(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<WebsiteIntegrationResponseDto> {
    return this.websiteIntegrationsService.disconnect(userId, id);
  }

  @Post(':id/reconnect')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reconnect website integration' })
  @ApiOkResponse({ type: WebsiteIntegrationResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  reconnect(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReconnectWebsiteIntegrationDto,
  ): Promise<WebsiteIntegrationResponseDto> {
    return this.websiteIntegrationsService.reconnect(userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an unreferenced website integration' })
  @ApiNoContentResponse({ description: 'Website integration deleted' })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  remove(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.websiteIntegrationsService.remove(userId, id);
  }
}
