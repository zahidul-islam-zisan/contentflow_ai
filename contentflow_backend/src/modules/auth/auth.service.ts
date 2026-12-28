import { randomUUID } from 'node:crypto';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { CookieOptions } from 'express';
import { parseDurationMs } from '../../common/utils/duration.util.js';
import { hashSecret, verifySecret } from '../../common/utils/password.util.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { UserPublic } from '../users/dto/user-response.dto.js';
import { UsersService } from '../users/users.service.js';
import type { LoginDto } from './dto/login.dto.js';
import type { AccessTokenPayload } from './strategies/jwt.strategy.js';

export const REFRESH_COOKIE_NAME = 'cf_refresh_token';

export interface RefreshTokenPayload {
  sub: string;
  jti: string;
  fid: string;
  rem: boolean;
  type: 'refresh';
}

export interface SessionTokensResult {
  user: UserPublic;
  accessToken: string;
  refreshToken: string;
  cookieOptions: CookieOptions;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async login(dto: LoginDto): Promise<SessionTokensResult> {
    const user = await this.usersService.findByEmailForAuth(dto.email);
    const valid = await verifySecret(user?.passwordHash, dto.password);

    // Identical error for missing user, wrong password, or inactive account
    if (!user || !valid || !user.isActive) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const rememberMe = dto.rememberMe ?? true;
    const sessionId = randomUUID();
    const familyId = randomUUID();

    const { accessToken, refreshToken, refreshExpiresAt, refreshMaxAgeMs } =
      await this.signTokenPair(user, sessionId, familyId, rememberMe);

    const tokenHash = await hashSecret(refreshToken);

    await this.prisma.refreshSession.create({
      data: {
        id: sessionId,
        userId: user.id,
        tokenHash,
        familyId,
        expiresAt: refreshExpiresAt,
      },
    });

    return {
      user: this.usersService.toPublic(user),
      accessToken,
      refreshToken,
      cookieOptions: this.buildCookieOptions(
        rememberMe ? refreshMaxAgeMs : undefined,
      ),
    };
  }

  async refresh(refreshToken?: string): Promise<SessionTokensResult> {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is missing.');
    }

    const payload = await this.verifyRefreshJwt(refreshToken);

    return this.prisma.$transaction(async (tx) => {
      const session = await tx.refreshSession.findUnique({
        where: { id: payload.jti },
        include: { user: true },
      });

      if (!session || session.userId !== payload.sub) {
        throw new UnauthorizedException('Invalid refresh session.');
      }

      if (session.revokedAt) {
        // Reuse of a rotated/revoked token: invalidate the entire token family
        await tx.refreshSession.updateMany({
          where: { familyId: session.familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        this.logger.warn(
          `Refresh token reuse detected for user=${session.userId} family=${session.familyId}`,
        );
        throw new UnauthorizedException('Session revoked due to token reuse.');
      }

      if (session.expiresAt <= new Date() || !session.user.isActive) {
        await tx.refreshSession.update({
          where: { id: session.id },
          data: { revokedAt: new Date() },
        });
        throw new UnauthorizedException('Refresh session expired or inactive.');
      }

      const tokenMatches = await verifySecret(session.tokenHash, refreshToken);
      if (!tokenMatches) {
        await tx.refreshSession.updateMany({
          where: { familyId: session.familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        throw new UnauthorizedException('Invalid refresh token.');
      }

      const nextSessionId = randomUUID();
      const {
        accessToken,
        refreshToken: nextRefreshToken,
        refreshExpiresAt,
        refreshMaxAgeMs,
      } = await this.signTokenPair(
        session.user,
        nextSessionId,
        session.familyId,
        payload.rem,
      );

      const nextHash = await hashSecret(nextRefreshToken);
      const now = new Date();

      const updated = await tx.refreshSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: now, replacedBy: nextSessionId },
      });

      if (updated.count !== 1) {
        throw new UnauthorizedException('Refresh session was already used.');
      }

      await tx.refreshSession.create({
        data: {
          id: nextSessionId,
          userId: session.userId,
          tokenHash: nextHash,
          familyId: session.familyId,
          expiresAt: refreshExpiresAt,
        },
      });

      return {
        user: this.usersService.toPublic(session.user),
        accessToken,
        refreshToken: nextRefreshToken,
        cookieOptions: this.buildCookieOptions(
          payload.rem ? refreshMaxAgeMs : undefined,
        ),
      };
    });
  }

  async logout(refreshToken?: string): Promise<CookieOptions> {
    if (refreshToken) {
      try {
        const refreshSecret =
          this.configService.getOrThrow<string>('jwt.refreshSecret');
        const payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(
          refreshToken,
          { secret: refreshSecret, ignoreExpiration: true },
        );
        if (payload?.type === 'refresh' && payload.jti) {
          await this.prisma.refreshSession.updateMany({
            where: { id: payload.jti, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
      } catch {
        // Invalid/tampered token still clears cookie cleanly without leaking details
      }
    }

    return this.buildCookieOptions(undefined);
  }

  getClearCookieOptions(): CookieOptions {
    return this.buildCookieOptions(undefined);
  }

  private async verifyRefreshJwt(token: string): Promise<RefreshTokenPayload> {
    const refreshSecret =
      this.configService.getOrThrow<string>('jwt.refreshSecret');
    try {
      const payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(
        token,
        { secret: refreshSecret },
      );
      if (
        !payload ||
        payload.type !== 'refresh' ||
        !payload.sub ||
        !payload.jti ||
        !payload.fid
      ) {
        throw new UnauthorizedException('Invalid refresh token.');
      }
      return payload;
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }
  }

  private async signTokenPair(
    user: { id: string; role: AccessTokenPayload['role'] },
    sessionId: string,
    familyId: string,
    rememberMe: boolean,
  ) {
    const accessSecret =
      this.configService.getOrThrow<string>('jwt.accessSecret');
    const accessExpiresIn = this.configService.getOrThrow<string>(
      'jwt.accessExpiresIn',
    );
    const refreshSecret =
      this.configService.getOrThrow<string>('jwt.refreshSecret');
    const refreshExpiresIn = this.configService.getOrThrow<string>(
      'jwt.refreshExpiresIn',
    );

    const accessMs = parseDurationMs(accessExpiresIn);
    const refreshMaxAgeMs = parseDurationMs(refreshExpiresIn);
    const refreshExpiresAt = new Date(Date.now() + refreshMaxAgeMs);

    const accessPayload: AccessTokenPayload = {
      sub: user.id,
      role: user.role,
      type: 'access',
    };
    const refreshPayload: RefreshTokenPayload = {
      sub: user.id,
      jti: sessionId,
      fid: familyId,
      rem: rememberMe,
      type: 'refresh',
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(accessPayload, {
        secret: accessSecret,
        expiresIn: Math.floor(accessMs / 1000),
      }),
      this.jwtService.signAsync(refreshPayload, {
        secret: refreshSecret,
        expiresIn: Math.floor(refreshMaxAgeMs / 1000),
      }),
    ]);

    return { accessToken, refreshToken, refreshExpiresAt, refreshMaxAgeMs };
  }

  private buildCookieOptions(maxAgeMs?: number): CookieOptions {
    const isProduction =
      this.configService.get<string>('nodeEnv') === 'production';

    return {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      path: '/',
      ...(maxAgeMs !== undefined ? { maxAge: maxAgeMs } : {}),
    };
  }
}
