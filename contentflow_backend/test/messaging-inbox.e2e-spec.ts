import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EncryptionService } from '../src/common/crypto/encryption.service.js';
import { hashSecret } from '../src/common/utils/password.util.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  AiReplyMode,
  ConnectionStatus,
  ConversationStatus,
  MessageDeliveryStatus,
  MessageSender,
  MessagingPlatform,
  OutOfScopePolicy,
  Role,
} from '../src/generated/prisma/enums.js';
import {
  cleanTestDatabase,
  ensureTestDatabaseReady,
  resolveTestDatabaseUrl,
} from './helpers/test-db.js';

const testDatabaseUrl = resolveTestDatabaseUrl();
process.env.NODE_ENV = 'test';
process.env.PORT = '3006';
process.env.API_PREFIX = 'api/v1';
process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_ACCESS_SECRET = 'phase3-e2e-access-secret-min-32-chars-111';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.REFRESH_TOKEN_SECRET = 'phase3-e2e-refresh-secret-min-32-chars-222';
process.env.REFRESH_TOKEN_EXPIRES_IN = '7d';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.TOKEN_ENCRYPTION_KEY = '6'.repeat(64);

const { AppModule } = await import('./../src/app.module.js');

describe('DB Phase 3: AI Messaging Channels, Conversations & Inbox Messages (PostgreSQL)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let encryption: EncryptionService;
  let userAId: string;
  let userBId: string;

  beforeAll(async () => {
    await ensureTestDatabaseReady(testDatabaseUrl);
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    prisma = moduleRef.get(PrismaService);
    encryption = moduleRef.get(EncryptionService);
    await moduleRef.init();
  });

  beforeEach(async () => {
    await cleanTestDatabase(prisma);
    const pwHash = await hashSecret('StrongPass123!@#');
    const [a, b] = await Promise.all([
      prisma.user.create({
        data: {
          email: 'msg-a@dailyhorizon.news',
          name: 'Messaging Owner A',
          passwordHash: pwHash,
          role: Role.ADMIN,
        },
      }),
      prisma.user.create({
        data: {
          email: 'msg-b@dailyhorizon.news',
          name: 'Messaging Owner B',
          passwordHash: pwHash,
          role: Role.ADMIN,
        },
      }),
    ]);
    userAId = a.id;
    userBId = b.id;
  });

  afterAll(async () => {
    if (prisma) await cleanTestDatabase(prisma);
    if (moduleRef) await moduleRef.close();
  });

  async function seedChannels(ownerId: string, suffix: string) {
    const whatsapp = await prisma.messagingChannel.create({
      data: {
        userId: ownerId,
        channel: MessagingPlatform.WHATSAPP,
        status: ConnectionStatus.CONNECTED,
        isAutomationEnabled: true,
        replyMode: AiReplyMode.AUTOMATIC,
        displayName: `WhatsApp Desk ${suffix}`,
        phoneNumber: '+15550101234',
        externalAccountId: `waba_${suffix}`,
        encryptedAccessToken: encryption.encrypt(`wa_token_${suffix}`),
        encryptedVerifyToken: encryption.encrypt(`wa_verify_${suffix}`),
        welcomeMessage: 'Welcome to Daily Horizon News desk!',
        fallbackMessage: 'An editor will follow up shortly.',
        handoverEnabled: true,
        handoverKeywords: ['refund', 'complaint', 'legal'],
        confidenceThreshold: 0.78,
        businessHoursEnabled: true,
        businessHoursTimezone: 'Asia/Dhaka',
        businessHoursStart: '09:00',
        businessHoursEnd: '18:00',
        outOfHoursMessage: 'Our newsroom is offline until 09:00.',
        outOfScopePolicy: OutOfScopePolicy.HANDOVER,
        connectedAt: new Date(),
      },
    });

    const messenger = await prisma.messagingChannel.create({
      data: {
        userId: ownerId,
        channel: MessagingPlatform.MESSENGER,
        status: ConnectionStatus.CONNECTED,
        isAutomationEnabled: true,
        replyMode: AiReplyMode.MANUAL,
        displayName: `Facebook Page ${suffix}`,
        externalAccountId: `fb_page_${suffix}`,
        encryptedAccessToken: encryption.encrypt(`fb_token_${suffix}`),
        connectedAt: new Date(),
      },
    });

    return { whatsapp, messenger };
  }

  it('persists WhatsApp/Messenger channels with sealed tokens, conversations, and full message states while disallowing unsupported platforms', async () => {
    const { whatsapp, messenger } = await seedChannels(userAId, 'a1');

    expect(whatsapp.encryptedAccessToken).toMatch(/^v1:/);
    expect(encryption.decrypt(whatsapp.encryptedAccessToken!)).toBe(
      'wa_token_a1',
    );
    expect(encryption.decrypt(whatsapp.encryptedVerifyToken!)).toBe(
      'wa_verify_a1',
    );

    // Unsupported MessagingPlatform enum value (e.g. INSTAGRAM) must fail at DB layer
    await expect(
      prisma.$executeRaw`
        INSERT INTO "messaging_channels" (
          "id", "user_id", "channel", "display_name", "external_account_id", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'INSTAGRAM'::"MessagingPlatform", 'IG Unsupported', 'ig_1', NOW()
        )
      `,
    ).rejects.toThrow(/invalid input value for enum "MessagingPlatform"/);

    const waThread = await prisma.conversation.create({
      data: {
        userId: userAId,
        channelId: whatsapp.id,
        channel: MessagingPlatform.WHATSAPP,
        externalCustomerId: 'wa_cust_9001',
        customerName: 'Nadia Rahman',
        customerLocation: 'Dhaka',
        status: ConversationStatus.AI_HANDLED,
        unreadCount: 0,
        lastMessageAt: new Date(),
        lastCustomerMessageAt: new Date(),
      },
    });

    const fbThread = await prisma.conversation.create({
      data: {
        userId: userAId,
        channelId: messenger.id,
        channel: MessagingPlatform.MESSENGER,
        externalCustomerId: 'psid_7002',
        customerName: 'Karim Uddin',
        status: ConversationStatus.PENDING_APPROVAL,
        unreadCount: 1,
        tags: ['subscription', 'billing'],
      },
    });

    await prisma.message.createMany({
      data: [
        {
          userId: userAId,
          conversationId: waThread.id,
          channelId: whatsapp.id,
          sender: MessageSender.CUSTOMER,
          deliveryStatus: MessageDeliveryStatus.RECEIVED,
          bodyText: 'Do you cover digital print bundles?',
          externalMessageId: 'wamid.100',
        },
        {
          userId: userAId,
          conversationId: waThread.id,
          channelId: whatsapp.id,
          sender: MessageSender.AI,
          deliveryStatus: MessageDeliveryStatus.SENT,
          replyModeUsed: AiReplyMode.AUTOMATIC,
          bodyText: 'Yes, our Digital + Print bundle is available monthly.',
          confidenceScore: 0.92,
          retrievedSources: [{ title: 'Subscription Plans FAQ', score: 0.91 }],
          sentAt: new Date(),
        },
        {
          userId: userAId,
          conversationId: fbThread.id,
          channelId: messenger.id,
          sender: MessageSender.AI,
          deliveryStatus: MessageDeliveryStatus.DRAFT_PENDING,
          replyModeUsed: AiReplyMode.MANUAL,
          bodyText: 'Draft reply awaiting editor review.',
          confidenceScore: 0.81,
          retrievedSources: [{ title: 'Editorial Policy' }],
        },
        {
          userId: userAId,
          conversationId: fbThread.id,
          channelId: messenger.id,
          sender: MessageSender.HUMAN,
          deliveryStatus: MessageDeliveryStatus.SENT,
          bodyText: 'Thanks for reaching out, checking your account now.',
          isApproved: true,
          approvedAt: new Date(),
          sentAt: new Date(),
        },
      ],
    });

    const ordered = await prisma.message.findMany({
      where: { conversationId: waThread.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(ordered).toHaveLength(2);
    expect(ordered[0].sender).toBe(MessageSender.CUSTOMER);
    expect(ordered[1].sender).toBe(MessageSender.AI);
    expect(ordered[1].confidenceScore).toBe(0.92);
  });

  it('enforces channel, conversation, and webhook externalMessageId deduplication while permitting multiple NULL draft externalMessageIds', async () => {
    const channelsA = await seedChannels(userAId, 'dedup-a');

    // Duplicate MessagingChannel (userId, channel, externalAccountId) rejected
    await expect(
      prisma.messagingChannel.create({
        data: {
          userId: userAId,
          channel: MessagingPlatform.WHATSAPP,
          displayName: 'Duplicate WA',
          externalAccountId: 'waba_dedup-a',
        },
      }),
    ).rejects.toThrow(
      /messaging_channels_user_id_channel_external_account_id_key/,
    );

    const waThread = await prisma.conversation.create({
      data: {
        userId: userAId,
        channelId: channelsA.whatsapp.id,
        channel: MessagingPlatform.WHATSAPP,
        externalCustomerId: 'shared_ext_cust',
        customerName: 'Samira Ali',
      },
    });

    // Same externalCustomerId on the same channel rejected
    await expect(
      prisma.conversation.create({
        data: {
          userId: userAId,
          channelId: channelsA.whatsapp.id,
          channel: MessagingPlatform.WHATSAPP,
          externalCustomerId: 'shared_ext_cust',
          customerName: 'Samira Duplicate',
        },
      }),
    ).rejects.toThrow(/conversations_channel_id_external_customer_id_key/);

    // Same externalCustomerId allowed on a different channel (Messenger)
    const fbThread = await prisma.conversation.create({
      data: {
        userId: userAId,
        channelId: channelsA.messenger.id,
        channel: MessagingPlatform.MESSENGER,
        externalCustomerId: 'shared_ext_cust',
        customerName: 'Samira Messenger',
      },
    });
    expect(fbThread.channelId).toBe(channelsA.messenger.id);

    // Multiple NULL externalMessageId drafts allowed in the same channel
    await prisma.message.createMany({
      data: [
        {
          userId: userAId,
          conversationId: waThread.id,
          channelId: channelsA.whatsapp.id,
          sender: MessageSender.AI,
          deliveryStatus: MessageDeliveryStatus.DRAFT_PENDING,
          bodyText: 'Draft 1',
        },
        {
          userId: userAId,
          conversationId: waThread.id,
          channelId: channelsA.whatsapp.id,
          sender: MessageSender.AI,
          deliveryStatus: MessageDeliveryStatus.DRAFT_PENDING,
          bodyText: 'Draft 2',
        },
      ],
    });

    // Webhook externalMessageId deduplication on the same channel
    await prisma.message.create({
      data: {
        userId: userAId,
        conversationId: waThread.id,
        channelId: channelsA.whatsapp.id,
        sender: MessageSender.CUSTOMER,
        deliveryStatus: MessageDeliveryStatus.RECEIVED,
        bodyText: 'Webhook event 1',
        externalMessageId: 'wamid.dup.999',
      },
    });

    await expect(
      prisma.message.create({
        data: {
          userId: userAId,
          conversationId: waThread.id,
          channelId: channelsA.whatsapp.id,
          sender: MessageSender.CUSTOMER,
          deliveryStatus: MessageDeliveryStatus.RECEIVED,
          bodyText: 'Webhook event 1 duplicate',
          externalMessageId: 'wamid.dup.999',
        },
      }),
    ).rejects.toThrow(/messages_channel_id_external_message_id_key/);
  });

  it('prevents cross-user and cross-channel composite foreign key mismatches', async () => {
    const channelsA = await seedChannels(userAId, 'iso-a');
    const channelsB = await seedChannels(userBId, 'iso-b');

    const threadA = await prisma.conversation.create({
      data: {
        userId: userAId,
        channelId: channelsA.whatsapp.id,
        channel: MessagingPlatform.WHATSAPP,
        externalCustomerId: 'cust_a',
        customerName: 'Customer A',
      },
    });

    // User B cannot create a Conversation attached to User A's channel
    await expect(
      prisma.conversation.create({
        data: {
          userId: userBId,
          channelId: channelsA.whatsapp.id,
          channel: MessagingPlatform.WHATSAPP,
          externalCustomerId: 'cust_cross_owner',
          customerName: 'Cross Owner',
        },
      }),
    ).rejects.toThrow(/conversations_channel_id_user_id_channel_fkey/);

    // Conversation cannot claim MESSENGER while pointing to a WHATSAPP channel
    await expect(
      prisma.conversation.create({
        data: {
          userId: userAId,
          channelId: channelsA.whatsapp.id,
          channel: MessagingPlatform.MESSENGER,
          externalCustomerId: 'cust_wrong_platform',
          customerName: 'Wrong Platform',
        },
      }),
    ).rejects.toThrow(/conversations_channel_id_user_id_channel_fkey/);

    // Message cannot attach User B to User A's conversation
    await expect(
      prisma.message.create({
        data: {
          userId: userBId,
          conversationId: threadA.id,
          channelId: channelsB.whatsapp.id,
          sender: MessageSender.CUSTOMER,
          deliveryStatus: MessageDeliveryStatus.RECEIVED,
          bodyText: 'Cross tenant injection',
        },
      }),
    ).rejects.toThrow(/messages_conversation_id_channel_id_user_id_fkey/);

    // Message cannot mix User A's WhatsApp conversation with User A's Messenger channel
    await expect(
      prisma.message.create({
        data: {
          userId: userAId,
          conversationId: threadA.id,
          channelId: channelsA.messenger.id,
          sender: MessageSender.HUMAN,
          deliveryStatus: MessageDeliveryStatus.SENT,
          bodyText: 'Mismatched channel on message',
          sentAt: new Date(),
        },
      }),
    ).rejects.toThrow(/messages_conversation_id_channel_id_user_id_fkey/);
  });

  it('enforces all 9 PostgreSQL CHECK constraints directly at the database layer', async () => {
    const channels = await seedChannels(userAId, 'chk');
    const thread = await prisma.conversation.create({
      data: {
        userId: userAId,
        channelId: channels.whatsapp.id,
        channel: MessagingPlatform.WHATSAPP,
        externalCustomerId: 'cust_chk',
        customerName: 'Check Target',
      },
    });

    // 1. messaging_channels_encrypted_access_token_format_check (plaintext & malformed v1)
    await expect(
      prisma.$executeRaw`
        INSERT INTO "messaging_channels" (
          "id", "user_id", "channel", "display_name", "external_account_id", "encrypted_access_token", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'WHATSAPP'::"MessagingPlatform", 'Plain', 'ext_p1', 'raw-token', NOW()
        )
      `,
    ).rejects.toThrow(/messaging_channels_encrypted_access_token_format_check/);

    await expect(
      prisma.$executeRaw`
        INSERT INTO "messaging_channels" (
          "id", "user_id", "channel", "display_name", "external_account_id", "encrypted_access_token", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'WHATSAPP'::"MessagingPlatform", 'Malformed', 'ext_p2', 'v1:only-two-parts', NOW()
        )
      `,
    ).rejects.toThrow(/messaging_channels_encrypted_access_token_format_check/);

    // 2. messaging_channels_encrypted_verify_token_format_check
    await expect(
      prisma.$executeRaw`
        INSERT INTO "messaging_channels" (
          "id", "user_id", "channel", "display_name", "external_account_id", "encrypted_verify_token", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'MESSENGER'::"MessagingPlatform", 'Bad Verify', 'ext_p3', 'plaintext-verify', NOW()
        )
      `,
    ).rejects.toThrow(/messaging_channels_encrypted_verify_token_format_check/);

    // 3. messaging_channels_confidence_threshold_check
    await expect(
      prisma.$executeRaw`
        INSERT INTO "messaging_channels" (
          "id", "user_id", "channel", "display_name", "external_account_id", "confidence_threshold", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'WHATSAPP'::"MessagingPlatform", 'Bad Thresh', 'ext_p4', 1.25, NOW()
        )
      `,
    ).rejects.toThrow(/messaging_channels_confidence_threshold_check/);

    // 4. messaging_channels_counters_non_negative_check
    await expect(
      prisma.$executeRaw`
        INSERT INTO "messaging_channels" (
          "id", "user_id", "channel", "display_name", "external_account_id", "ai_replies_count", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'WHATSAPP'::"MessagingPlatform", 'Neg Counter', 'ext_p5', -1, NOW()
        )
      `,
    ).rejects.toThrow(/messaging_channels_counters_non_negative_check/);

    // 5a. messaging_channels_business_hours_check: enabled without start/end
    await expect(
      prisma.$executeRaw`
        INSERT INTO "messaging_channels" (
          "id", "user_id", "channel", "display_name", "external_account_id", "business_hours_enabled", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'WHATSAPP'::"MessagingPlatform", 'No Hours', 'ext_p6', true, NOW()
        )
      `,
    ).rejects.toThrow(/messaging_channels_business_hours_check/);

    // 5b. messaging_channels_business_hours_check: invalid HH:MM format
    await expect(
      prisma.$executeRaw`
        INSERT INTO "messaging_channels" (
          "id", "user_id", "channel", "display_name", "external_account_id", "business_hours_start", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'WHATSAPP'::"MessagingPlatform", 'Bad Format', 'ext_p7', '25:00', NOW()
        )
      `,
    ).rejects.toThrow(/messaging_channels_business_hours_check/);

    // 6. conversations_counts_non_negative_check
    await expect(
      prisma.$executeRaw`
        INSERT INTO "conversations" (
          "id", "user_id", "channel_id", "channel", "external_customer_id", "customer_name", "unread_count", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${channels.whatsapp.id}::uuid, 'WHATSAPP'::"MessagingPlatform", 'c_neg', 'Neg Unread', -3, NOW()
        )
      `,
    ).rejects.toThrow(/conversations_counts_non_negative_check/);

    await expect(
      prisma.$executeRaw`
        INSERT INTO "conversations" (
          "id", "user_id", "channel_id", "channel", "external_customer_id", "customer_name", "total_conversations_count", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${channels.whatsapp.id}::uuid, 'WHATSAPP'::"MessagingPlatform", 'c_zero', 'Zero Total', 0, NOW()
        )
      `,
    ).rejects.toThrow(/conversations_counts_non_negative_check/);

    // 7. messages_confidence_score_check
    await expect(
      prisma.$executeRaw`
        INSERT INTO "messages" (
          "id", "user_id", "conversation_id", "channel_id", "sender", "delivery_status", "body_text", "confidence_score", "sent_at", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${thread.id}::uuid, ${channels.whatsapp.id}::uuid,
          'AI'::"MessageSender", 'SENT'::"MessageDeliveryStatus", 'Bad score', 1.4, NOW(), NOW()
        )
      `,
    ).rejects.toThrow(/messages_confidence_score_check/);

    // 8a. messages_sender_status_check: CUSTOMER cannot have SENT status
    await expect(
      prisma.$executeRaw`
        INSERT INTO "messages" (
          "id", "user_id", "conversation_id", "channel_id", "sender", "delivery_status", "body_text", "sent_at", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${thread.id}::uuid, ${channels.whatsapp.id}::uuid,
          'CUSTOMER'::"MessageSender", 'SENT'::"MessageDeliveryStatus", 'Bad cust', NOW(), NOW()
        )
      `,
    ).rejects.toThrow(/messages_sender_status_check/);

    // 8b. messages_sender_status_check: HUMAN cannot have DRAFT_PENDING status
    await expect(
      prisma.$executeRaw`
        INSERT INTO "messages" (
          "id", "user_id", "conversation_id", "channel_id", "sender", "delivery_status", "body_text", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${thread.id}::uuid, ${channels.whatsapp.id}::uuid,
          'HUMAN'::"MessageSender", 'DRAFT_PENDING'::"MessageDeliveryStatus", 'Bad human draft', NOW()
        )
      `,
    ).rejects.toThrow(/messages_sender_status_check/);

    // 8c. messages_sender_status_check: approved without approved_at
    await expect(
      prisma.$executeRaw`
        INSERT INTO "messages" (
          "id", "user_id", "conversation_id", "channel_id", "sender", "delivery_status", "body_text", "is_approved", "sent_at", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${thread.id}::uuid, ${channels.whatsapp.id}::uuid,
          'AI'::"MessageSender", 'SENT'::"MessageDeliveryStatus", 'Missing approvedAt', true, NOW(), NOW()
        )
      `,
    ).rejects.toThrow(/messages_sender_status_check/);

    // 9. messages_sent_at_consistency_check: SENT without sent_at
    await expect(
      prisma.$executeRaw`
        INSERT INTO "messages" (
          "id", "user_id", "conversation_id", "channel_id", "sender", "delivery_status", "body_text", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${thread.id}::uuid, ${channels.whatsapp.id}::uuid,
          'HUMAN'::"MessageSender", 'SENT'::"MessageDeliveryStatus", 'Missing sentAt', NOW()
        )
      `,
    ).rejects.toThrow(/messages_sent_at_consistency_check/);
  });

  it('cascades deletion cleanly from MessagingChannel to Conversations and Messages without affecting sibling channels', async () => {
    const channels = await seedChannels(userAId, 'cas');

    const waThread = await prisma.conversation.create({
      data: {
        userId: userAId,
        channelId: channels.whatsapp.id,
        channel: MessagingPlatform.WHATSAPP,
        externalCustomerId: 'cas_wa',
        customerName: 'WA User',
      },
    });

    const fbThread = await prisma.conversation.create({
      data: {
        userId: userAId,
        channelId: channels.messenger.id,
        channel: MessagingPlatform.MESSENGER,
        externalCustomerId: 'cas_fb',
        customerName: 'FB User',
      },
    });

    await prisma.message.createMany({
      data: [
        {
          userId: userAId,
          conversationId: waThread.id,
          channelId: channels.whatsapp.id,
          sender: MessageSender.CUSTOMER,
          deliveryStatus: MessageDeliveryStatus.RECEIVED,
          bodyText: 'WA incoming',
        },
        {
          userId: userAId,
          conversationId: fbThread.id,
          channelId: channels.messenger.id,
          sender: MessageSender.CUSTOMER,
          deliveryStatus: MessageDeliveryStatus.RECEIVED,
          bodyText: 'FB incoming',
        },
      ],
    });

    await prisma.messagingChannel.delete({
      where: { id: channels.whatsapp.id },
    });

    const [waConvCount, waMsgCount, fbConvCount, fbMsgCount] =
      await Promise.all([
        prisma.conversation.count({ where: { id: waThread.id } }),
        prisma.message.count({ where: { conversationId: waThread.id } }),
        prisma.conversation.count({ where: { id: fbThread.id } }),
        prisma.message.count({ where: { conversationId: fbThread.id } }),
      ]);

    expect(waConvCount).toBe(0);
    expect(waMsgCount).toBe(0);
    expect(fbConvCount).toBe(1);
    expect(fbMsgCount).toBe(1);
  });
});
