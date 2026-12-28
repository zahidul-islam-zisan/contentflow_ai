import {
  Body,
  Controller,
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
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import {
  ApproveDraftReplyDto,
  ConversationDetailResponseDto,
  IngestIncomingMessageDto,
  IngestMessageResultDto,
  ListConversationsDto,
  MessageResponseDto,
  PaginatedConversationsResponseDto,
  SendHumanReplyDto,
  UpdateConversationDto,
} from './dto/inbox.dto.js';
import { MessagingInboxService } from './messaging-inbox.service.js';

@ApiTags('Social Inbox')
@ApiBearerAuth('bearer')
@ApiUnauthorizedResponse({
  description: 'Missing or invalid access token',
  type: ErrorResponseDto,
})
@Controller('messaging')
export class MessagingInboxController {
  constructor(private readonly inboxService: MessagingInboxService) {}

  @Post('channels/:channelId/ingest')
  @ApiOperation({
    summary:
      'Ingest an incoming customer message and execute KB-backed AI automation or manual drafting',
  })
  @ApiCreatedResponse({ type: IngestMessageResultDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  ingestIncomingMessage(
    @CurrentUser('id') userId: string,
    @Param('channelId', ParseUUIDPipe) channelId: string,
    @Body() dto: IngestIncomingMessageDto,
  ): Promise<IngestMessageResultDto> {
    return this.inboxService.ingestIncomingMessage(userId, channelId, dto);
  }

  @Get('conversations')
  @ApiOperation({
    summary:
      'List unified inbox conversations with channel, status, unread, paused, and search filters',
  })
  @ApiOkResponse({ type: PaginatedConversationsResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  listConversations(
    @CurrentUser('id') userId: string,
    @Query() query: ListConversationsDto,
  ): Promise<PaginatedConversationsResponseDto> {
    return this.inboxService.listConversations(userId, query);
  }

  @Get('conversations/:id')
  @ApiOperation({
    summary: 'Get conversation details with full message history',
  })
  @ApiOkResponse({ type: ConversationDetailResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  findConversation(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ConversationDetailResponseDto> {
    return this.inboxService.findConversation(userId, id);
  }

  @Patch('conversations/:id')
  @ApiOperation({
    summary: 'Update conversation status, tags, internal notes, or read state',
  })
  @ApiOkResponse({ type: ConversationDetailResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  updateConversation(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateConversationDto,
  ): Promise<ConversationDetailResponseDto> {
    return this.inboxService.updateConversation(userId, id, dto);
  }

  @Post('conversations/:id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark a conversation as read' })
  @ApiOkResponse({ type: ConversationDetailResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  markRead(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ConversationDetailResponseDto> {
    return this.inboxService.markRead(userId, id);
  }

  @Post('conversations/:id/takeover')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Take over conversation and pause AI automation' })
  @ApiOkResponse({ type: ConversationDetailResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  takeover(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ConversationDetailResponseDto> {
    return this.inboxService.takeoverConversation(userId, id);
  }

  @Post('conversations/:id/resume')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resume AI automation for a conversation' })
  @ApiOkResponse({ type: ConversationDetailResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  resume(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ConversationDetailResponseDto> {
    return this.inboxService.resumeAutomation(userId, id);
  }

  @Post('conversations/:id/messages/:messageId/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Approve and optionally edit a pending AI reply draft to send',
  })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  approveDraft(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Body() dto: ApproveDraftReplyDto,
  ): Promise<MessageResponseDto> {
    return this.inboxService.approveDraftReply(userId, id, messageId, dto);
  }

  @Post('conversations/:id/messages/:messageId/regenerate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Regenerate a pending AI draft reply from the Knowledge Base',
  })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  regenerateDraft(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
  ): Promise<MessageResponseDto> {
    return this.inboxService.regenerateDraftReply(userId, id, messageId);
  }

  @Post('conversations/:id/replies')
  @ApiOperation({
    summary: 'Send a manual human reply in the conversation',
  })
  @ApiCreatedResponse({ type: MessageResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  sendHumanReply(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendHumanReplyDto,
  ): Promise<MessageResponseDto> {
    return this.inboxService.sendHumanReply(userId, id, dto);
  }
}
