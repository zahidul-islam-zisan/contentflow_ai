import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { WebsiteIntegration } from '../../generated/prisma/client.js';
import { WebsiteAuthType, WebsiteType } from '../../generated/prisma/enums.js';
import type { AppConfig } from '../../config/configuration.js';
import {
  assertSafeOutboundUrl,
  richTextToHtml,
  richTextToPlainText,
} from './rich-text-html.util.js';

const REQUEST_TIMEOUT_MS = 15_000;

export interface WebsitePublishResult {
  externalPostId: string;
  externalPostUrl: string;
}

export interface WebsiteTestProbeResult {
  ok: boolean;
  message: string;
}

function buildAuthHeaders(
  integration: Pick<WebsiteIntegration, 'type' | 'wpUsername' | 'authType'>,
  creds: Record<string, unknown> | null,
): { headers: Record<string, string>; secrets: string[] } {
  const headers: Record<string, string> = {};
  const secrets: string[] = [];

  if (integration.type === WebsiteType.WORDPRESS) {
    const appPassword =
      typeof creds?.applicationPassword === 'string'
        ? creds.applicationPassword
        : '';
    if (!integration.wpUsername || !appPassword) {
      throw new Error('Missing WordPress username or application password.');
    }
    const token = Buffer.from(
      `${integration.wpUsername}:${appPassword}`,
      'utf8',
    ).toString('base64');
    headers.Authorization = `Basic ${token}`;
    secrets.push(appPassword, token);
    return { headers, secrets };
  }

  const authType = integration.authType ?? WebsiteAuthType.NONE;
  if (authType === WebsiteAuthType.BEARER_TOKEN) {
    const token =
      typeof creds?.token === 'string'
        ? creds.token
        : typeof creds?.apiToken === 'string'
          ? creds.apiToken
          : '';
    if (!token) throw new Error('Missing Bearer token credential.');
    headers.Authorization = `Bearer ${token}`;
    secrets.push(token);
  } else if (authType === WebsiteAuthType.API_KEY_HEADER) {
    const apiKey = typeof creds?.apiKey === 'string' ? creds.apiKey : '';
    const headerName =
      typeof creds?.headerName === 'string' && creds.headerName.trim()
        ? creds.headerName.trim()
        : 'x-api-key';
    if (!apiKey) throw new Error('Missing API key credential.');
    headers[headerName] = apiKey;
    secrets.push(apiKey);
  } else if (authType === WebsiteAuthType.BASIC_AUTH) {
    const username = typeof creds?.username === 'string' ? creds.username : '';
    const password = typeof creds?.password === 'string' ? creds.password : '';
    if (!username || !password) {
      throw new Error('Missing Basic Auth username or password.');
    }
    const token = Buffer.from(`${username}:${password}`, 'utf8').toString(
      'base64',
    );
    headers.Authorization = `Basic ${token}`;
    secrets.push(password, token);
  }

  return { headers, secrets };
}

function redactSecrets(message: string, secrets: string[]): string {
  let safe = message;
  for (const s of secrets) {
    if (s && s.length >= 4) {
      safe = safe.replaceAll(s, '[REDACTED]');
    }
  }
  return safe;
}

function joinUrl(base: string, path: string): string {
  const cleanBase = base.replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${cleanBase}${cleanPath}`;
}

@Injectable()
export class WebsitePublisherService {
  private readonly liveEnabled: boolean;
  private readonly allowLocalhost: boolean;

  constructor(private readonly configService: ConfigService<AppConfig, true>) {
    const integrations = this.configService.get('integrations', {
      infer: true,
    });
    const nodeEnv = this.configService.get('nodeEnv', { infer: true });
    this.liveEnabled = Boolean(integrations?.externalPublishingEnabled);
    this.allowLocalhost = nodeEnv !== 'production';
  }

  isLiveEnabled(): boolean {
    return this.liveEnabled;
  }

  async testConnection(
    integration: Pick<
      WebsiteIntegration,
      'type' | 'siteUrl' | 'wpUsername' | 'authType' | 'apiBaseUrl' | 'publishEndpoint' | 'name'
    >,
    creds: Record<string, unknown> | null,
  ): Promise<WebsiteTestProbeResult> {
    let secrets: string[] = [];
    try {
      const auth = buildAuthHeaders(integration, creds);
      secrets = auth.secrets;

      if (integration.type === WebsiteType.WORDPRESS) {
        const probeUrl = assertSafeOutboundUrl(
          joinUrl(integration.siteUrl, '/wp-json/wp/v2/users/me'),
          this.allowLocalhost,
        );
        const res = await fetch(probeUrl.toString(), {
          method: 'GET',
          headers: { ...auth.headers, Accept: 'application/json' },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (!res.ok) {
          return {
            ok: false,
            message: `WordPress connection failed (HTTP ${res.status}). Check username and Application Password.`,
          };
        }
        return {
          ok: true,
          message: `Connected to WordPress REST API on "${integration.name}".`,
        };
      }

      if (!integration.apiBaseUrl || !integration.publishEndpoint) {
        return {
          ok: false,
          message: 'Custom API requires apiBaseUrl and publishEndpoint.',
        };
      }

      const probeUrl = assertSafeOutboundUrl(
        joinUrl(integration.apiBaseUrl, integration.publishEndpoint),
        this.allowLocalhost,
      );
      let res = await fetch(probeUrl.toString(), {
        method: 'HEAD',
        headers: auth.headers,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (res.status === 405) {
        res = await fetch(probeUrl.toString(), {
          method: 'GET',
          headers: auth.headers,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      }

      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          message: `Custom API authentication failed (HTTP ${res.status}).`,
        };
      }
      if (res.status >= 500) {
        return {
          ok: false,
          message: `Custom API returned server error (HTTP ${res.status}).`,
        };
      }
      return {
        ok: true,
        message: `Custom API endpoint reachable (HTTP ${res.status}).`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection probe failed.';
      return {
        ok: false,
        message: redactSecrets(msg, secrets),
      };
    }
  }

  async publishArticle(
    integration: Pick<
      WebsiteIntegration,
      | 'type'
      | 'siteUrl'
      | 'wpUsername'
      | 'authType'
      | 'apiBaseUrl'
      | 'publishEndpoint'
      | 'defaultCategory'
    >,
    creds: Record<string, unknown> | null,
    snapshot: Record<string, unknown>,
  ): Promise<WebsitePublishResult> {
    const auth = buildAuthHeaders(integration, creds);
    const title =
      typeof snapshot.title === 'string' && snapshot.title.trim()
        ? snapshot.title.trim()
        : 'Untitled Article';
    const slug =
      typeof snapshot.slug === 'string' && snapshot.slug.trim()
        ? snapshot.slug.trim()
        : undefined;
    const bodyHtml = richTextToHtml(snapshot.body);
    const plainBody = richTextToPlainText(snapshot.body);
    const excerpt =
      typeof snapshot.description === 'string' && snapshot.description.trim()
        ? snapshot.description.trim()
        : typeof snapshot.caption === 'string' && snapshot.caption.trim()
          ? snapshot.caption.trim()
          : plainBody.slice(0, 180);

    try {
      if (integration.type === WebsiteType.WORDPRESS) {
        const endpoint = assertSafeOutboundUrl(
          joinUrl(integration.siteUrl, '/wp-json/wp/v2/posts'),
          this.allowLocalhost,
        );
        const res = await fetch(endpoint.toString(), {
          method: 'POST',
          headers: {
            ...auth.headers,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            title,
            content: bodyHtml,
            excerpt,
            ...(slug ? { slug } : {}),
            status: 'publish',
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        const data = (await res.json().catch(() => null)) as {
          id?: number | string;
          link?: string;
          message?: string;
        } | null;

        if (!res.ok) {
          throw new Error(
            data?.message || `WordPress publish failed (HTTP ${res.status}).`,
          );
        }

        const externalPostId = String(data?.id ?? `wp_${Date.now()}`);
        const externalPostUrl =
          typeof data?.link === 'string' && data.link.trim()
            ? data.link.trim()
            : joinUrl(integration.siteUrl, slug ?? externalPostId);
        return { externalPostId, externalPostUrl };
      }

      if (!integration.apiBaseUrl || !integration.publishEndpoint) {
        throw new Error('Custom API requires apiBaseUrl and publishEndpoint.');
      }

      const endpoint = assertSafeOutboundUrl(
        joinUrl(integration.apiBaseUrl, integration.publishEndpoint),
        this.allowLocalhost,
      );
      const res = await fetch(endpoint.toString(), {
        method: 'POST',
        headers: {
          ...auth.headers,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          title,
          slug: slug ?? null,
          excerpt,
          category:
            typeof snapshot.category === 'string'
              ? snapshot.category
              : integration.defaultCategory,
          tags: Array.isArray(snapshot.hashtags) ? snapshot.hashtags : [],
          bodyHtml,
          bodyJson: snapshot.body ?? null,
          seo: snapshot.seo ?? null,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      const data = (await res.json().catch(() => null)) as {
        id?: string | number;
        postId?: string | number;
        url?: string;
        postUrl?: string;
        link?: string;
        message?: string;
        data?: { id?: string | number; url?: string; link?: string };
      } | null;

      if (!res.ok) {
        throw new Error(
          data?.message || `Custom API publish failed (HTTP ${res.status}).`,
        );
      }

      const rawId =
        data?.id ?? data?.postId ?? data?.data?.id ?? `web_${Date.now()}`;
      const rawUrl =
        data?.url ??
        data?.postUrl ??
        data?.link ??
        data?.data?.url ??
        data?.data?.link;

      return {
        externalPostId: String(rawId),
        externalPostUrl:
          typeof rawUrl === 'string' && rawUrl.trim()
            ? rawUrl.trim()
            : joinUrl(integration.siteUrl, slug ?? String(rawId)),
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Website publishing failed.';
      throw new Error(redactSecrets(msg, auth.secrets));
    }
  }
}
