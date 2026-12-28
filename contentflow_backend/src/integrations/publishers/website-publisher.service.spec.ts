import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { WebsiteAuthType, WebsiteType } from '../../generated/prisma/enums.js';
import type { AppConfig } from '../../config/configuration.js';
import { WebsitePublisherService } from './website-publisher.service.js';

function makeService(live = true) {
  const cfg = {
    get: vi.fn((key: string) => {
      if (key === 'integrations') return { externalPublishingEnabled: live };
      if (key === 'nodeEnv') return 'test';
      return undefined;
    }),
  } as unknown as ConfigService<AppConfig, true>;
  return new WebsitePublisherService(cfg);
}

describe('WebsitePublisherService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('publishes an article to WordPress REST API with Basic Auth', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ id: 42, link: 'https://blog.example.com/hello-world' }),
        { status: 201 },
      ),
    );

    const svc = makeService(true);
    const result = await svc.publishArticle(
      {
        type: WebsiteType.WORDPRESS,
        siteUrl: 'https://blog.example.com',
        wpUsername: 'editor',
        authType: null,
        apiBaseUrl: null,
        publishEndpoint: null,
        defaultCategory: 'News',
      },
      { applicationPassword: 'wp-secret-app-password' },
      {
        title: 'Hello World',
        slug: 'hello-world',
        body: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Body' }] }],
        },
      },
    );

    expect(result).toEqual({
      externalPostId: '42',
      externalPostUrl: 'https://blog.example.com/hello-world',
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('https://blog.example.com/wp-json/wp/v2/posts');
    expect((init?.headers as Record<string, string>).Authorization).toMatch(
      /^Basic /,
    );
  });

  it('publishes to a Custom REST API endpoint with Bearer token', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'custom_99',
          url: 'https://cms.example.com/articles/tech-update',
        }),
        { status: 200 },
      ),
    );

    const svc = makeService(true);
    const result = await svc.publishArticle(
      {
        type: WebsiteType.CUSTOM_API,
        siteUrl: 'https://cms.example.com',
        wpUsername: null,
        authType: WebsiteAuthType.BEARER_TOKEN,
        apiBaseUrl: 'https://cms.example.com/api',
        publishEndpoint: '/posts',
        defaultCategory: 'Tech',
      },
      { token: 'bearer-tok-1234' },
      { title: 'Tech Update', slug: 'tech-update', body: 'Hello' },
    );

    expect(result.externalPostId).toBe('custom_99');
    expect(result.externalPostUrl).toBe(
      'https://cms.example.com/articles/tech-update',
    );
    const [, init] = fetchMock.mock.calls[0];
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      'Bearer bearer-tok-1234',
    );
  });
});
