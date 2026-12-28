import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EncryptionService } from '../src/common/crypto/encryption.service.js';
import { hashSecret } from '../src/common/utils/password.util.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  AiGenerationStatus,
  AiGenerationTaskType,
  AiReplyMode,
  AutomationLogStatus,
  ContentStatus,
  ContentType,
  ConversationStatus,
  KnowledgeCategory,
  KnowledgeIndexStatus,
  MessageDeliveryStatus,
  MessageSender,
  MessagingPlatform,
  Platform,
  Role,
  WebhookEventStatus,
} from '../src/generated/prisma/enums.js';
import {
  cleanTestDatabase,
  ensureTestDatabaseReady,
  resolveTestDatabaseUrl,
} from './helpers/test-db.js';

const testDatabaseUrl = resolveTestDatabaseUrl();
process.env.NODE_ENV = 'test';
process.env.PORT = '3012';
process.env.API_PREFIX = 'api/v1';
process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_ACCESS_SECRET = 'api-phase3-e2e-access-secret-min-32-chars-1';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.REFRESH_TOKEN_SECRET =
  'api-phase3-e2e-refresh-secret-min-32-chars-2';
process.env.REFRESH_TOKEN_EXPIRES_IN = '7d';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.TOKEN_ENCRYPTION_KEY = 'c'.repeat(64);

const { AppModule } = await import('./../src/app.module.js');
const { configureApp } = await import('./../src/app.setup.js');

const SAMPLE_DOC = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Newsroom subscription tiers expand across digital readers.',
        },
      ],
    },
  ],
};

describe('Backend API Phase 3: Knowledge, Messaging Inbox, Automation, AI Runs & Webhooks (HTTP + PostgreSQL)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let encryption: EncryptionService;
  let tokenA: string;
  let tokenB: string;

  beforeAll(async () => {
    await ensureTestDatabaseReady(testDatabaseUrl);

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    await app.listen(0);

    prisma = app.get(PrismaService);
    encryption = app.get(EncryptionService);
    await cleanTestDatabase(prisma);

    const passwordHash = await hashSecret('StrongPass123!@#');
    await Promise.all([
      prisma.user.create({
        data: {
          email: 'api3-a@dailyhorizon.news',
          name: 'Admin A',
          passwordHash,
          role: Role.ADMIN,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          email: 'api3-b@dailyhorizon.news',
          name: 'Admin B',
          passwordHash,
          role: Role.ADMIN,
          isActive: true,
        },
      }),
    ]);

    const loginA = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'api3-a@dailyhorizon.news',
        password: 'StrongPass123!@#',
        rememberMe: false,
      })
      .expect(200);

    const loginB = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'api3-b@dailyhorizon.news',
        password: 'StrongPass123!@#',
        rememberMe: false,
      })
      .expect(200);

    tokenA = (loginA.body as { accessToken: string }).accessToken;
    tokenB = (loginB.body as { accessToken: string }).accessToken;
  });

  beforeEach(async () => {
    await prisma.$transaction(async (tx) => {
      await tx.webhookEventLog.deleteMany();
      await tx.aiGenerationRun.deleteMany();
      await tx.automationLog.deleteMany();
      await tx.message.deleteMany();
      await tx.conversation.deleteMany();
      await tx.knowledgeChunk.deleteMany();
      await tx.knowledgeSource.deleteMany();
      await tx.messagingChannel.deleteMany();
      await tx.publicationMetricSnapshot.deleteMany();
      await tx.publishingJob.deleteMany();
      await tx.notification.deleteMany();
      await tx.workspacePreference.deleteMany();
      await tx.contentMedia.deleteMany();
      await tx.contentVariant.deleteMany();
      await tx.content.updateMany({ data: { currentVersionId: null } });
      await tx.contentVersion.deleteMany();
      await tx.content.deleteMany();
      await tx.mediaAsset.deleteMany();
      await tx.socialAccount.deleteMany();
      await tx.websiteIntegration.deleteMany();
    });
  });

  afterAll(async () => {
    if (prisma) await cleanTestDatabase(prisma);
    if (app) await app.close();
  });

  it('requires authentication across all protected Phase 3 endpoints', async () => {
    const fakeId = randomUUID();
    await request(app.getHttpServer())
      .get('/api/v1/knowledge/sources')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/knowledge/retrieve?q=price')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/messaging/channels')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/messaging/conversations')
      .expect(401);
    await request(app.getHttpServer())
      .post(`/api/v1/messaging/channels/${fakeId}/ingest`)
      .send({})
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/automation/overview')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/automation/logs')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/analytics/messaging/overview')
      .expect(401);
    await request(app.getHttpServer()).get('/api/v1/ai/runs').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/webhooks/events')
      .expect(401);
  });

  it('manages Knowledge Base sources, deterministic chunking/indexing, retrieval, updates, and 404 isolation', async () => {
    // Category CHECK preconditions
    await request(app.getHttpServer())
      .post('/api/v1/knowledge/sources')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        category: KnowledgeCategory.WEBSITE_URL,
        title: 'Help Docs',
        contentText: 'Helpful details.',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/knowledge/sources')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        category: KnowledgeCategory.DOCUMENT,
        title: 'Editorial Policy PDF',
        contentText: 'Editorial independence rules.',
        fileName: 'policy.pdf',
      })
      .expect(400);

    // Valid PRICING source auto-chunks & indexes
    const pricing = await request(app.getHttpServer())
      .post('/api/v1/knowledge/sources')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        category: KnowledgeCategory.PRICING,
        title: 'Subscription Pricing Guide',
        contentText:
          'Our monthly digital subscription costs $9/month with unlimited breaking news access.\n\nAnnual newsroom team passes cost $99/year.',
      })
      .expect(201);

    expect(pricing.body.indexingStatus).toBe(KnowledgeIndexStatus.INDEXED);
    expect(pricing.body.chunksCount).toBe(1);
    expect(pricing.body.chunks).toHaveLength(1);

    const dbChunk = await prisma.knowledgeChunk.findFirstOrThrow({
      where: { sourceId: pricing.body.id },
    });
    expect(dbChunk.embedding).toEqual([]);
    expect(dbChunk.embeddingDimensions).toBeNull();

    // Pending FAQ then manual reindex
    const faq = await request(app.getHttpServer())
      .post('/api/v1/knowledge/sources')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        category: KnowledgeCategory.FAQ,
        title: 'Refund Policy FAQ',
        contentText:
          'Annual plans may request pro-rated refunds within 14 days.',
        autoIndex: false,
      })
      .expect(201);
    expect(faq.body.indexingStatus).toBe(KnowledgeIndexStatus.PENDING);

    const reindexed = await request(app.getHttpServer())
      .post(`/api/v1/knowledge/sources/${faq.body.id}/reindex`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(reindexed.body.indexingStatus).toBe(KnowledgeIndexStatus.INDEXED);
    expect(reindexed.body.chunksCount).toBe(1);

    // Retrieve matches pricing source cleanly
    const matches = await request(app.getHttpServer())
      .get(
        '/api/v1/knowledge/retrieve?q=monthly%20digital%20subscription%20pricing',
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(matches.body[0].sourceId).toBe(pricing.body.id);

    // Update text automatically re-chunks without leaving orphan chunks
    const longText = 'Newsroom subscription details. '.repeat(25);
    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/knowledge/sources/${pricing.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ contentText: longText })
      .expect(200);
    expect(updated.body.chunksCount).toBeGreaterThanOrEqual(2);

    // Cross-user isolation & list validation
    await request(app.getHttpServer())
      .get(`/api/v1/knowledge/sources/${pricing.body.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);
    await request(app.getHttpServer())
      .get('/api/v1/knowledge/sources?isActive=invalidbool')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(400);

    const listRes = await request(app.getHttpServer())
      .get('/api/v1/knowledge/sources?isActive=true&search=Subscription')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(listRes.body.items).toHaveLength(1);
    expect(listRes.body.summary.indexedSources).toBe(2);

    await request(app.getHttpServer())
      .delete(`/api/v1/knowledge/sources/${faq.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(204);
  });

  it('connects encrypted channels and runs full Unified Inbox MANUAL, AUTOMATIC, handover, human reply, and analytics flows', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/knowledge/sources')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        category: KnowledgeCategory.PRICING,
        title: 'Digital Pass Pricing',
        contentText:
          'Digital Pass monthly subscription pricing is $9 per month and includes all breaking alerts.',
      })
      .expect(201);

    // Reject businessHoursEnabled without start/end and invalid timezone -> 400
    await request(app.getHttpServer())
      .post('/api/v1/messaging/channels')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        channel: MessagingPlatform.WHATSAPP,
        displayName: 'Invalid Hours',
        externalAccountId: 'wa_bad_1',
        businessHoursEnabled: true,
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/messaging/channels')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        channel: MessagingPlatform.WHATSAPP,
        displayName: 'Invalid TZ',
        externalAccountId: 'wa_bad_2',
        businessHoursTimezone: 'Mars/Olympus',
      })
      .expect(400);

    // Connect WhatsApp (MANUAL mode) and Messenger (AUTOMATIC mode)
    const waRes = await request(app.getHttpServer())
      .post('/api/v1/messaging/channels')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        channel: MessagingPlatform.WHATSAPP,
        displayName: 'Daily Horizon WhatsApp',
        phoneNumber: '+8801711000000',
        externalAccountId: 'waba_1001',
        accessToken: 'raw_wa_access_secret',
        verifyToken: 'raw_wa_verify_secret',
        isAutomationEnabled: true,
        replyMode: AiReplyMode.MANUAL,
        handoverEnabled: true,
        handoverKeywords: ['urgent', 'refund'],
        confidenceThreshold: 0.5,
      })
      .expect(201);

    expect(waRes.body.hasAccessToken).toBe(true);
    expect(waRes.body.hasVerifyToken).toBe(true);
    expect(JSON.stringify(waRes.body)).not.toContain('raw_wa_access_secret');
    expect(JSON.stringify(waRes.body)).not.toContain('raw_wa_verify_secret');

    const dbWa = await prisma.messagingChannel.findUniqueOrThrow({
      where: { id: waRes.body.id },
    });
    expect(dbWa.encryptedAccessToken).toMatch(/^v1:/);
    expect(encryption.decrypt(dbWa.encryptedVerifyToken!)).toBe(
      'raw_wa_verify_secret',
    );

    const msgRes = await request(app.getHttpServer())
      .post('/api/v1/messaging/channels')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        channel: MessagingPlatform.MESSENGER,
        displayName: 'Daily Horizon Page',
        externalAccountId: 'fb_page_9001',
        accessToken: 'raw_fb_page_secret',
        isAutomationEnabled: true,
        replyMode: AiReplyMode.AUTOMATIC,
        confidenceThreshold: 0.5,
      })
      .expect(201);

    // Duplicate channel externalAccountId -> 409; delete while CONNECTED -> 409
    await request(app.getHttpServer())
      .post('/api/v1/messaging/channels')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        channel: MessagingPlatform.WHATSAPP,
        displayName: 'Dup',
        externalAccountId: 'waba_1001',
      })
      .expect(409);

    await request(app.getHttpServer())
      .delete(`/api/v1/messaging/channels/${waRes.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(409);

    // 1. MANUAL mode inbound WhatsApp message -> creates DRAFT_PENDING grounded in KB + PENDING_APPROVAL log
    const manualIngest = await request(app.getHttpServer())
      .post(`/api/v1/messaging/channels/${waRes.body.id}/ingest`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        externalCustomerId: 'wa_reader_1',
        customerName: 'Nadia Islam',
        customerLocation: 'Dhaka',
        externalMessageId: 'wamid_001',
        bodyText: 'What is your monthly digital pass subscription pricing?',
      })
      .expect(201);

    expect(manualIngest.body.automationOutcome).toBe(
      AutomationLogStatus.PENDING_APPROVAL,
    );
    expect(manualIngest.body.conversation.status).toBe(
      ConversationStatus.PENDING_APPROVAL,
    );
    expect(manualIngest.body.generatedReply.deliveryStatus).toBe(
      MessageDeliveryStatus.DRAFT_PENDING,
    );
    expect(manualIngest.body.generatedReply.bodyText).toContain('Digital Pass');

    // Duplicate externalMessageId rejected -> 409
    await request(app.getHttpServer())
      .post(`/api/v1/messaging/channels/${waRes.body.id}/ingest`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        externalCustomerId: 'wa_reader_1',
        customerName: 'Nadia Islam',
        externalMessageId: 'wamid_001',
        bodyText: 'Duplicate webhook retry',
      })
      .expect(409);

    // Regenerate then Approve with edit -> SENT & increments aiRepliesCount
    const regenRes = await request(app.getHttpServer())
      .post(
        `/api/v1/messaging/conversations/${manualIngest.body.conversation.id}/messages/${manualIngest.body.generatedReply.id}/regenerate`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(regenRes.body.deliveryStatus).toBe(
      MessageDeliveryStatus.DRAFT_PENDING,
    );

    const approvedRes = await request(app.getHttpServer())
      .post(
        `/api/v1/messaging/conversations/${manualIngest.body.conversation.id}/messages/${regenRes.body.id}/approve`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        bodyText: 'Hi Nadia! Monthly digital pass access is $9/month.',
      })
      .expect(200);
    expect(approvedRes.body.deliveryStatus).toBe(MessageDeliveryStatus.SENT);
    expect(approvedRes.body.isEdited).toBe(true);
    expect(approvedRes.body.isApproved).toBe(true);

    // 2. AUTOMATIC mode inbound Messenger message -> auto sends AI SENT reply immediately
    const autoIngest = await request(app.getHttpServer())
      .post(`/api/v1/messaging/channels/${msgRes.body.id}/ingest`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        externalCustomerId: 'fb_reader_2',
        customerName: 'Rafiq Hasan',
        externalMessageId: 'mid_002',
        bodyText: 'Tell me about monthly subscription pricing.',
      })
      .expect(201);

    expect(autoIngest.body.automationOutcome).toBe(
      AutomationLogStatus.AUTO_REPLIED,
    );
    expect(autoIngest.body.generatedReply.sender).toBe(MessageSender.AI);
    expect(autoIngest.body.generatedReply.deliveryStatus).toBe(
      MessageDeliveryStatus.SENT,
    );

    // 3. Handover keyword escalates conversation -> Operator takeover -> Human manual reply
    const escalatedIngest = await request(app.getHttpServer())
      .post(`/api/v1/messaging/channels/${waRes.body.id}/ingest`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        externalCustomerId: 'wa_reader_3',
        customerName: 'Tariq Karim',
        externalMessageId: 'wamid_003',
        bodyText: 'This is urgent, I need a refund for double charge.',
      })
      .expect(201);

    expect(escalatedIngest.body.automationOutcome).toBe(
      AutomationLogStatus.ESCALATED,
    );
    expect(escalatedIngest.body.conversation.status).toBe(
      ConversationStatus.ESCALATED,
    );

    await request(app.getHttpServer())
      .post(
        `/api/v1/messaging/conversations/${escalatedIngest.body.conversation.id}/takeover`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    const humanReply = await request(app.getHttpServer())
      .post(
        `/api/v1/messaging/conversations/${escalatedIngest.body.conversation.id}/replies`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        bodyText: 'Hi Tariq, our billing editor has initiated your refund.',
        pauseAutomation: true,
      })
      .expect(201);
    expect(humanReply.body.sender).toBe(MessageSender.HUMAN);

    // Automation Overview, Logs, and Message Analytics reflect real counts
    const autoOverview = await request(app.getHttpServer())
      .get('/api/v1/automation/overview')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(autoOverview.body.connectedChannels).toBe(2);
    expect(autoOverview.body.totalIncomingMessages).toBe(3);
    expect(autoOverview.body.aiRepliesCount).toBe(2);
    expect(autoOverview.body.humanRepliesCount).toBe(1);

    const logsRes = await request(app.getHttpServer())
      .get('/api/v1/automation/logs?channel=WHATSAPP')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(logsRes.body.items).toHaveLength(2);

    const msgAnalytics = await request(app.getHttpServer())
      .get('/api/v1/analytics/messaging/overview')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(msgAnalytics.body.totalIncomingMessages).toBe(3);
    expect(msgAnalytics.body.totalAiReplies).toBe(2);
    expect(msgAnalytics.body.totalHumanReplies).toBe(1);
    expect(msgAnalytics.body.channelBreakdown).toHaveLength(2);

    // Cross-user isolation -> 404 & empty analytics
    await request(app.getHttpServer())
      .get(
        `/api/v1/messaging/conversations/${manualIngest.body.conversation.id}`,
      )
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);

    const msgAnalyticsB = await request(app.getHttpServer())
      .get('/api/v1/analytics/messaging/overview')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);
    expect(msgAnalyticsB.body.totalIncomingMessages).toBe(0);

    // Disconnect then cleanly delete channel
    await request(app.getHttpServer())
      .post(`/api/v1/messaging/channels/${msgRes.body.id}/disconnect`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    await request(app.getHttpServer())
      .delete(`/api/v1/messaging/channels/${msgRes.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(204);
  });

  it('logs AI telemetry, runs Studio deterministic previews, verifies public Meta webhooks, and manages webhook audit events', async () => {
    const content = await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Digital Pass Launch',
        slug: 'digital-pass-launch',
        contentType: ContentType.ARTICLE,
        status: ContentStatus.READY,
        body: SAMPLE_DOC,
      })
      .expect(201);

    // AI Studio Preview creates run + structured output
    const previewRes = await request(app.getHttpServer())
      .post('/api/v1/ai/studio/preview')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        taskType: AiGenerationTaskType.GENERATE_ARTICLE,
        topic: 'Digital Pass Launch Highlights',
        sourceText: 'The newsroom launches an affordable digital membership.',
        keywords: ['DigitalPass', 'News'],
        contentId: content.body.id,
        sourceVersionId: content.body.currentVersionId,
        targetPlatform: Platform.WEBSITE,
      })
      .expect(200);

    expect(previewRes.body.run.status).toBe(AiGenerationStatus.SUCCEEDED);
    expect(previewRes.body.preview.headline).toBe(
      'Digital Pass Launch Highlights',
    );

    // AI constraint & isolation checks
    await request(app.getHttpServer())
      .post('/api/v1/ai/runs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        taskType: AiGenerationTaskType.SUMMARIZE_NEWS,
        status: AiGenerationStatus.FAILED,
        modelName: 'gemini-2.5-flash',
        errorMessage: ' ',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/ai/runs')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        taskType: AiGenerationTaskType.GENERATE_CAPTIONS,
        status: AiGenerationStatus.SUCCEEDED,
        modelName: 'gemini-2.5-flash',
        contentId: content.body.id,
      })
      .expect(404);

    const aiSummary = await request(app.getHttpServer())
      .get('/api/v1/ai/runs/summary')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(aiSummary.body.totalRuns).toBe(1);
    expect(aiSummary.body.successRate).toBe(100);

    // Connect WhatsApp channel with verify token -> test Public Meta webhook GET + POST
    const waCh = await request(app.getHttpServer())
      .post('/api/v1/messaging/channels')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        channel: MessagingPlatform.WHATSAPP,
        displayName: 'Webhook Desk WA',
        externalAccountId: 'waba_webhook_88',
        verifyToken: 'my_super_verify_secret',
      })
      .expect(201);

    const challengeOk = await request(app.getHttpServer())
      .get(
        '/api/v1/webhooks/meta/whatsapp?hub.mode=subscribe&hub.verify_token=my_super_verify_secret&hub.challenge=challenge_xyz_123',
      )
      .expect(200);
    expect(challengeOk.text).toBe('challenge_xyz_123');

    await request(app.getHttpServer())
      .get(
        '/api/v1/webhooks/meta/whatsapp?hub.mode=subscribe&hub.verify_token=wrong_secret&hub.challenge=challenge_xyz_123',
      )
      .expect(403);

    // Public webhook POST resolves connected channel and deduplicates repeat delivery
    const pubEvt1 = await request(app.getHttpServer())
      .post('/api/v1/webhooks/meta/whatsapp')
      .send({
        externalEventId: 'wamid_pub_01',
        eventType: 'messages',
        externalAccountId: 'waba_webhook_88',
        payload: { entry: [{ id: 'waba_webhook_88' }] },
      })
      .expect(200);
    expect(pubEvt1.body).toEqual({
      accepted: true,
      duplicate: false,
      status: WebhookEventStatus.RECEIVED,
    });

    const pubEvtDup = await request(app.getHttpServer())
      .post('/api/v1/webhooks/meta/whatsapp')
      .send({
        externalEventId: 'wamid_pub_01',
        eventType: 'messages',
        externalAccountId: 'waba_webhook_88',
        payload: { entry: [{ id: 'waba_webhook_88' }] },
      })
      .expect(200);
    expect(pubEvtDup.body.duplicate).toBe(true);

    // Authenticated webhook event list, status transition, and cross-user isolation
    const listEvents = await request(app.getHttpServer())
      .get('/api/v1/webhooks/events')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(listEvents.body.items).toHaveLength(1);
    const evtId = listEvents.body.items[0].id as string;

    const processed = await request(app.getHttpServer())
      .patch(`/api/v1/webhooks/events/${evtId}/status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: WebhookEventStatus.PROCESSED })
      .expect(200);
    expect(processed.body.processedAt).toBeTruthy();

    await request(app.getHttpServer())
      .get(`/api/v1/webhooks/events/${evtId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);

    // Platform mismatch on authenticated webhook creation -> 400
    await request(app.getHttpServer())
      .post('/api/v1/webhooks/events')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        platform: MessagingPlatform.MESSENGER,
        channelId: waCh.body.id,
        externalEventId: 'evt_mismatch',
        eventType: 'messages',
        payload: {},
      })
      .expect(400);
  });
});
