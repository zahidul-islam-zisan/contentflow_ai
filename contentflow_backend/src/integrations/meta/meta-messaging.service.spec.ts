import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { MessagingPlatform } from '../../generated/prisma/enums.js';
import type { AppConfig } from '../../config/configuration.js';
import {
  extractMetaIncomingMessages,
  MetaMessagingService,
} from './meta-messaging.service.js';

function makeService(appSecret: string | null) {
  const cfg = {
    get: vi.fn((key: string) => {
      if (key === 'integrations') {
        return {
          metaLiveDeliveryEnabled: true,
          metaGraphApiVersion: 'v21.0',
          metaAppSecret: appSecret,
        };
      }
      return undefined;
    }),
  } as unknown as ConfigService<AppConfig, true>;
  return new MetaMessagingService(cfg);
}

describe('MetaMessagingService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('verifies X-Hub-Signature-256 HMAC signatures cleanly', () => {
    const svc = makeService('my-meta-secret');
    const raw = Buffer.from('{"entry":[]}', 'utf8');
    const validSig = `sha256=${createHmac('sha256', 'my-meta-secret')
      .update(raw)
      .digest('hex')}`;
    expect(svc.verifyWebhookSignature(raw, validSig)).toBe(true);
    expect(svc.verifyWebhookSignature(raw, 'sha256=deadbeef')).toBe(false);
    expect(svc.verifyWebhookSignature(raw, undefined)).toBe(false);
  });

  it('extracts incoming text messages from WhatsApp and Messenger payloads', () => {
    const waMsgs = extractMetaIncomingMessages(MessagingPlatform.WHATSAPP, {
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: 'phone_1' },
                contacts: [{ wa_id: '8801711', profile: { name: 'Farhana' } }],
                messages: [
                  {
                    id: 'wamid.1',
                    from: '8801711',
                    type: 'text',
                    text: { body: 'Subscription fee?' },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    expect(waMsgs).toHaveLength(1);
    expect(waMsgs[0].customerName).toBe('Farhana');
    expect(waMsgs[0].externalAccountId).toBe('phone_1');

    const msMsgs = extractMetaIncomingMessages(MessagingPlatform.MESSENGER, {
      entry: [
        {
          id: 'page_9',
          messaging: [
            {
              sender: { id: 'cust_5555' },
              recipient: { id: 'page_9' },
              message: { mid: 'mid.1', text: 'Hello!' },
            },
            {
              sender: { id: 'page_9' },
              recipient: { id: 'cust_5555' },
              message: { mid: 'mid.echo', text: 'Echo', is_echo: true },
            },
          ],
        },
      ],
    });
    expect(msMsgs).toHaveLength(1);
    expect(msMsgs[0].externalMessageId).toBe('mid.1');
  });

  it('sends outbound WhatsApp Cloud API messages', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ messages: [{ id: 'wamid.out.1' }] }), {
        status: 200,
      }),
    );
    const svc = makeService(null);
    const res = await svc.sendTextMessage({
      platform: MessagingPlatform.WHATSAPP,
      externalAccountId: 'phone_1',
      accessToken: 'wa-token',
      recipientId: '8801711',
      text: 'It costs 299 BDT/month.',
    });
    expect(res.externalMessageId).toBe('wamid.out.1');
  });
});
