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
  ConnectMessagingChannelDto,
  ListMessagingChannelsDto,
  MessagingChannelResponseDto,
  ReconnectMessagingChannelDto,
  UpdateMessagingChannelDto,
} from './dto/channel.dto.js';
import { MessagingChannelsService } from './messaging-channels.service.js';

@ApiTags('Messaging Channels')
@ApiBearerAuth('bearer')
@ApiUnauthorizedResponse({
  description: 'Missing or invalid access token',
  type: ErrorResponseDto,
})
@Controller('messaging/channels')
export class MessagingChannelsController {
  constructor(private readonly channelsService: MessagingChannelsService) {}

  @Post()
  @ApiOperation({
    summary:
      'Connect a WhatsApp Business or Facebook Messenger channel with encrypted tokens',
  })
  @ApiCreatedResponse({ type: MessagingChannelResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  connect(
    @CurrentUser('id') userId: string,
    @Body() dto: ConnectMessagingChannelDto,
  ): Promise<MessagingChannelResponseDto> {
    return this.channelsService.connect(userId, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List connected and disconnected WhatsApp / Messenger channels',
  })
  @ApiOkResponse({ type: [MessagingChannelResponseDto] })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  list(
    @CurrentUser('id') userId: string,
    @Query() query: ListMessagingChannelsDto,
  ): Promise<MessagingChannelResponseDto[]> {
    return this.channelsService.list(userId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get details for a messaging channel' })
  @ApiOkResponse({ type: MessagingChannelResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  findOne(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MessagingChannelResponseDto> {
    return this.channelsService.findOne(userId, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Update automation mode, operating hours, handover rules, or encrypted tokens',
  })
  @ApiOkResponse({ type: MessagingChannelResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMessagingChannelDto,
  ): Promise<MessagingChannelResponseDto> {
    return this.channelsService.update(userId, id, dto);
  }

  @Post(':id/reconnect')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reconnect a messaging channel and rotate tokens' })
  @ApiOkResponse({ type: MessagingChannelResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  reconnect(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReconnectMessagingChannelDto,
  ): Promise<MessagingChannelResponseDto> {
    return this.channelsService.reconnect(userId, id, dto);
  }

  @Post(':id/disconnect')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Disconnect a messaging channel and pause active AI automation',
  })
  @ApiOkResponse({ type: MessagingChannelResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  disconnect(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MessagingChannelResponseDto> {
    return this.channelsService.disconnect(userId, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a disconnected messaging channel' })
  @ApiNoContentResponse({ description: 'Messaging channel deleted' })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  remove(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.channelsService.remove(userId, id);
  }
}
