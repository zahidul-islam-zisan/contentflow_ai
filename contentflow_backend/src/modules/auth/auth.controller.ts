import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import {
  UserResponseDto,
  type UserPublic,
} from '../users/dto/user-response.dto.js';
import { AuthService, REFRESH_COOKIE_NAME } from './auth.service.js';
import { AuthResponseDto, LogoutResponseDto } from './dto/auth-response.dto.js';
import { LoginDto } from './dto/login.dto.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate single workspace administrator' })
  @ApiOkResponse({
    description: 'Authenticated successfully; sets HttpOnly refresh cookie',
    type: AuthResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Validation failed for request body',
    type: ErrorResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Invalid credentials or inactive account',
    type: ErrorResponseDto,
  })
  @ApiTooManyRequestsResponse({
    description: 'Too many login attempts; try again later',
    type: ErrorResponseDto,
  })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.authService.login(dto);
    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, result.cookieOptions);
    return {
      user: result.user,
      accessToken: result.accessToken,
    };
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth(REFRESH_COOKIE_NAME)
  @ApiOperation({
    summary: 'Rotate refresh token cookie and issue new access JWT',
  })
  @ApiOkResponse({
    description: 'Session refreshed and refresh token rotated',
    type: AuthResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, expired, revoked, or reused refresh token',
    type: ErrorResponseDto,
  })
  @ApiTooManyRequestsResponse({
    description: 'Too many refresh requests',
    type: ErrorResponseDto,
  })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const cookies = req.cookies as
      Record<string, string | undefined> | undefined;
    const token = cookies?.[REFRESH_COOKIE_NAME];

    try {
      const result = await this.authService.refresh(token);
      res.cookie(
        REFRESH_COOKIE_NAME,
        result.refreshToken,
        result.cookieOptions,
      );
      return {
        user: result.user,
        accessToken: result.accessToken,
      };
    } catch (error) {
      res.clearCookie(
        REFRESH_COOKIE_NAME,
        this.authService.getClearCookieOptions(),
      );
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth(REFRESH_COOKIE_NAME)
  @ApiOperation({ summary: 'Revoke active refresh session and clear cookie' })
  @ApiOkResponse({
    description: 'Session revoked and refresh cookie cleared',
    type: LogoutResponseDto,
  })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LogoutResponseDto> {
    const cookies = req.cookies as
      Record<string, string | undefined> | undefined;
    const token = cookies?.[REFRESH_COOKIE_NAME];
    const clearOptions = await this.authService.logout(token);
    res.clearCookie(REFRESH_COOKIE_NAME, clearOptions);
    return { message: 'Logged out successfully.' };
  }

  @Get('me')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Return current authenticated administrator' })
  @ApiOkResponse({ description: 'Authenticated user', type: UserResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Missing or invalid access token',
    type: ErrorResponseDto,
  })
  me(@CurrentUser() user: UserPublic): UserResponseDto {
    return user;
  }
}
