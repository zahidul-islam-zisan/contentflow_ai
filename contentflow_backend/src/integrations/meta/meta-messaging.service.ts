import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MessagingPlatform } from '../../generated/prisma/enums.js';
import type { AppConfig } from '../../config/configuration.js';

const REQUEST_TIMEOUT_MS = 15_000;

export interface ParsedMetaIncomingMessage {
  externalAccountId: string;
  externalCustomerId: string;
  customerName: string;
  externalMessageId: string;
  bodyText: string;
  rawPayload: Record<string, unknown>;
}

/**
 * Extracts text messages from real Meta WhatsApp Cloud API and Facebook Messenger webhook payloads.
 */
export function extractMetaIncomingMessages(
  platform: MessagingPlatform,
  payload: Record<string, unknown>,
): ParsedMetaIncomingMessage[] {
  const entries = Array.isArray(payload.entry) ? payload.entry : [];
  const extracted: ParsedMetaIncomingMessage[] = [];

  if (platform === MessagingPlatform.WHATSAPP) {
    for (const rawEntry of entries) {
      const entry = rawEntry as { changes?: Array<{ value?: Record<string, unknown> }> };
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = change?.value ?? {};
        const metadata = value.metadata as { phone_number_id?: string } | undefined;
        const phoneNumberId = metadata?.phone_number_id;
        if (!phoneNumberId) continue;

        const contacts = Array.isArray(value.contacts)
          ? (value.contacts as Array<{ wa_id?: string; profile?: { name?: string } }>)
          : [];
        const contactMap = new Map<string, string>();
        for (const c of contacts) {
          if (c.wa_id && c.profile?.name) contactMap.set(c.wa_id, c.profile.name);
        }

        const messages = Array.isArray(value.messages)
          ? (value.messages as Array<{
              id?: string;
              from?: string;
              type?: string;
              text?: { body?: string };
            }>)
          : [];

        for (const msg of messages) {
          if (msg.type !== 'text' || !msg.id || !msg.from || !msg.text?.body?.trim()) {
            continue;
          }
          extracted.push({
            externalAccountId: phoneNumberId,
            externalCustomerId: msg.from,
            customerName: contactMap.get(msg.from) ?? msg.from,
            externalMessageId: msg.id,
            bodyText: msg.text.body.trim(),
            rawPayload: msg as unknown as Record<string, unknown>,
          });
        }
      }
    }
    return extracted;
  }

  // Facebook Messenger
  for (const rawEntry of entries) {
    const entry = rawEntry as {
      id?: string;
      messaging?: Array<{
        sender?: { id?: string };
        recipient?: { id?: string };
        message?: { mid?: string; text?: string; is_echo?: boolean };
      }>;
    };
    const pageId = entry?.id;
    const events = Array.isArray(entry?.messaging) ? entry.messaging : [];
    for (const ev of events) {
      if (ev.message?.is_echo) continue;
      const mid = ev.message?.mid;
      const text = ev.message?.text?.trim();
      const senderId = ev.sender?.id;
      const recipientId = ev.recipient?.id ?? pageId;
      if (!mid || !text || !senderId || !recipientId) continue;

      extracted.push({
        externalAccountId: recipientId,
        externalCustomerId: senderId,
        customerName: `Messenger User ${senderId.slice(-4)}`,
        externalMessageId: mid,
        bodyText: text,
        rawPayload: ev as unknown as Record<string, unknown>,
      });
    }
  }

  return extracted;
}

function redactToken(message: string, token: string): string {
  return token && token.length >= 4
    ? message.replaceAll(token, '[REDACTED]')
    : message;
}

@Injectable()
export class MetaMessagingService {
  private readonly liveDeliveryEnabled: boolean;
  private readonly graphVersion: string;
  private readonly appSecret: string | null;
  private readonly backendPublicOrigin: string;
  private readonly apiPrefix: string;

  constructor(private readonly configService: ConfigService<AppConfig, true>) {
    const integrations = this.configService.get('integrations', {
      infer: true,
    });
    this.liveDeliveryEnabled = Boolean(integrations?.metaLiveDeliveryEnabled);
    this.graphVersion = integrations?.metaGraphApiVersion || 'v21.0';
    this.appSecret = integrations?.metaAppSecret || null;
    this.apiPrefix =
      (this.configService.get('apiPrefix', { infer: true }) || 'api/v1').replace(
        /^\/+|\/+$/g,
        '',
      );
    const rawPublic = (integrations?.backendPublicUrl || '').trim();
    try {
      this.backendPublicOrigin = rawPublic
        ? new URL(rawPublic).origin
        : 'http://localhost:3000';
    } catch {
      this.backendPublicOrigin =
        rawPublic.replace(/\/+$/, '') || 'http://localhost:3000';
    }
  }

  getWebhookCallbackUrl(platform: MessagingPlatform): string {
    return `${this.backendPublicOrigin}/${this.apiPrefix}/webhooks/meta/${platform.toLowerCase()}`;
  }

  async verifyChannelCredentials(input: {
    platform: MessagingPlatform;
    externalAccountId: string;
    accessToken: string;
  }): Promise<{
    verifiedId: string;
    verifiedName: string | null;
    displayPhoneNumber: string | null;
  }> {
    const fields =
      input.platform === MessagingPlatform.WHATSAPP
        ? 'id,display_phone_number,verified_name'
        : 'id,name';
    const url = `https://graph.facebook.com/${this.graphVersion}/${encodeURIComponent(input.externalAccountId)}?fields=${encodeURIComponent(fields)}`;

    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${input.accessToken}`,
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      const data = (await res.json().catch(() => null)) as {
        id?: string;
        name?: string;
        verified_name?: string;
        display_phone_number?: string;
        error?: { message?: string };
      } | null;

      if (!res.ok || !data?.id) {
        const reason =
          data?.error?.message ||
          `Meta Graph API rejected ${input.platform} credentials (HTTP ${res.status}).`;
        throw new Error(reason);
      }

      return {
        verifiedId: data.id,
        verifiedName: data.verified_name ?? data.name ?? null,
        displayPhoneNumber: data.display_phone_number ?? null,
      };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Meta credential verification failed.';
      throw new Error(redactToken(msg, input.accessToken));
    }
  }

  isLiveDeliveryEnabled(): boolean {
    return this.liveDeliveryEnabled;
  }

  hasAppSecret(): boolean {
    return Boolean(this.appSecret);
  }

  verifyWebhookSignature(
    rawBody: Buffer | string | undefined,
    signatureHeader: string | undefined,
  ): boolean {
    if (!this.appSecret) return true;
    if (!rawBody || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
      return false;
    }

    const expected = `sha256=${createHmac('sha256', this.appSecret)
      .update(rawBody)
      .digest('hex')}`;
    const expectedBuf = Buffer.from(expected, 'utf8');
    const actualBuf = Buffer.from(signatureHeader.trim(), 'utf8');
    if (expectedBuf.length !== actualBuf.length) return false;
    return timingSafeEqual(expectedBuf, actualBuf);
  }

  async sendTextMessage(input: {
    platform: MessagingPlatform;
    externalAccountId: string;
    accessToken: string;
    recipientId: string;
    text: string;
  }): Promise<{ externalMessageId: string }> {
    const url = `https://graph.facebook.com/${this.graphVersion}/${encodeURIComponent(input.externalAccountId)}/messages`;

    const body =
      input.platform === MessagingPlatform.WHATSAPP
        ? {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: input.recipientId,
            type: 'text',
            text: { preview_url: false, body: input.text },
          }
        : {
            messaging_type: 'RESPONSE',
            recipient: { id: input.recipientId },
            message: { text: input.text },
          };

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${input.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      const data = (await res.json().catch(() => null)) as {
        message_id?: string;
        messages?: Array<{ id?: string }>;
        error?: { message?: string };
      } | null;

      if (!res.ok) {
        throw new Error(
          data?.error?.message ||
            `Meta ${input.platform} send failed (HTTP ${res.status}).`,
        );
      }

      const externalMessageId =
        input.platform === MessagingPlatform.WHATSAPP
          ? data?.messages?.[0]?.id
          : data?.message_id;

      return {
        externalMessageId:
          externalMessageId ?? `meta_${Date.now()}`,
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Meta message delivery failed.';
      throw new Error(redactToken(msg, input.accessToken));
    }
  }
}
