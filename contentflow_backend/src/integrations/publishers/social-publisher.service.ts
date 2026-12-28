import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Platform } from '../../generated/prisma/enums.js';
import type { AppConfig } from '../../config/configuration.js';
import { richTextToPlainText } from './rich-text-html.util.js';

const REQUEST_TIMEOUT_MS = 20_000;
const LINKEDIN_API_VERSION = '202501';

export interface SocialPublishResult {
  externalPostId: string;
  externalPostUrl: string;
}

function redactToken(message: string, token: string): string {
  return token && token.length >= 4
    ? message.replaceAll(token, '[REDACTED]')
    : message;
}

function buildSocialMessage(snapshot: Record<string, unknown>): string {
  const baseText =
    typeof snapshot.caption === 'string' && snapshot.caption.trim()
      ? snapshot.caption.trim()
      : typeof snapshot.title === 'string' && snapshot.title.trim()
        ? `${snapshot.title.trim()}\n\n${richTextToPlainText(snapshot.body)}`.trim()
        : richTextToPlainText(snapshot.body);

  const tags = Array.isArray(snapshot.hashtags)
    ? snapshot.hashtags
        .filter((t): t is string => typeof t === 'string' && Boolean(t.trim()))
        .map((t) => (t.startsWith('#') ? t.trim() : `#${t.trim()}`))
    : [];

  const missingTags = tags.filter(
    (tag) => !baseText.toLowerCase().includes(tag.toLowerCase()),
  );
  return missingTags.length > 0
    ? `${baseText}\n\n${missingTags.join(' ')}`
    : baseText;
}

function getHttpsImageUrl(snapshot: Record<string, unknown>): string | null {
  const candidate =
    typeof snapshot.imageUrl === 'string'
      ? snapshot.imageUrl.trim()
      : typeof snapshot.featuredImageUrl === 'string'
        ? snapshot.featuredImageUrl.trim()
        : '';
  return /^https:\/\/.+/i.test(candidate) ? candidate : null;
}

@Injectable()
export class SocialPublisherService {
  private readonly liveEnabled: boolean;
  private readonly graphVersion: string;

  constructor(private readonly configService: ConfigService<AppConfig, true>) {
    const integrations = this.configService.get('integrations', {
      infer: true,
    });
    this.liveEnabled = Boolean(integrations?.externalPublishingEnabled);
    this.graphVersion = integrations?.metaGraphApiVersion || 'v21.0';
  }

  isLiveEnabled(): boolean {
    return this.liveEnabled;
  }

  async publishSocialPost(input: {
    platform: Platform;
    externalAccountId: string;
    accessToken: string;
    snapshot: Record<string, unknown>;
  }): Promise<SocialPublishResult> {
    const message = buildSocialMessage(input.snapshot);
    const imageUrl = getHttpsImageUrl(input.snapshot);
    const link =
      typeof input.snapshot.linkUrl === 'string' &&
      /^https?:\/\/.+/i.test(input.snapshot.linkUrl)
        ? input.snapshot.linkUrl.trim()
        : null;

    try {
      if (input.platform === Platform.FACEBOOK) {
        return await this.publishFacebook(
          input.externalAccountId,
          input.accessToken,
          message,
          imageUrl,
          link,
        );
      }
      if (input.platform === Platform.INSTAGRAM) {
        return await this.publishInstagram(
          input.externalAccountId,
          input.accessToken,
          message,
          imageUrl,
        );
      }
      if (input.platform === Platform.LINKEDIN) {
        return await this.publishLinkedIn(
          input.externalAccountId,
          input.accessToken,
          message,
        );
      }
      throw new Error(`Unsupported social publishing platform: ${input.platform}`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Social publishing failed.';
      throw new Error(redactToken(msg, input.accessToken));
    }
  }

  private async publishFacebook(
    pageId: string,
    accessToken: string,
    message: string,
    imageUrl: string | null,
    link: string | null,
  ): Promise<SocialPublishResult> {
    const endpoint = imageUrl
      ? `https://graph.facebook.com/${this.graphVersion}/${encodeURIComponent(pageId)}/photos`
      : `https://graph.facebook.com/${this.graphVersion}/${encodeURIComponent(pageId)}/feed`;

    const body = imageUrl
      ? { url: imageUrl, caption: message }
      : { message, ...(link ? { link } : {}) };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const data = (await res.json().catch(() => null)) as {
      id?: string;
      post_id?: string;
      error?: { message?: string };
    } | null;

    if (!res.ok) {
      throw new Error(
        data?.error?.message || `Facebook publish failed (HTTP ${res.status}).`,
      );
    }

    const postId = data?.post_id ?? data?.id;
    if (!postId) throw new Error('Facebook response missing post id.');
    return {
      externalPostId: postId,
      externalPostUrl: `https://www.facebook.com/${postId}`,
    };
  }

  private async publishInstagram(
    igUserId: string,
    accessToken: string,
    caption: string,
    imageUrl: string | null,
  ): Promise<SocialPublishResult> {
    if (!imageUrl) {
      throw new Error(
        'Instagram publishing requires a public HTTPS imageUrl in the post payload.',
      );
    }

    // Step 1: Create media container
    const createRes = await fetch(
      `https://graph.facebook.com/${this.graphVersion}/${encodeURIComponent(igUserId)}/media`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ image_url: imageUrl, caption }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    const createData = (await createRes.json().catch(() => null)) as {
      id?: string;
      error?: { message?: string };
    } | null;

    if (!createRes.ok || !createData?.id) {
      throw new Error(
        createData?.error?.message ||
          `Instagram media container failed (HTTP ${createRes.status}).`,
      );
    }

    // Step 2: Publish container
    const publishRes = await fetch(
      `https://graph.facebook.com/${this.graphVersion}/${encodeURIComponent(igUserId)}/media_publish`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ creation_id: createData.id }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    const publishData = (await publishRes.json().catch(() => null)) as {
      id?: string;
      error?: { message?: string };
    } | null;

    if (!publishRes.ok || !publishData?.id) {
      throw new Error(
        publishData?.error?.message ||
          `Instagram media publish failed (HTTP ${publishRes.status}).`,
      );
    }

    return {
      externalPostId: publishData.id,
      externalPostUrl: `https://www.instagram.com/`,
    };
  }

  private async publishLinkedIn(
    externalAccountId: string,
    accessToken: string,
    commentary: string,
  ): Promise<SocialPublishResult> {
    const author = externalAccountId.startsWith('urn:li:')
      ? externalAccountId
      : `urn:li:person:${externalAccountId}`;

    const res = await fetch('https://api.linkedin.com/rest/posts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'X-Restli-Protocol-Version': '2.0.0',
        'LinkedIn-Version': LINKEDIN_API_VERSION,
      },
      body: JSON.stringify({
        author,
        commentary,
        visibility: 'PUBLIC',
        distribution: {
          feedDistribution: 'MAIN_FEED',
          targetEntities: [],
          thirdPartyDistributionChannels: [],
        },
        lifecycleState: 'PUBLISHED',
        isReshareDisabledByAuthor: false,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => null)) as {
        message?: string;
      } | null;
      throw new Error(
        errBody?.message || `LinkedIn publish failed (HTTP ${res.status}).`,
      );
    }

    const postId =
      res.headers.get('x-restli-id') ||
      `li_${Date.now()}`;
    return {
      externalPostId: postId,
      externalPostUrl: `https://www.linkedin.com/feed/update/${encodeURIComponent(postId)}`,
    };
  }
}
