import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashSecret } from '../src/common/utils/password.util.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  AiReplyMode,
  AutomationLogStatus,
  ConnectionStatus,
  ConversationStatus,
  KnowledgeCategory,
  KnowledgeIndexStatus,
  MessageDeliveryStatus,
  MessageSender,
  MessagingPlatform,
  Role,
} from '../src/generated/prisma/enums.js';
import {
  cleanTestDatabase,
  ensureTestDatabaseReady,
  resolveTestDatabaseUrl,
} from './helpers/test-db.js';

const testDatabaseUrl = resolveTestDatabaseUrl();
process.env.NODE_ENV = 'test';
process.env.PORT = '3007';
process.env.API_PREFIX = 'api/v1';
process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_ACCESS_SECRET = 'phase4-e2e-access-secret-min-32-chars-111';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.REFRESH_TOKEN_SECRET = 'phase4-e2e-refresh-secret-min-32-chars-222';
process.env.REFRESH_TOKEN_EXPIRES_IN = '7d';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.TOKEN_ENCRYPTION_KEY = '7'.repeat(64);

const { AppModule } = await import('./../src/app.module.js');

describe('DB Phase 4: Knowledge Base (RAG) & Automation History (PostgreSQL)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let userAId: string;
  let userBId: string;

  beforeAll(async () => {
    await ensureTestDatabaseReady(testDatabaseUrl);
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    prisma = moduleRef.get(PrismaService);
    await moduleRef.init();
  });

  beforeEach(async () => {
    await cleanTestDatabase(prisma);
    const pwHash = await hashSecret('StrongPass123!@#');
    const [a, b] = await Promise.all([
      prisma.user.create({
        data: {
          email: 'rag-a@dailyhorizon.news',
          name: 'Knowledge Owner A',
          passwordHash: pwHash,
          role: Role.ADMIN,
        },
      }),
      prisma.user.create({
        data: {
          email: 'rag-b@dailyhorizon.news',
          name: 'Knowledge Owner B',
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

  async function seedConversationWithMessages(ownerId: string, suffix: string) {
    const channel = await prisma.messagingChannel.create({
      data: {
        userId: ownerId,
        channel: MessagingPlatform.WHATSAPP,
        status: ConnectionStatus.CONNECTED,
        isAutomationEnabled: true,
        replyMode: AiReplyMode.AUTOMATIC,
        displayName: `WA Desk ${suffix}`,
        externalAccountId: `waba_${suffix}`,
      },
    });

    const conversation = await prisma.conversation.create({
      data: {
        userId: ownerId,
        channelId: channel.id,
        channel: MessagingPlatform.WHATSAPP,
        externalCustomerId: `cust_${suffix}`,
        customerName: `Reader ${suffix}`,
        status: ConversationStatus.AI_HANDLED,
      },
    });

    const incoming = await prisma.message.create({
      data: {
        userId: ownerId,
        conversationId: conversation.id,
        channelId: channel.id,
        sender: MessageSender.CUSTOMER,
        deliveryStatus: MessageDeliveryStatus.RECEIVED,
        bodyText: 'What is the refund window for subscriptions?',
      },
    });

    const reply = await prisma.message.create({
      data: {
        userId: ownerId,
        conversationId: conversation.id,
        channelId: channel.id,
        sender: MessageSender.AI,
        deliveryStatus: MessageDeliveryStatus.SENT,
        replyModeUsed: AiReplyMode.AUTOMATIC,
        bodyText: 'Unused subscriptions are eligible for refund within 7 days.',
        confidenceScore: 0.94,
        sentAt: new Date(),
      },
    });

    return { channel, conversation, incoming, reply };
  }

  it('persists KnowledgeSources across categories, KnowledgeChunks with Float[] embeddings, and AutomationLogs', async () => {
    const pdfSource = await prisma.knowledgeSource.create({
      data: {
        userId: userAId,
        category: KnowledgeCategory.DOCUMENT,
        title: 'Advertising Rate Card 2026.pdf',
        contentText: 'Homepage sponsored article package starts at 15,000 BDT.',
        indexingStatus: KnowledgeIndexStatus.INDEXED,
        fileName: 'advertising-rate-card-2026.pdf',
        fileType: 'PDF',
        fileSizeBytes: 124000,
        chunksCount: 2,
        indexedAt: new Date(),
        metadata: { originalPages: 8 },
      },
    });

    await prisma.knowledgeChunk.createMany({
      data: [
        {
          userId: userAId,
          sourceId: pdfSource.id,
          chunkIndex: 0,
          chunkText: 'Sponsored articles include 48-hour homepage placement.',
          tokenCount: 11,
          embedding: [0.125, -0.44, 0.88, 0.05],
          embeddingDimensions: 4,
          embeddingModel: 'text-embedding-004',
        },
        {
          userId: userAId,
          sourceId: pdfSource.id,
          chunkIndex: 1,
          chunkText: 'Print and digital combo options are available.',
          tokenCount: 8,
          embedding: [],
          embeddingDimensions: null,
        },
      ],
    });

    const urlSource = await prisma.knowledgeSource.create({
      data: {
        userId: userAId,
        category: KnowledgeCategory.WEBSITE_URL,
        title: 'Subscription Terms Page',
        contentText: '',
        indexingStatus: KnowledgeIndexStatus.PENDING,
        sourceUrl: 'https://dailyhorizon.news/terms',
      },
    });
    expect(urlSource.indexingStatus).toBe(KnowledgeIndexStatus.PENDING);

    const { channel, conversation, incoming, reply } =
      await seedConversationWithMessages(userAId, 'rag1');

    const log = await prisma.automationLog.create({
      data: {
        userId: userAId,
        channelId: channel.id,
        conversationId: conversation.id,
        incomingMessageId: incoming.id,
        replyMessageId: reply.id,
        channel: MessagingPlatform.WHATSAPP,
        customerName: conversation.customerName,
        incomingText: incoming.bodyText,
        generatedReplyText: reply.bodyText,
        modeUsed: AiReplyMode.AUTOMATIC,
        status: AutomationLogStatus.AUTO_REPLIED,
        confidenceScore: 0.94,
        retrievedSources: [
          {
            sourceId: pdfSource.id,
            title: pdfSource.title,
            score: 0.91,
          },
        ],
        responseTimeMs: 420,
      },
    });

    expect(log.confidenceScore).toBe(0.94);
    expect(log.responseTimeMs).toBe(420);
  });

  it('enforces chunk index uniqueness and cross-user / cross-conversation composite foreign keys', async () => {
    const sourceA = await prisma.knowledgeSource.create({
      data: {
        userId: userAId,
        category: KnowledgeCategory.FAQ,
        title: 'Refund Policy',
        contentText: 'Refunds apply within 7 days.',
        indexingStatus: KnowledgeIndexStatus.INDEXED,
        chunksCount: 1,
        indexedAt: new Date(),
      },
    });

    await prisma.knowledgeChunk.create({
      data: {
        userId: userAId,
        sourceId: sourceA.id,
        chunkIndex: 0,
        chunkText: 'Refunds apply within 7 days.',
        tokenCount: 6,
      },
    });

    // Duplicate (sourceId, chunkIndex) rejected
    await expect(
      prisma.knowledgeChunk.create({
        data: {
          userId: userAId,
          sourceId: sourceA.id,
          chunkIndex: 0,
          chunkText: 'Duplicate index 0',
          tokenCount: 4,
        },
      }),
    ).rejects.toThrow(/knowledge_chunks_source_id_chunk_index_key/);

    // User B cannot attach chunk to User A's KnowledgeSource
    await expect(
      prisma.knowledgeChunk.create({
        data: {
          userId: userBId,
          sourceId: sourceA.id,
          chunkIndex: 1,
          chunkText: 'Cross-tenant chunk',
          tokenCount: 3,
        },
      }),
    ).rejects.toThrow(/knowledge_chunks_source_id_user_id_fkey/);

    const flowA = await seedConversationWithMessages(userAId, 'iso-a');
    const flowB = await seedConversationWithMessages(userBId, 'iso-b');
    const channelA2 = await prisma.messagingChannel.create({
      data: {
        userId: userAId,
        channel: MessagingPlatform.WHATSAPP,
        status: ConnectionStatus.CONNECTED,
        isAutomationEnabled: true,
        replyMode: AiReplyMode.AUTOMATIC,
        displayName: 'WA Desk Second',
        externalAccountId: 'waba_second_a2',
      },
    });
    const convA2 = await prisma.conversation.create({
      data: {
        userId: userAId,
        channelId: flowA.channel.id,
        channel: MessagingPlatform.WHATSAPP,
        externalCustomerId: 'other_cust_a2',
        customerName: 'Other Customer',
      },
    });

    // AutomationLog cannot link User A's conversation to a different WhatsApp channel belonging to User A
    await expect(
      prisma.automationLog.create({
        data: {
          userId: userAId,
          channelId: channelA2.id,
          conversationId: flowA.conversation.id,
          channel: MessagingPlatform.WHATSAPP,
          customerName: 'Channel Mismatch',
          incomingText: 'Hi',
          modeUsed: AiReplyMode.AUTOMATIC,
          status: AutomationLogStatus.AUTO_REPLIED,
        },
      }),
    ).rejects.toThrow(
      /automation_logs_conversation_id_channel_id_user_id_fkey/,
    );

    // AutomationLog cannot link User A's conversation under User B
    await expect(
      prisma.automationLog.create({
        data: {
          userId: userBId,
          channelId: flowA.channel.id,
          conversationId: flowA.conversation.id,
          channel: MessagingPlatform.WHATSAPP,
          customerName: 'Cross Tenant',
          incomingText: 'Hi',
          modeUsed: AiReplyMode.AUTOMATIC,
          status: AutomationLogStatus.AUTO_REPLIED,
        },
      }),
    ).rejects.toThrow(/automation_logs_channel_id_user_id_channel_fkey/);

    // AutomationLog cannot claim MESSENGER for a WHATSAPP channel
    await expect(
      prisma.automationLog.create({
        data: {
          userId: userAId,
          channelId: flowA.channel.id,
          conversationId: flowA.conversation.id,
          channel: MessagingPlatform.MESSENGER,
          customerName: 'Wrong Platform',
          incomingText: 'Hi',
          modeUsed: AiReplyMode.MANUAL,
          status: AutomationLogStatus.PENDING_APPROVAL,
        },
      }),
    ).rejects.toThrow(/automation_logs_channel_id_user_id_channel_fkey/);

    // AutomationLog cannot reference an incomingMessage belonging to another Conversation
    await expect(
      prisma.automationLog.create({
        data: {
          userId: userAId,
          channelId: flowA.channel.id,
          conversationId: convA2.id,
          incomingMessageId: flowA.incoming.id,
          channel: MessagingPlatform.WHATSAPP,
          customerName: 'Cross Conversation',
          incomingText: 'Hi',
          modeUsed: AiReplyMode.AUTOMATIC,
          status: AutomationLogStatus.AUTO_REPLIED,
        },
      }),
    ).rejects.toThrow(
      /automation_logs_incoming_message_id_conversation_id_user_i_fkey/,
    );

    // AutomationLog cannot reference User B's replyMessage inside User A's log
    await expect(
      prisma.automationLog.create({
        data: {
          userId: userAId,
          channelId: flowA.channel.id,
          conversationId: flowA.conversation.id,
          incomingMessageId: flowA.incoming.id,
          replyMessageId: flowB.reply.id,
          channel: MessagingPlatform.WHATSAPP,
          customerName: 'Cross Owner Reply',
          incomingText: 'Hi',
          modeUsed: AiReplyMode.AUTOMATIC,
          status: AutomationLogStatus.AUTO_REPLIED,
        },
      }),
    ).rejects.toThrow(
      /automation_logs_reply_message_id_conversation_id_user_id_fkey/,
    );
  });

  it('enforces all 8 PostgreSQL CHECK constraints directly at the database layer', async () => {
    const validSource = await prisma.knowledgeSource.create({
      data: {
        userId: userAId,
        category: KnowledgeCategory.MANUAL_TEXT,
        title: 'Editorial Contact',
        contentText: 'Email tips@dailyhorizon.news',
        indexingStatus: KnowledgeIndexStatus.PENDING,
      },
    });
    const flow = await seedConversationWithMessages(userAId, 'chk');

    // 1. knowledge_sources_file_size_non_negative_check
    await expect(
      prisma.$executeRaw`
        INSERT INTO "knowledge_sources" (
          "id", "user_id", "category", "title", "content_text", "file_size_bytes", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'MANUAL_TEXT'::"KnowledgeCategory", 'Neg Size', 'Body', -10, NOW()
        )
      `,
    ).rejects.toThrow(/knowledge_sources_file_size_non_negative_check/);

    // 2. knowledge_sources_chunks_count_non_negative_check
    await expect(
      prisma.$executeRaw`
        INSERT INTO "knowledge_sources" (
          "id", "user_id", "category", "title", "content_text", "chunks_count", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'MANUAL_TEXT'::"KnowledgeCategory", 'Neg Chunks', 'Body', -1, NOW()
        )
      `,
    ).rejects.toThrow(/knowledge_sources_chunks_count_non_negative_check/);

    // 3a. knowledge_sources_status_and_category_check: INDEXED requires indexed_at and chunks_count >= 1
    await expect(
      prisma.$executeRaw`
        INSERT INTO "knowledge_sources" (
          "id", "user_id", "category", "title", "content_text", "indexing_status", "chunks_count", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'FAQ'::"KnowledgeCategory", 'Indexed No Chunks', 'Q&A', 'INDEXED'::"KnowledgeIndexStatus", 0, NOW()
        )
      `,
    ).rejects.toThrow(/knowledge_sources_status_and_category_check/);

    // 3b. WEBSITE_URL requires source_url
    await expect(
      prisma.$executeRaw`
        INSERT INTO "knowledge_sources" (
          "id", "user_id", "category", "title", "content_text", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'WEBSITE_URL'::"KnowledgeCategory", 'Missing URL', 'Text', NOW()
        )
      `,
    ).rejects.toThrow(/knowledge_sources_status_and_category_check/);

    // 3c. DOCUMENT requires file_name & file_type
    await expect(
      prisma.$executeRaw`
        INSERT INTO "knowledge_sources" (
          "id", "user_id", "category", "title", "content_text", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'DOCUMENT'::"KnowledgeCategory", 'Missing Doc Meta', 'Text', NOW()
        )
      `,
    ).rejects.toThrow(/knowledge_sources_status_and_category_check/);

    // 4a. knowledge_chunks_index_and_tokens_check (negative chunk_index)
    await expect(
      prisma.$executeRaw`
        INSERT INTO "knowledge_chunks" (
          "id", "user_id", "source_id", "chunk_index", "chunk_text", "token_count"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${validSource.id}::uuid, -1, 'Bad index', 5
        )
      `,
    ).rejects.toThrow(/knowledge_chunks_index_and_tokens_check/);

    // 4b. knowledge_chunks_index_and_tokens_check (negative token_count)
    await expect(
      prisma.$executeRaw`
        INSERT INTO "knowledge_chunks" (
          "id", "user_id", "source_id", "chunk_index", "chunk_text", "token_count"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${validSource.id}::uuid, 10, 'Neg tokens', -5
        )
      `,
    ).rejects.toThrow(/knowledge_chunks_index_and_tokens_check/);

    // 5a. knowledge_chunks_embedding_dimensions_check: non-empty vector with NULL dimensions
    await expect(
      prisma.$executeRaw`
        INSERT INTO "knowledge_chunks" (
          "id", "user_id", "source_id", "chunk_index", "chunk_text", "embedding"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${validSource.id}::uuid, 2, 'No dims', ARRAY[0.1, 0.2]::double precision[]
        )
      `,
    ).rejects.toThrow(/knowledge_chunks_embedding_dimensions_check/);

    // 5b. knowledge_chunks_embedding_dimensions_check: mismatched length
    await expect(
      prisma.$executeRaw`
        INSERT INTO "knowledge_chunks" (
          "id", "user_id", "source_id", "chunk_index", "chunk_text", "embedding", "embedding_dimensions"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${validSource.id}::uuid, 3, 'Mismatch', ARRAY[0.1, 0.2]::double precision[], 4
        )
      `,
    ).rejects.toThrow(/knowledge_chunks_embedding_dimensions_check/);

    // 5c. knowledge_chunks_embedding_dimensions_check: NULL embedding rejected (no 3-valued-logic bypass)
    await expect(
      prisma.$executeRaw`
        INSERT INTO "knowledge_chunks" (
          "id", "user_id", "source_id", "chunk_index", "chunk_text", "embedding", "embedding_dimensions"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${validSource.id}::uuid, 4, 'Null embedding', NULL, 5
        )
      `,
    ).rejects.toThrow(/knowledge_chunks_embedding_dimensions_check/);

    // 6a. automation_logs_confidence_score_check (> 1.0)
    await expect(
      prisma.$executeRaw`
        INSERT INTO "automation_logs" (
          "id", "user_id", "channel_id", "conversation_id", "channel", "customer_name", "incoming_text", "mode_used", "status", "confidence_score", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${flow.channel.id}::uuid, ${flow.conversation.id}::uuid,
          'WHATSAPP'::"MessagingPlatform", 'Reader', 'Question', 'AUTOMATIC'::"AiReplyMode", 'AUTO_REPLIED'::"AutomationLogStatus", 1.3, NOW()
        )
      `,
    ).rejects.toThrow(/automation_logs_confidence_score_check/);

    // 6b. automation_logs_confidence_score_check (< 0.0)
    await expect(
      prisma.$executeRaw`
        INSERT INTO "automation_logs" (
          "id", "user_id", "channel_id", "conversation_id", "channel", "customer_name", "incoming_text", "mode_used", "status", "confidence_score", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${flow.channel.id}::uuid, ${flow.conversation.id}::uuid,
          'WHATSAPP'::"MessagingPlatform", 'Reader', 'Question', 'AUTOMATIC'::"AiReplyMode", 'AUTO_REPLIED'::"AutomationLogStatus", -0.1, NOW()
        )
      `,
    ).rejects.toThrow(/automation_logs_confidence_score_check/);

    // 7. automation_logs_response_time_non_negative_check
    await expect(
      prisma.$executeRaw`
        INSERT INTO "automation_logs" (
          "id", "user_id", "channel_id", "conversation_id", "channel", "customer_name", "incoming_text", "mode_used", "status", "response_time_ms", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${flow.channel.id}::uuid, ${flow.conversation.id}::uuid,
          'WHATSAPP'::"MessagingPlatform", 'Reader', 'Question', 'AUTOMATIC'::"AiReplyMode", 'AUTO_REPLIED'::"AutomationLogStatus", -25, NOW()
        )
      `,
    ).rejects.toThrow(/automation_logs_response_time_non_negative_check/);

    // 8. automation_logs_messages_distinct_check
    await expect(
      prisma.$executeRaw`
        INSERT INTO "automation_logs" (
          "id", "user_id", "channel_id", "conversation_id", "incoming_message_id", "reply_message_id", "channel", "customer_name", "incoming_text", "mode_used", "status", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${flow.channel.id}::uuid, ${flow.conversation.id}::uuid,
          ${flow.incoming.id}::uuid, ${flow.incoming.id}::uuid,
          'WHATSAPP'::"MessagingPlatform", 'Reader', 'Question', 'AUTOMATIC'::"AiReplyMode", 'AUTO_REPLIED'::"AutomationLogStatus", NOW()
        )
      `,
    ).rejects.toThrow(/automation_logs_messages_distinct_check/);
  });

  it('cascades KnowledgeSource chunks, protects referenced Messages on direct delete, and cascades Conversation with AutomationLogs', async () => {
    const source = await prisma.knowledgeSource.create({
      data: {
        userId: userAId,
        category: KnowledgeCategory.BUSINESS_INFO,
        title: 'Office Address',
        contentText: 'Bashundhara Tower, Panthapath, Dhaka',
        indexingStatus: KnowledgeIndexStatus.INDEXED,
        chunksCount: 1,
        indexedAt: new Date(),
      },
    });
    await prisma.knowledgeChunk.create({
      data: {
        userId: userAId,
        sourceId: source.id,
        chunkIndex: 0,
        chunkText: 'Bashundhara Tower, Panthapath, Dhaka',
        tokenCount: 5,
      },
    });

    await prisma.knowledgeSource.delete({ where: { id: source.id } });
    expect(
      await prisma.knowledgeChunk.count({ where: { sourceId: source.id } }),
    ).toBe(0);

    const flow = await seedConversationWithMessages(userAId, 'cas');
    await prisma.automationLog.create({
      data: {
        userId: userAId,
        channelId: flow.channel.id,
        conversationId: flow.conversation.id,
        incomingMessageId: flow.incoming.id,
        replyMessageId: flow.reply.id,
        channel: MessagingPlatform.WHATSAPP,
        customerName: flow.conversation.customerName,
        incomingText: flow.incoming.bodyText,
        generatedReplyText: flow.reply.bodyText,
        modeUsed: AiReplyMode.AUTOMATIC,
        status: AutomationLogStatus.AUTO_REPLIED,
      },
    });

    // Direct deletion of Message referenced by an AutomationLog is blocked by NoAction FK
    await expect(
      prisma.message.delete({ where: { id: flow.incoming.id } }),
    ).rejects.toThrow(
      /automation_logs_incoming_message_id_conversation_id_user_i_fkey/,
    );

    // Deleting the parent Conversation cascades both Messages and AutomationLogs cleanly
    await prisma.conversation.delete({ where: { id: flow.conversation.id } });
    const [remainingLogs, remainingMessages] = await Promise.all([
      prisma.automationLog.count({
        where: { conversationId: flow.conversation.id },
      }),
      prisma.message.count({
        where: { conversationId: flow.conversation.id },
      }),
    ]);
    expect(remainingLogs).toBe(0);
    expect(remainingMessages).toBe(0);
  });
});
