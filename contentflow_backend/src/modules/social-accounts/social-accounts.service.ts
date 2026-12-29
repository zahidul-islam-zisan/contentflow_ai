import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, SocialAccount } from '../../generated/prisma/client.js';
import {
  ConnectionStatus,
  SocialAccountPlatform,
} from '../../generated/prisma/enums.js';
import type { AppConfig } from '../../config/configuration.js';
import { EncryptionService } from '../../common/crypto/encryption.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import type {
  ConnectSocialAccountDto,
  ListSocialAccountsDto,
} from './dto/create-social-account.dto.js';
import type {
  CompleteMetaOAuthSelectionDto,
  MetaOAuthSessionResponseDto,
} from './dto/meta-oauth-selection.dto.js';
import type { SocialAccountResponseDto } from './dto/social-account-response.dto.js';
import type {
  ReconnectSocialAccountDto,
  UpdateSocialAccountDto,
} from './dto/update-social-account.dto.js';

function isPrismaError(error: unknown, code: string): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}

export function toSocialAccountResponse(
  account: SocialAccount,
): SocialAccountResponseDto {
  return {
    id: account.id,
    userId: account.userId,
    platform: account.platform,
    externalAccountId: account.externalAccountId,
    displayName: account.displayName,
    handle: account.handle,
    avatarUrl: account.avatarUrl,
    followersCount: account.followersCount,
    status: account.status,
    hasAccessToken: Boolean(account.encryptedAccessToken),
    hasRefreshToken: Boolean(account.encryptedRefreshToken),
    tokenExpiresAt: account.tokenExpiresAt,
    scopes: account.scopes,
    connectedAt: account.connectedAt,
    lastSyncedAt: account.lastSyncedAt,
    lastError: account.lastError,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

export type OAuthProvider = 'meta' | 'linkedin';
export type OAuthTarget = 'facebook' | 'instagram' | 'linkedin';

const META_SESSION_TTL_MS = 10 * 60_000;
const META_OAUTH_SCOPES = [
  'pages_show_list',
  'pages_manage_posts',
  'pages_read_engagement',
  'instagram_basic',
  'instagram_content_publish',
];

interface OAuthStatePayload {
  userId: string;
  provider: OAuthProvider;
  target?: OAuthTarget;
  exp: number;
}

interface PendingMetaPage {
  id: string;
  name: string;
  pageAccessToken: string;
  avatarUrl: string | null;
  followersCount: number | null;
  instagramBusinessAccount: {
    id: string;
    username: string | null;
    name: string;
    profilePictureUrl: string | null;
    followersCount: number | null;
  } | null;
}

interface PendingMetaOAuthSession {
  id: string;
  userId: string;
  target: 'facebook' | 'instagram';
  expiresAtMs: number;
  pages: PendingMetaPage[];
}

export function resolvePublicOrigin(raw?: string | null): string {
  const candidate = (raw ?? '').trim();
  if (!candidate) return 'http://localhost:3000';
  try {
    return new URL(candidate).origin;
  } catch {
    return candidate.replace(/\/+$/, '');
  }
}

@Injectable()
export class SocialAccountsService {
  private readonly pendingMetaSessions = new Map<
    string,
    PendingMetaOAuthSession
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryptionService: EncryptionService,
    @Optional() private readonly configService?: ConfigService<AppConfig, true>,
  ) {}

  private pruneExpiredMetaSessions(): void {
    const now = Date.now();
    for (const [id, session] of this.pendingMetaSessions.entries()) {
      if (now > session.expiresAtMs) {
        this.pendingMetaSessions.delete(id);
      }
    }
  }

  private normalizeOAuthTarget(
    provider: OAuthProvider,
    rawTarget?: string,
  ): OAuthTarget {
    if (provider === 'linkedin') return 'linkedin';
    return rawTarget?.trim().toLowerCase() === 'instagram'
      ? 'instagram'
      : 'facebook';
  }

  private signOAuthState(payload: OAuthStatePayload): string {
    const secret =
      this.configService?.get('jwt', { infer: true })?.accessSecret ||
      'dev-state-fallback';
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString(
      'base64url',
    );
    const sig = createHmac('sha256', secret).update(body).digest('base64url');
    return `${body}.${sig}`;
  }

  private verifyOAuthState(
    rawState: string,
    expectedProvider: OAuthProvider,
  ): OAuthStatePayload {
    const [body, sig] = (rawState || '').split('.');
    if (!body || !sig) {
      throw new BadRequestException('Invalid OAuth state parameter.');
    }
    const secret =
      this.configService?.get('jwt', { infer: true })?.accessSecret ||
      'dev-state-fallback';
    const expectedSig = createHmac('sha256', secret)
      .update(body)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new BadRequestException('OAuth state signature verification failed.');
    }
    const parsed = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8'),
    ) as OAuthStatePayload;
    if (
      parsed.provider !== expectedProvider ||
      !parsed.userId ||
      Date.now() > parsed.exp
    ) {
      throw new BadRequestException('OAuth state has expired or mismatched.');
    }
    return parsed;
  }

  private normalizeOAuthProvider(raw: string): OAuthProvider {
    const normalized = raw.trim().toLowerCase();
    if (normalized === 'meta' || normalized === 'linkedin') {
      return normalized;
    }
    throw new BadRequestException(
      'Unsupported OAuth provider. Use "meta" or "linkedin".',
    );
  }

  getOAuthAuthorizeUrl(
    userId: string,
    rawProvider: string,
    rawTarget?: string,
  ): { authorizeUrl: string; provider: OAuthProvider; redirectUri: string } {
    const provider = this.normalizeOAuthProvider(rawProvider);
    const target = this.normalizeOAuthTarget(provider, rawTarget);
    const integrations = this.configService?.get('integrations', {
      infer: true,
    });
    const apiPrefix =
      this.configService?.get('apiPrefix', { infer: true }) || 'api/v1';
    const backendOrigin = resolvePublicOrigin(integrations?.backendPublicUrl);
    const redirectUri = `${backendOrigin}/${apiPrefix}/social-accounts/oauth/${provider}/callback`;
    const state = this.signOAuthState({
      userId,
      provider,
      target,
      exp: Date.now() + META_SESSION_TTL_MS,
    });

    if (provider === 'meta') {
      const appId = integrations?.metaAppId;
      const version = integrations?.metaGraphApiVersion || 'v21.0';
      if (!appId) {
        throw new BadRequestException(
          'META_APP_ID is not configured on the backend yet. Add META_APP_ID and META_APP_SECRET to .env, or paste an access token manually.',
        );
      }
      const params = new URLSearchParams({
        client_id: appId,
        redirect_uri: redirectUri,
        state,
        response_type: 'code',
        scope: META_OAUTH_SCOPES.join(','),
      });
      return {
        provider,
        redirectUri,
        authorizeUrl: `https://www.facebook.com/${version}/dialog/oauth?${params.toString()}`,
      };
    }

    const clientId = integrations?.linkedinClientId;
    if (!clientId) {
      throw new BadRequestException(
        'LINKEDIN_CLIENT_ID is not configured on the backend yet. Add LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET to .env, or paste an access token manually.',
      );
    }
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      state,
      scope: 'openid profile w_member_social',
    });
    return {
      provider,
      redirectUri,
      authorizeUrl: `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`,
    };
  }

  async handleOAuthCallback(
    rawProvider: string,
    code?: string,
    rawState?: string,
    oauthError?: string,
    oauthErrorDescription?: string,
  ): Promise<string> {
    const provider = this.normalizeOAuthProvider(rawProvider);
    const frontendUrl = (
      this.configService?.get('frontendUrl', { infer: true }) ||
      'http://localhost:5173'
    ).replace(/\/+$/, '');

    const failRedirect = (reason: string) =>
      `${frontendUrl}/accounts?oauth=error&provider=${encodeURIComponent(provider)}&reason=${encodeURIComponent(reason.slice(0, 220))}`;

    if (oauthError) {
      const combined = oauthErrorDescription
        ? `${oauthError}: ${oauthErrorDescription}`
        : oauthError;
      return failRedirect(combined);
    }
    if (!code || !rawState) return failRedirect('Missing code or state.');

    let state: OAuthStatePayload;
    try {
      state = this.verifyOAuthState(rawState, provider);
    } catch (err) {
      return failRedirect(
        err instanceof Error ? err.message : 'Invalid state.',
      );
    }

    const integrations = this.configService?.get('integrations', {
      infer: true,
    });
    const apiPrefix =
      this.configService?.get('apiPrefix', { infer: true }) || 'api/v1';
    const backendOrigin = resolvePublicOrigin(integrations?.backendPublicUrl);
    const redirectUri = `${backendOrigin}/${apiPrefix}/social-accounts/oauth/${provider}/callback`;

    try {
      if (provider === 'meta') {
        const appId = integrations?.metaAppId;
        const appSecret = integrations?.metaAppSecret;
        const version = integrations?.metaGraphApiVersion || 'v21.0';
        if (!appId || !appSecret) {
          return failRedirect('Meta OAuth credentials are not configured.');
        }

        const tokenParams = new URLSearchParams({
          client_id: appId,
          redirect_uri: redirectUri,
          client_secret: appSecret,
          code,
        });
        const tokenRes = await fetch(
          `https://graph.facebook.com/${version}/oauth/access_token?${tokenParams.toString()}`,
          { signal: AbortSignal.timeout(15_000) },
        );
        const tokenData = (await tokenRes.json().catch(() => null)) as {
          access_token?: string;
          expires_in?: number;
          error?: { message?: string };
        } | null;
        if (!tokenRes.ok || !tokenData?.access_token) {
          return failRedirect(
            tokenData?.error?.message || 'Failed to exchange Meta OAuth code.',
          );
        }

        const fields =
          'id,name,access_token,fan_count,picture.type(normal){url},instagram_business_account{id,username,name,profile_picture_url,followers_count}';
        const pagesRes = await fetch(
          `https://graph.facebook.com/${version}/me/accounts?fields=${encodeURIComponent(fields)}&limit=100`,
          {
            headers: { Authorization: `Bearer ${tokenData.access_token}` },
            signal: AbortSignal.timeout(15_000),
          },
        );
        const pagesData = (await pagesRes.json().catch(() => null)) as {
          data?: Array<{
            id?: string;
            name?: string;
            access_token?: string;
            fan_count?: number;
            picture?: { data?: { url?: string } };
            instagram_business_account?: {
              id?: string;
              username?: string;
              name?: string;
              profile_picture_url?: string;
              followers_count?: number;
            };
          }>;
          error?: { message?: string };
        } | null;

        if (!pagesRes.ok) {
          return failRedirect(
            pagesData?.error?.message || 'Failed to load Facebook Pages.',
          );
        }

        const validPages: PendingMetaPage[] = (pagesData?.data ?? [])
          .filter(
            (p): p is NonNullable<typeof p> & { id: string; name: string } =>
              Boolean(p?.id && p?.name),
          )
          .map((p) => {
            const ig = p.instagram_business_account;
            return {
              id: p.id,
              name: p.name,
              pageAccessToken: p.access_token || tokenData.access_token!,
              avatarUrl: p.picture?.data?.url ?? null,
              followersCount:
                typeof p.fan_count === 'number' ? p.fan_count : null,
              instagramBusinessAccount: ig?.id
                ? {
                    id: ig.id,
                    username: ig.username ?? null,
                    name: ig.name || ig.username || 'Instagram Account',
                    profilePictureUrl: ig.profile_picture_url ?? null,
                    followersCount:
                      typeof ig.followers_count === 'number'
                        ? ig.followers_count
                        : null,
                  }
                : null,
            };
          });

        if (validPages.length === 0) {
          return failRedirect('No Facebook Pages found on this Meta account.');
        }

        this.pruneExpiredMetaSessions();
        const sessionId = randomUUID();
        const target: 'facebook' | 'instagram' =
          state.target === 'instagram' ? 'instagram' : 'facebook';
        this.pendingMetaSessions.set(sessionId, {
          id: sessionId,
          userId: state.userId,
          target,
          expiresAtMs: Date.now() + META_SESSION_TTL_MS,
          pages: validPages,
        });

        return `${frontendUrl}/accounts?oauth=select&provider=meta&session=${encodeURIComponent(sessionId)}&target=${target}`;
      }

      // LinkedIn
      const clientId = integrations?.linkedinClientId;
      const clientSecret = integrations?.linkedinClientSecret;
      if (!clientId || !clientSecret) {
        return failRedirect('LinkedIn OAuth credentials are not configured.');
      }

      const tokenRes = await fetch(
        'https://www.linkedin.com/oauth/v2/accessToken',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
          }).toString(),
          signal: AbortSignal.timeout(15_000),
        },
      );
      const tokenData = (await tokenRes.json().catch(() => null)) as {
        access_token?: string;
        expires_in?: number;
        error_description?: string;
      } | null;
      if (!tokenRes.ok || !tokenData?.access_token) {
        return failRedirect(
          tokenData?.error_description ||
            'Failed to exchange LinkedIn OAuth code.',
        );
      }

      const profileRes = await fetch('https://api.linkedin.com/v2/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
        signal: AbortSignal.timeout(15_000),
      });
      const profile = (await profileRes.json().catch(() => null)) as {
        sub?: string;
        name?: string;
        email?: string;
      } | null;
      if (!profileRes.ok || !profile?.sub) {
        return failRedirect('Failed to fetch LinkedIn profile.');
      }

      const now = new Date();
      const expiresAt = tokenData.expires_in
        ? new Date(Date.now() + tokenData.expires_in * 1000)
        : null;
      await this.prisma.socialAccount.updateMany({
        where: {
          userId: state.userId,
          platform: SocialAccountPlatform.LINKEDIN,
          status: ConnectionStatus.CONNECTED,
          NOT: { externalAccountId: profile.sub },
        },
        data: {
          status: ConnectionStatus.DISCONNECTED,
          encryptedAccessToken: null,
          encryptedRefreshToken: null,
          lastError: null,
        },
      });
      await this.prisma.socialAccount.upsert({
        where: {
          userId_platform_externalAccountId: {
            userId: state.userId,
            platform: SocialAccountPlatform.LINKEDIN,
            externalAccountId: profile.sub,
          },
        },
        create: {
          userId: state.userId,
          platform: SocialAccountPlatform.LINKEDIN,
          externalAccountId: profile.sub,
          displayName: profile.name || profile.email || 'LinkedIn Account',
          handle: profile.email ?? null,
          status: ConnectionStatus.CONNECTED,
          encryptedAccessToken: this.encryptionService.encrypt(
            tokenData.access_token,
          ),
          tokenExpiresAt: expiresAt,
          connectedAt: now,
          lastSyncedAt: now,
        },
        update: {
          displayName: profile.name || profile.email || 'LinkedIn Account',
          status: ConnectionStatus.CONNECTED,
          encryptedAccessToken: this.encryptionService.encrypt(
            tokenData.access_token,
          ),
          tokenExpiresAt: expiresAt,
          connectedAt: now,
          lastSyncedAt: now,
          lastError: null,
        },
      });
      return `${frontendUrl}/accounts?oauth=success&provider=linkedin`;
    } catch (err) {
      return failRedirect(
        err instanceof Error ? err.message : 'OAuth connection failed.',
      );
    }
  }

  getMetaOAuthSession(
    userId: string,
    sessionId: string,
  ): MetaOAuthSessionResponseDto {
    this.pruneExpiredMetaSessions();
    const session = this.pendingMetaSessions.get(sessionId);
    if (!session || session.userId !== userId) {
      throw new NotFoundException(
        'Meta OAuth selection session expired or not found. Please start OAuth again.',
      );
    }

    return {
      sessionId: session.id,
      target: session.target,
      expiresAt: new Date(session.expiresAtMs).toISOString(),
      pages: session.pages.map((p) => ({
        id: p.id,
        name: p.name,
        avatarUrl: p.avatarUrl,
        followersCount: p.followersCount,
        instagramBusinessAccount: p.instagramBusinessAccount,
      })),
    };
  }

  async completeMetaOAuthSelection(
    userId: string,
    dto: CompleteMetaOAuthSelectionDto,
  ): Promise<SocialAccountResponseDto[]> {
    if (!dto.facebookPageId && !dto.instagramAccountId) {
      throw new BadRequestException(
        'Select at least one Facebook Page or Instagram Business Account.',
      );
    }

    this.pruneExpiredMetaSessions();
    const session = this.pendingMetaSessions.get(dto.sessionId);
    if (!session || session.userId !== userId) {
      throw new NotFoundException(
        'Meta OAuth selection session expired or not found. Please start OAuth again.',
      );
    }

    const connected: SocialAccountResponseDto[] = [];
    const now = new Date();

    if (dto.facebookPageId) {
      const page = session.pages.find((p) => p.id === dto.facebookPageId);
      if (!page) {
        throw new BadRequestException(
          'Selected Facebook Page was not found in this OAuth session.',
        );
      }

      await this.prisma.socialAccount.updateMany({
        where: {
          userId,
          platform: SocialAccountPlatform.FACEBOOK,
          status: ConnectionStatus.CONNECTED,
          NOT: { externalAccountId: page.id },
        },
        data: {
          status: ConnectionStatus.DISCONNECTED,
          encryptedAccessToken: null,
          encryptedRefreshToken: null,
          lastError: null,
        },
      });

      const savedFb = await this.prisma.socialAccount.upsert({
        where: {
          userId_platform_externalAccountId: {
            userId,
            platform: SocialAccountPlatform.FACEBOOK,
            externalAccountId: page.id,
          },
        },
        create: {
          userId,
          platform: SocialAccountPlatform.FACEBOOK,
          externalAccountId: page.id,
          displayName: page.name,
          avatarUrl: page.avatarUrl,
          followersCount: page.followersCount,
          scopes: META_OAUTH_SCOPES,
          status: ConnectionStatus.CONNECTED,
          encryptedAccessToken: this.encryptionService.encrypt(
            page.pageAccessToken,
          ),
          connectedAt: now,
          lastSyncedAt: now,
        },
        update: {
          displayName: page.name,
          avatarUrl: page.avatarUrl,
          followersCount: page.followersCount,
          scopes: META_OAUTH_SCOPES,
          status: ConnectionStatus.CONNECTED,
          encryptedAccessToken: this.encryptionService.encrypt(
            page.pageAccessToken,
          ),
          connectedAt: now,
          lastSyncedAt: now,
          lastError: null,
        },
      });
      connected.push(toSocialAccountResponse(savedFb));
    }

    if (dto.instagramAccountId) {
      const ownerPage = session.pages.find(
        (p) => p.instagramBusinessAccount?.id === dto.instagramAccountId,
      );
      const ig = ownerPage?.instagramBusinessAccount;
      if (!ownerPage || !ig) {
        throw new BadRequestException(
          'Selected Instagram Business Account was not found in this OAuth session.',
        );
      }

      await this.prisma.socialAccount.updateMany({
        where: {
          userId,
          platform: SocialAccountPlatform.INSTAGRAM,
          status: ConnectionStatus.CONNECTED,
          NOT: { externalAccountId: ig.id },
        },
        data: {
          status: ConnectionStatus.DISCONNECTED,
          encryptedAccessToken: null,
          encryptedRefreshToken: null,
          lastError: null,
        },
      });

      const savedIg = await this.prisma.socialAccount.upsert({
        where: {
          userId_platform_externalAccountId: {
            userId,
            platform: SocialAccountPlatform.INSTAGRAM,
            externalAccountId: ig.id,
          },
        },
        create: {
          userId,
          platform: SocialAccountPlatform.INSTAGRAM,
          externalAccountId: ig.id,
          displayName: ig.name,
          handle: ig.username ? `@${ig.username}` : null,
          avatarUrl: ig.profilePictureUrl,
          followersCount: ig.followersCount,
          scopes: META_OAUTH_SCOPES,
          status: ConnectionStatus.CONNECTED,
          encryptedAccessToken: this.encryptionService.encrypt(
            ownerPage.pageAccessToken,
          ),
          connectedAt: now,
          lastSyncedAt: now,
        },
        update: {
          displayName: ig.name,
          handle: ig.username ? `@${ig.username}` : null,
          avatarUrl: ig.profilePictureUrl,
          followersCount: ig.followersCount,
          scopes: META_OAUTH_SCOPES,
          status: ConnectionStatus.CONNECTED,
          encryptedAccessToken: this.encryptionService.encrypt(
            ownerPage.pageAccessToken,
          ),
          connectedAt: now,
          lastSyncedAt: now,
          lastError: null,
        },
      });
      connected.push(toSocialAccountResponse(savedIg));
    }

    this.pendingMetaSessions.delete(session.id);
    return connected;
  }

  private sealOptionalToken(
    token: string | null | undefined,
  ): string | null | undefined {
    if (token === undefined) return undefined;
    if (token === null) return null;
    return this.encryptionService.encrypt(token);
  }

  private async findOwnedOrThrow(
    userId: string,
    id: string,
  ): Promise<SocialAccount> {
    const account = await this.prisma.socialAccount.findFirst({
      where: { id, userId },
    });
    if (!account) {
      throw new NotFoundException('Social account not found.');
    }
    return account;
  }

  /** Connects a social account and encrypts OAuth tokens before persistence. */
  async connect(
    userId: string,
    dto: ConnectSocialAccountDto,
  ): Promise<SocialAccountResponseDto> {
    const now = new Date();
    try {
      const created = await this.prisma.socialAccount.create({
        data: {
          userId,
          platform: dto.platform,
          externalAccountId: dto.externalAccountId,
          displayName: dto.displayName,
          handle: dto.handle ?? null,
          avatarUrl: dto.avatarUrl ?? null,
          followersCount: dto.followersCount ?? null,
          status: ConnectionStatus.CONNECTED,
          encryptedAccessToken: this.sealOptionalToken(dto.accessToken) ?? null,
          encryptedRefreshToken:
            this.sealOptionalToken(dto.refreshToken) ?? null,
          tokenExpiresAt: dto.tokenExpiresAt
            ? new Date(dto.tokenExpiresAt)
            : null,
          scopes: dto.scopes ?? [],
          connectedAt: now,
          lastSyncedAt: now,
        },
      });
      return toSocialAccountResponse(created);
    } catch (error) {
      if (isPrismaError(error, 'P2002')) {
        throw new ConflictException(
          'A social account with this platform and external account ID is already connected.',
        );
      }
      throw error;
    }
  }

  /** Lists all social accounts belonging to the authenticated user. */
  async list(
    userId: string,
    query: ListSocialAccountsDto,
  ): Promise<SocialAccountResponseDto[]> {
    const accounts = await this.prisma.socialAccount.findMany({
      where: {
        userId,
        ...(query.platform ? { platform: query.platform } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return accounts.map(toSocialAccountResponse);
  }

  /** Returns a single owned social account with secrets strictly masked. */
  async findOne(userId: string, id: string): Promise<SocialAccountResponseDto> {
    const account = await this.findOwnedOrThrow(userId, id);
    return toSocialAccountResponse(account);
  }

  /** Updates metadata or rotates encrypted OAuth tokens without clearing omitted secrets. */
  async update(
    userId: string,
    id: string,
    dto: UpdateSocialAccountDto,
  ): Promise<SocialAccountResponseDto> {
    const existing = await this.findOwnedOrThrow(userId, id);
    const sealedAccess = this.sealOptionalToken(dto.accessToken);
    const sealedRefresh = this.sealOptionalToken(dto.refreshToken);

    const updated = await this.prisma.socialAccount.update({
      where: { id: existing.id },
      data: {
        ...(dto.displayName !== undefined
          ? { displayName: dto.displayName }
          : {}),
        ...(dto.handle !== undefined ? { handle: dto.handle } : {}),
        ...(dto.avatarUrl !== undefined ? { avatarUrl: dto.avatarUrl } : {}),
        ...(dto.followersCount !== undefined
          ? { followersCount: dto.followersCount }
          : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(sealedAccess !== undefined
          ? { encryptedAccessToken: sealedAccess }
          : {}),
        ...(sealedRefresh !== undefined
          ? { encryptedRefreshToken: sealedRefresh }
          : {}),
        ...(dto.tokenExpiresAt !== undefined
          ? {
              tokenExpiresAt: dto.tokenExpiresAt
                ? new Date(dto.tokenExpiresAt)
                : null,
            }
          : {}),
        ...(dto.scopes !== undefined ? { scopes: dto.scopes } : {}),
        ...(dto.lastError !== undefined ? { lastError: dto.lastError } : {}),
      },
    });
    return toSocialAccountResponse(updated);
  }

  /** Marks an account disconnected and clears stored OAuth credentials. */
  async disconnect(
    userId: string,
    id: string,
  ): Promise<SocialAccountResponseDto> {
    const existing = await this.findOwnedOrThrow(userId, id);
    const updated = await this.prisma.socialAccount.update({
      where: { id: existing.id },
      data: {
        status: ConnectionStatus.DISCONNECTED,
        encryptedAccessToken: null,
        encryptedRefreshToken: null,
        tokenExpiresAt: null,
        lastError: null,
      },
    });
    return toSocialAccountResponse(updated);
  }

  /** Restores CONNECTED status and seals any newly supplied OAuth tokens. */
  async reconnect(
    userId: string,
    id: string,
    dto: ReconnectSocialAccountDto,
  ): Promise<SocialAccountResponseDto> {
    const existing = await this.findOwnedOrThrow(userId, id);
    const now = new Date();
    const sealedAccess = this.sealOptionalToken(dto.accessToken);
    const sealedRefresh = this.sealOptionalToken(dto.refreshToken);

    const updated = await this.prisma.socialAccount.update({
      where: { id: existing.id },
      data: {
        status: ConnectionStatus.CONNECTED,
        connectedAt: now,
        lastSyncedAt: now,
        lastError: null,
        ...(dto.displayName !== undefined
          ? { displayName: dto.displayName }
          : {}),
        ...(dto.handle !== undefined ? { handle: dto.handle } : {}),
        ...(dto.followersCount !== undefined
          ? { followersCount: dto.followersCount }
          : {}),
        ...(dto.scopes !== undefined ? { scopes: dto.scopes } : {}),
        ...(sealedAccess !== undefined
          ? { encryptedAccessToken: sealedAccess }
          : {}),
        ...(sealedRefresh !== undefined
          ? { encryptedRefreshToken: sealedRefresh }
          : {}),
        ...(dto.tokenExpiresAt !== undefined
          ? {
              tokenExpiresAt: dto.tokenExpiresAt
                ? new Date(dto.tokenExpiresAt)
                : null,
            }
          : {}),
      },
    });
    return toSocialAccountResponse(updated);
  }

  /** Deletes an owned social account unless referenced by historical publishing jobs. */
  async remove(userId: string, id: string): Promise<void> {
    try {
      const result = await this.prisma.socialAccount.deleteMany({
        where: { id, userId },
      });
      if (result.count === 0) {
        throw new NotFoundException('Social account not found.');
      }
    } catch (error) {
      if (isPrismaError(error, 'P2003')) {
        throw new ConflictException(
          'Cannot delete social account referenced by existing publishing jobs. Disconnect it instead.',
        );
      }
      throw error;
    }
  }
}
