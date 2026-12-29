import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { Platform } from '../../generated/prisma/enums.js';
import type { AppConfig } from '../../config/configuration.js';
import { SocialPublisherService } from './social-publisher.service.js';

function makeService() {
  const cfg = {
    get: vi.fn((key: string) => {
      if (key === 'integrations') {
        return { externalPublishingEnabled: true, metaGraphApiVersion: 'v21.0' };
      }
      return undefined;
    }),
  } as unknown as ConfigService<AppConfig, true>;
  return new SocialPublisherService(cfg);
}

describe('SocialPublisherService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('publishes text posts to Facebook Page feed', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'page_123_456' }), { status: 200 }),
    );
    const svc = makeService();
    const res = await svc.publishSocialPost({
      platform: Platform.FACEBOOK,
      externalAccountId: 'page_123',
      accessToken: 'fb-token',
      snapshot: { caption: 'Hello FB', hashtags: ['#News'] },
    });
    expect(res.externalPostId).toBe('page_123_456');
    expect(res.externalPostUrl).toBe('https://www.facebook.com/page_123_456');
  });

  it('performs 2-step Instagram media container + publish', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'container_1' }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'ig_post_99' }), { status: 200 }),
      );

    const svc = makeService();
    const res = await svc.publishSocialPost({
      platform: Platform.INSTAGRAM,
      externalAccountId: 'ig_123',
      accessToken: 'ig-token',
      snapshot: {
        caption: 'IG Photo',
        imageUrl: 'https://cdn.example.com/photo.jpg',
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.externalPostId).toBe('ig_post_99');
  });

  it('publishes to LinkedIn UGC Posts API without expiring version headers', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'urn:li:share:987654' }), {
        status: 201,
        headers: { 'x-restli-id': 'urn:li:share:987654' },
      }),
    );
    const svc = makeService();
    const res = await svc.publishSocialPost({
      platform: Platform.LINKEDIN,
      externalAccountId: 'abc123',
      accessToken: 'li-token',
      snapshot: { caption: 'Executive briefing' },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.linkedin.com/v2/ugcPosts');
    const headers = (init?.headers ?? {}) as Record<string, string>;
    expect(headers['LinkedIn-Version']).toBeUndefined();
    expect(res.externalPostId).toBe('urn:li:share:987654');
  });
});
