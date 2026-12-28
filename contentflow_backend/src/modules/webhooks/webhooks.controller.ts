import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import {
  CreateWebhookEventDto,
  ListWebhookEventsDto,
  PaginatedWebhookEventsResponseDto,
  PublicMetaWebhookDto,
  PublicWebhookAckDto,
  UpdateWebhookEventStatusDto,
  WebhookEventResponseDto,
} from './dto/webhook-events.dto.js';
import { WebhooksService } from './webhooks.service.js';

@ApiTags('Webhooks')
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  @Post('events')
  @ApiBearerAuth('bearer')
  @ApiUnauthorizedResponse({
    description: 'Missing or invalid access token',
    type: ErrorResponseDto,
  })
  @ApiOperation({
    summary: 'Record an authenticated webhook audit event log entry',
  })
  @ApiCreatedResponse({ type: WebhookEventResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  createEvent(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateWebhookEventDto,
  ): Promise<WebhookEventResponseDto> {
    return this.webhooksService.createEvent(userId, dto);
  }

  @Get('events')
  @ApiBearerAuth('bearer')
  @ApiUnauthorizedResponse({
    description: 'Missing or invalid access token',
    type: ErrorResponseDto,
  })
  @ApiOperation({
    summary: 'List webhook event logs owned by the administrator',
  })
  @ApiOkResponse({ type: PaginatedWebhookEventsResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  listEvents(
    @CurrentUser('id') userId: string,
    @Query() query: ListWebhookEventsDto,
  ): Promise<PaginatedWebhookEventsResponseDto> {
    return this.webhooksService.listEvents(userId, query);
  }

  @Get('events/:id')
  @ApiBearerAuth('bearer')
  @ApiUnauthorizedResponse({
    description: 'Missing or invalid access token',
    type: ErrorResponseDto,
  })
  @ApiOperation({ summary: 'Retrieve a specific webhook event log entry' })
  @ApiOkResponse({ type: WebhookEventResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  findOne(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<WebhookEventResponseDto> {
    return this.webhooksService.findOne(userId, id);
  }

  @Patch('events/:id/status')
  @ApiBearerAuth('bearer')
  @ApiUnauthorizedResponse({
    description: 'Missing or invalid access token',
    type: ErrorResponseDto,
  })
  @ApiOperation({ summary: 'Update processing status of a webhook event log' })
  @ApiOkResponse({ type: WebhookEventResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  updateStatus(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWebhookEventStatusDto,
  ): Promise<WebhookEventResponseDto> {
    return this.webhooksService.updateStatus(userId, id, dto);
  }

  @Public()
  @Get('meta/:platform')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @ApiParam({ name: 'platform', enum: ['whatsapp', 'messenger'] })
  @ApiQuery({ name: 'hub.mode', required: true })
  @ApiQuery({ name: 'hub.verify_token', required: true })
  @ApiQuery({ name: 'hub.challenge', required: true })
  @ApiOperation({
    summary: 'Meta Cloud / Messenger webhook verification handshake',
  })
  @ApiOkResponse({ schema: { type: 'string' } })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  verifyMetaChallenge(
    @Param('platform') platform: string,
    @Query('hub.mode') mode?: string,
    @Query('hub.verify_token') verifyToken?: string,
    @Query('hub.challenge') challenge?: string,
  ): Promise<string> {
    return this.webhooksService.verifyMetaChallenge(
      platform,
      mode,
      verifyToken,
      challenge,
    );
  }

  @Public()
  @Post('meta/:platform')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'platform', enum: ['whatsapp', 'messenger'] })
  @ApiOperation({
    summary:
      'Meta Cloud / Messenger webhook ingestion (verifies X-Hub-Signature-256 when META_APP_SECRET is set and triggers RAG auto-reply)',
  })
  @ApiOkResponse({ type: PublicWebhookAckDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  ingestMetaWebhook(
    @Param('platform') platform: string,
    @Body() body: Record<string, unknown>,
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-hub-signature-256') signatureHeader?: string,
  ): Promise<PublicWebhookAckDto> {
    return this.webhooksService.ingestMetaWebhook(
      platform,
      body,
      req.rawBody,
      signatureHeader,
    );
  }
}
