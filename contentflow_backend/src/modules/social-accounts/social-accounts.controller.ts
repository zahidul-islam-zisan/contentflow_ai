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
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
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
  ConnectSocialAccountDto,
  ListSocialAccountsDto,
} from './dto/create-social-account.dto.js';
import {
  CompleteMetaOAuthSelectionDto,
  MetaOAuthSessionResponseDto,
} from './dto/meta-oauth-selection.dto.js';
import { SocialAccountResponseDto } from './dto/social-account-response.dto.js';
import {
  ReconnectSocialAccountDto,
  UpdateSocialAccountDto,
} from './dto/update-social-account.dto.js';
import { SocialAccountsService } from './social-accounts.service.js';

@ApiTags('Social Accounts')
@ApiBearerAuth('bearer')
@ApiUnauthorizedResponse({
  description: 'Missing or invalid access token',
  type: ErrorResponseDto,
})
@Controller('social-accounts')
export class SocialAccountsController {
  constructor(private readonly socialAccountsService: SocialAccountsService) {}

  @Post()
  @ApiOperation({
    summary: 'Connect a social account with AES-256-GCM sealed OAuth tokens',
  })
  @ApiCreatedResponse({ type: SocialAccountResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  connect(
    @CurrentUser('id') userId: string,
    @Body() dto: ConnectSocialAccountDto,
  ): Promise<SocialAccountResponseDto> {
    return this.socialAccountsService.connect(userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List social accounts for the authenticated user' })
  @ApiOkResponse({ type: [SocialAccountResponseDto] })
  list(
    @CurrentUser('id') userId: string,
    @Query() query: ListSocialAccountsDto,
  ): Promise<SocialAccountResponseDto[]> {
    return this.socialAccountsService.list(userId, query);
  }

  @Get('oauth/:provider/url')
  @ApiOperation({
    summary: 'Generate an OAuth authorization URL for Meta or LinkedIn',
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        authorizeUrl: { type: 'string' },
        provider: { type: 'string' },
        redirectUri: { type: 'string' },
      },
    },
  })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  getOAuthUrl(
    @CurrentUser('id') userId: string,
    @Param('provider') provider: string,
    @Query('target') target?: string,
  ): { authorizeUrl: string; provider: string; redirectUri: string } {
    return this.socialAccountsService.getOAuthAuthorizeUrl(
      userId,
      provider,
      target,
    );
  }

  @Get('oauth/meta/session/:sessionId')
  @ApiOperation({
    summary:
      'Retrieve discovered Facebook Pages and linked Instagram Business Accounts for a pending Meta OAuth session',
  })
  @ApiOkResponse({ type: MetaOAuthSessionResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  getMetaOAuthSession(
    @CurrentUser('id') userId: string,
    @Param('sessionId') sessionId: string,
  ): MetaOAuthSessionResponseDto {
    return this.socialAccountsService.getMetaOAuthSession(userId, sessionId);
  }

  @Post('oauth/meta/select')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Complete Meta OAuth by connecting the selected Facebook Page and/or linked Instagram Business Account',
  })
  @ApiOkResponse({ type: [SocialAccountResponseDto] })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  completeMetaOAuthSelection(
    @CurrentUser('id') userId: string,
    @Body() dto: CompleteMetaOAuthSelectionDto,
  ): Promise<SocialAccountResponseDto[]> {
    return this.socialAccountsService.completeMetaOAuthSelection(userId, dto);
  }

  @Public()
  @Get('oauth/:provider/callback')
  @ApiOperation({
    summary: 'OAuth callback endpoint for Meta and LinkedIn account connection',
  })
  async oauthCallback(
    @Param('provider') provider: string,
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') oauthError: string | undefined,
    @Query('error_description') oauthErrorDescription: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const redirectTarget = await this.socialAccountsService.handleOAuthCallback(
      provider,
      code,
      state,
      oauthError,
      oauthErrorDescription,
    );
    res.redirect(redirectTarget);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get details for a connected social account' })
  @ApiOkResponse({ type: SocialAccountResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  findOne(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SocialAccountResponseDto> {
    return this.socialAccountsService.findOne(userId, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update metadata or rotate OAuth tokens' })
  @ApiOkResponse({ type: SocialAccountResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSocialAccountDto,
  ): Promise<SocialAccountResponseDto> {
    return this.socialAccountsService.update(userId, id, dto);
  }

  @Post(':id/disconnect')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Disconnect account and clear stored OAuth tokens' })
  @ApiOkResponse({ type: SocialAccountResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  disconnect(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SocialAccountResponseDto> {
    return this.socialAccountsService.disconnect(userId, id);
  }

  @Post(':id/reconnect')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reconnect social account and update OAuth tokens' })
  @ApiOkResponse({ type: SocialAccountResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  reconnect(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReconnectSocialAccountDto,
  ): Promise<SocialAccountResponseDto> {
    return this.socialAccountsService.reconnect(userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete an unreferenced social account',
  })
  @ApiNoContentResponse({ description: 'Social account deleted' })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  remove(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.socialAccountsService.remove(userId, id);
  }
}
