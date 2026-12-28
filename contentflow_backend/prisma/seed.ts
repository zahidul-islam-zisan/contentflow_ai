import 'dotenv/config';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import argon2 from 'argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  AiGenerationStatus,
  AiGenerationTaskType,
  AiReplyMode,
  AutomationLogStatus,
  ConnectionStatus,
  ContentStatus,
  ContentType,
  ConversationStatus,
  KnowledgeCategory,
  KnowledgeIndexStatus,
  MessageDeliveryStatus,
  MessageSender,
  MessagingPlatform,
  NotificationTone,
  Platform,
  PrismaClient,
  PublishingStatus,
  PublishingTargetType,
  Role,
  SocialAccountPlatform,
  VariantStatus,
  WebhookEventStatus,
  WebsiteType,
} from '../src/generated/prisma/client.js';

async function promptForAdmin() {
  if (!process.stdin.isTTY) {
    return null;
  }
  const rl = createInterface({ input, output });
  try {
    const email = (await rl.question('Admin email: ')).trim().toLowerCase();
    const name = (await rl.question('Admin name [Workspace Admin]: ')).trim() || 'Workspace Admin';
    const password = (await rl.question('Admin password (min 12 chars): ')).trim();
    return { email, name, password };
  } finally {
    rl.close();
  }
}

async function ensureWorkspacePreference(prisma: PrismaClient, userId: string) {
  return prisma.workspacePreference.upsert({
    where: { userId },
    update: {},
    create: { userId },
    select: {
      id: true,
      userId: true,
      defaultLanguage: true,
      timezone: true,
      aiDefaultMode: true,
      aiConfidenceThreshold: true,
    },
  });
}

async function seedSampleDevData(prisma: PrismaClient, userId: string) {
  const sampleSlug = 'dhaka-metro-evening-service-expansion';
  const existingSample = await prisma.content.findUnique({
    where: { userId_slug: { userId, slug: sampleSlug } },
    select: { id: true },
  });

  if (existingSample) {
    return { created: false, sampleContentId: existingSample.id };
  }

  return prisma.$transaction(async (tx) => {
    const socialAccount = await tx.socialAccount.upsert({
      where: {
        userId_platform_externalAccountId: {
          userId,
          platform: SocialAccountPlatform.FACEBOOK,
          externalAccountId: 'fb_page_dailyhorizon_sample',
        },
      },
      update: {},
      create: {
        userId,
        platform: SocialAccountPlatform.FACEBOOK,
        externalAccountId: 'fb_page_dailyhorizon_sample',
        displayName: 'Daily Horizon News',
        handle: '@dailyhorizonnews',
        followersCount: 128400,
        status: ConnectionStatus.CONNECTED,
        scopes: ['pages_manage_posts', 'pages_read_engagement'],
        connectedAt: new Date(),
      },
    });

    const website = await tx.websiteIntegration.upsert({
      where: {
        userId_siteUrl: {
          userId,
          siteUrl: 'https://dailyhorizon.news',
        },
      },
      update: {},
      create: {
        userId,
        name: 'Daily Horizon Portal',
        siteUrl: 'https://dailyhorizon.news',
        type: WebsiteType.WORDPRESS,
        status: ConnectionStatus.CONNECTED,
        defaultCategory: 'Transport',
        wpUsername: 'editor-bot',
        connectedAt: new Date(),
      },
    });

    const content = await tx.content.create({
      data: {
        userId,
        title: 'Dhaka Metro Rail Extends Evening Service Hours',
        slug: sampleSlug,
        category: 'Transport',
        description: 'Commuters gain extended evening departures starting next month.',
        contentType: ContentType.ARTICLE,
        status: ContentStatus.READY,
      },
    });

    const sampleBody = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Evening service hours are extending across key commuter stations.' }],
        },
      ],
    };

    const version = await tx.contentVersion.create({
      data: {
        contentId: content.id,
        versionNumber: 1,
        title: content.title,
        slug: sampleSlug,
        category: content.category,
        description: content.description,
        contentType: ContentType.ARTICLE,
        body: sampleBody,
      },
    });

    await tx.content.update({
      where: { id: content.id },
      data: { currentVersionId: version.id },
    });

    const fbVariant = await tx.contentVariant.create({
      data: {
        contentId: content.id,
        sourceVersionId: version.id,
        platform: Platform.FACEBOOK,
        status: VariantStatus.READY,
        title: content.title,
        caption: 'Evening metro schedules are expanding for daily commuters in Dhaka.',
        hashtags: ['#DhakaMetro', '#TransportNews'],
        body: sampleBody,
      },
    });

    const job = await tx.publishingJob.create({
      data: {
        userId,
        contentId: content.id,
        sourceVersionId: version.id,
        contentVariantId: fbVariant.id,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: socialAccount.id,
        platform: Platform.FACEBOOK,
        status: PublishingStatus.PUBLISHED,
        publishedAt: new Date(),
        attemptCount: 1,
        idempotencyKey: 'sample-metro-fb-published',
        externalPostId: 'fb_post_sample_1',
        externalPostUrl: 'https://facebook.com/dailyhorizonnews/posts/sample-1',
        payloadSnapshot: { title: fbVariant.title, caption: fbVariant.caption },
        latestReach: 3420,
        latestLikes: 215,
        latestComments: 29,
        latestShares: 44,
        metricsSyncedAt: new Date(),
      },
    });

    await tx.publicationMetricSnapshot.create({
      data: {
        publishingJobId: job.id,
        reach: 3420,
        impressions: 4890,
        likes: 215,
        comments: 29,
        shares: 44,
        clicks: 192,
      },
    });

    await tx.aiGenerationRun.create({
      data: {
        userId,
        contentId: content.id,
        sourceVersionId: version.id,
        taskType: AiGenerationTaskType.GENERATE_ARTICLE,
        status: AiGenerationStatus.SUCCEEDED,
        modelName: 'gemini-2.5-flash',
        language: 'English',
        tone: 'Journalistic',
        promptTokens: 280,
        completionTokens: 590,
        durationMs: 950,
      },
    });

    const kb = await tx.knowledgeSource.create({
      data: {
        userId,
        category: KnowledgeCategory.BUSINESS_INFO,
        title: 'Daily Horizon Support Hours',
        contentText: 'Customer support is open daily 09:00-21:00 GMT+6.',
        indexingStatus: KnowledgeIndexStatus.INDEXED,
        chunksCount: 1,
        indexedAt: new Date(),
      },
    });

    await tx.knowledgeChunk.create({
      data: {
        userId,
        sourceId: kb.id,
        chunkIndex: 0,
        chunkText: kb.contentText,
        tokenCount: 10,
      },
    });

    const waChannel = await tx.messagingChannel.upsert({
      where: {
        userId_channel_externalAccountId: {
          userId,
          channel: MessagingPlatform.WHATSAPP,
          externalAccountId: 'waba_dailyhorizon_sample',
        },
      },
      update: {},
      create: {
        userId,
        channel: MessagingPlatform.WHATSAPP,
        status: ConnectionStatus.CONNECTED,
        isAutomationEnabled: true,
        replyMode: AiReplyMode.AUTOMATIC,
        displayName: 'Daily Horizon Support',
        phoneNumber: '+8801712000482',
        externalAccountId: 'waba_dailyhorizon_sample',
        connectedAt: new Date(),
      },
    });

    const conversation = await tx.conversation.create({
      data: {
        userId,
        channelId: waChannel.id,
        channel: MessagingPlatform.WHATSAPP,
        externalCustomerId: 'wa_sample_reader_1',
        customerName: 'Farhana Rahman',
        customerLocation: 'Dhaka, BD',
        status: ConversationStatus.AI_HANDLED,
        lastMessageAt: new Date(),
        lastCustomerMessageAt: new Date(),
      },
    });

    const inboundMsg = await tx.message.create({
      data: {
        userId,
        conversationId: conversation.id,
        channelId: waChannel.id,
        sender: MessageSender.CUSTOMER,
        deliveryStatus: MessageDeliveryStatus.RECEIVED,
        bodyText: 'What are your customer support hours?',
        externalMessageId: 'wamid.sample.1',
      },
    });

    const replyMsg = await tx.message.create({
      data: {
        userId,
        conversationId: conversation.id,
        channelId: waChannel.id,
        sender: MessageSender.AI,
        deliveryStatus: MessageDeliveryStatus.SENT,
        replyModeUsed: AiReplyMode.AUTOMATIC,
        bodyText: 'Our customer support is open daily from 09:00 to 21:00 (GMT+6).',
        confidenceScore: 0.95,
        retrievedSources: [{ sourceId: kb.id, title: kb.title }],
        sentAt: new Date(),
      },
    });

    await tx.automationLog.create({
      data: {
        userId,
        channelId: waChannel.id,
        conversationId: conversation.id,
        incomingMessageId: inboundMsg.id,
        replyMessageId: replyMsg.id,
        channel: MessagingPlatform.WHATSAPP,
        customerName: conversation.customerName,
        incomingText: inboundMsg.bodyText,
        generatedReplyText: replyMsg.bodyText,
        modeUsed: AiReplyMode.AUTOMATIC,
        status: AutomationLogStatus.AUTO_REPLIED,
        confidenceScore: 0.95,
        retrievedSources: [{ sourceId: kb.id, title: kb.title }],
        responseTimeMs: 310,
      },
    });

    await tx.webhookEventLog.create({
      data: {
        userId,
        channelId: waChannel.id,
        platform: MessagingPlatform.WHATSAPP,
        externalEventId: 'wh_sample_event_1',
        eventType: 'messages',
        status: WebhookEventStatus.PROCESSED,
        payload: { entryId: 'waba_dailyhorizon_sample' },
        processedAt: new Date(),
      },
    });

    await tx.notification.create({
      data: {
        userId,
        category: 'publishing',
        title: 'Sample article published',
        detail: `${content.title} synced cleanly via ${website.name} / ${socialAccount.displayName}.`,
        tone: NotificationTone.SUCCESS,
        entityType: 'publishing_job',
        entityId: job.id,
      },
    });

    return { created: true, sampleContentId: content.id };
  });
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required to run database seed.');
  }

  const withSampleData =
    process.argv.includes('--with-sample-data') ||
    process.env.SEED_SAMPLE_DATA === 'true';

  const ensureDefaultsOnly =
    process.argv.includes('--ensure-defaults') ||
    process.env.SEED_WORKSPACE_DEFAULTS === 'true' ||
    withSampleData;

  let email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  let name = process.env.ADMIN_NAME?.trim() || 'Workspace Admin';
  let password = process.env.ADMIN_PASSWORD;

  if ((!email || !password) && ensureDefaultsOnly) {
    const adapter = new PrismaPg({ connectionString });
    const prisma = new PrismaClient({ adapter });
    try {
      const existingAdmin = await prisma.user.findFirst({
        where: { role: Role.ADMIN },
        select: { id: true, email: true },
      });
      if (!existingAdmin) {
        console.log('No administrator found; skipped default workspace setup.');
        return;
      }
      const pref = await ensureWorkspacePreference(prisma, existingAdmin.id);
      const sampleResult = withSampleData
        ? await seedSampleDevData(prisma, existingAdmin.id)
        : undefined;
      console.log('Ensured workspace defaults for admin:', {
        preference: pref,
        ...(sampleResult ? { sampleResult } : {}),
      });
      return;
    } finally {
      await prisma.$disconnect();
    }
  }

  if (!email || !password) {
    const prompted = await promptForAdmin();
    if (!prompted) {
      console.log(
        'Seed skipped: provide ADMIN_EMAIL and ADMIN_PASSWORD environment variables (or run interactively in a TTY) to provision the initial administrator.',
      );
      return;
    }
    email = prompted.email;
    name = prompted.name;
    password = prompted.password;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Invalid ADMIN_EMAIL format.');
  }
  if (password.length < 12) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters long.');
  }

  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });

  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    const existingAdmin = await prisma.user.findFirst({
      where: { role: Role.ADMIN },
      select: { id: true, email: true },
    });

    if (existingAdmin && existingAdmin.email !== email) {
      throw new Error(
        `Single-admin constraint: administrator (${existingAdmin.email}) is already provisioned.`,
      );
    }

    const admin = await prisma.user.upsert({
      where: { email },
      update: { name, passwordHash, isActive: true },
      create: {
        email,
        name,
        passwordHash,
        role: Role.ADMIN,
        isActive: true,
      },
      select: { id: true, email: true, name: true, role: true, isActive: true, createdAt: true },
    });

    const preference = await ensureWorkspacePreference(prisma, admin.id);
    const sampleResult = withSampleData
      ? await seedSampleDevData(prisma, admin.id)
      : undefined;

    console.log('Provisioned single administrator:', {
      admin,
      workspacePreferenceId: preference.id,
      ...(sampleResult ? { sampleResult } : {}),
    });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Admin provisioning failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
