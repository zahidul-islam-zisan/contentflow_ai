import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import {
  ConnectionStatus,
  ContentStatus,
  NotificationTone,
  Platform,
  PublishingStatus,
  PublishingTargetType,
  VariantStatus,
} from '../../generated/prisma/enums.js';
import { EncryptionService } from '../../common/crypto/encryption.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { SocialPublisherService } from '../../integrations/publishers/social-publisher.service.js';
import { WebsitePublisherService } from '../../integrations/publishers/website-publisher.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  CalendarQueryDto,
  CreateBatchPublishingJobsDto,
  CreatePublishingJobDto,
  InitialPublishingMode,
  ListPublishingJobsDto,
  PublishingBatchTargetDto,
  PublishingSortBy,
  UpdatePublishingJobDto,
} from './dto/create-publishing-job.dto.js';
import type {
  CalendarPublishingResponseDto,
  PaginatedPublishingJobsResponseDto,
  PublishingJobResponseDto,
} from './dto/publishing-response.dto.js';

const JOB_INCLUDE = {
  content: {
    select: {
      id: true,
      title: true,
      slug: true,
      contentType: true,
      status: true,
    },
  },
  sourceVersion: {
    select: {
      id: true,
      versionNumber: true,
      title: true,
    },
  },
  contentVariant: {
    select: {
      id: true,
      platform: true,
      status: true,
      title: true,
    },
  },
  socialAccount: {
    select: {
      id: true,
      platform: true,
      displayName: true,
      handle: true,
      status: true,
    },
  },
  websiteIntegration: {
    select: {
      id: true,
      name: true,
      siteUrl: true,
      type: true,
      status: true,
    },
  },
} satisfies Prisma.PublishingJobInclude;

const IMMUTABLE_EDIT_STATUSES = new Set<PublishingStatus>([
  PublishingStatus.PUBLISHING,
  PublishingStatus.PUBLISHED,
  PublishingStatus.CANCELLED,
]);

const CANCELLABLE_STATUSES = new Set<PublishingStatus>([
  PublishingStatus.DRAFT,
  PublishingStatus.SCHEDULED,
  PublishingStatus.QUEUED,
]);

const PUBLISHABLE_STATUSES = new Set<PublishingStatus>([
  PublishingStatus.DRAFT,
  PublishingStatus.SCHEDULED,
  PublishingStatus.QUEUED,
  PublishingStatus.FAILED,
]);

const MAX_PAYLOAD_OVERRIDES_BYTES = 32_768;

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function parseIsoDate(raw: string, label: string): Date {
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`${label} must be a valid ISO-8601 date.`);
  }
  return parsed;
}

function mergePayloadSnapshot(
  base: Record<string, unknown>,
  overrides?: Record<string, unknown>,
): Record<string, unknown> {
  if (!overrides) {
    return base;
  }
  const serialized = JSON.stringify(overrides);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_PAYLOAD_OVERRIDES_BYTES) {
    throw new BadRequestException(
      'payloadOverrides exceeds the 32KB payload limit.',
    );
  }
  return {
    ...base,
    ...overrides,
    contentType: base.contentType,
    versionNumber: base.versionNumber,
    target: base.target,
  };
}

@Injectable()
export class PublishingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    @Optional() private readonly websitePublisher?: WebsitePublisherService,
    @Optional() private readonly socialPublisher?: SocialPublisherService,
    @Optional() private readonly encryptionService?: EncryptionService,
  ) {}

  private isExternalPublishingLive(): boolean {
    return Boolean(
      this.websitePublisher?.isLiveEnabled() ||
        this.socialPublisher?.isLiveEnabled(),
    );
  }

  private async executeExternalPublish(job: {
    id: string;
    contentId: string;
    platform: Platform;
    payloadSnapshot: Prisma.JsonValue;
    socialAccount: {
      displayName: string;
      externalAccountId: string;
      encryptedAccessToken: string | null;
      status: ConnectionStatus;
    } | null;
    websiteIntegration: {
      name: string;
      siteUrl: string;
      type: import('../../generated/prisma/enums.js').WebsiteType;
      wpUsername: string | null;
      authType: import('../../generated/prisma/enums.js').WebsiteAuthType | null;
      apiBaseUrl: string | null;
      publishEndpoint: string | null;
      defaultCategory: string;
      encryptedCredentials: string | null;
      status: ConnectionStatus;
      isPublishingActive: boolean;
    } | null;
  }): Promise<{ externalPostId: string; externalPostUrl: string }> {
    const snapshot = (job.payloadSnapshot as Record<string, unknown> | null) ?? {};
    const slug =
      typeof snapshot.slug === 'string' && snapshot.slug.trim()
        ? snapshot.slug.trim()
        : job.contentId.slice(0, 8);

    if (!this.isExternalPublishingLive()) {
      const externalPostId = `${job.platform.toLowerCase()}_${randomUUID().slice(0, 8)}`;
      const externalPostUrl = job.websiteIntegration
        ? `${job.websiteIntegration.siteUrl.replace(/\/+$/, '')}/${slug}`
        : `https://${job.platform.toLowerCase()}.com/posts/${externalPostId}`;
      return { externalPostId, externalPostUrl };
    }

    if (job.websiteIntegration && this.websitePublisher) {
      const creds =
        job.websiteIntegration.encryptedCredentials && this.encryptionService
          ? this.encryptionService.decryptJson<Record<string, unknown>>(
              job.websiteIntegration.encryptedCredentials,
            )
          : null;
      return this.websitePublisher.publishArticle(
        job.websiteIntegration,
        creds,
        snapshot,
      );
    }

    if (job.socialAccount && this.socialPublisher) {
      if (!job.socialAccount.encryptedAccessToken || !this.encryptionService) {
        throw new Error(
          `Social account "${job.socialAccount.displayName}" is missing an encrypted access token for live publishing.`,
        );
      }
      const accessToken = this.encryptionService.decrypt(
        job.socialAccount.encryptedAccessToken,
      );
      return this.socialPublisher.publishSocialPost({
        platform: job.platform,
        externalAccountId: job.socialAccount.externalAccountId,
        accessToken,
        snapshot,
      });
    }

    throw new Error('Publishing job target could not be resolved.');
  }

  private validateModeAndSchedule(
    mode: InitialPublishingMode,
    scheduledAt?: string | null,
  ): {
    status: PublishingStatus;
    scheduledAt: Date | null;
    queuedAt: Date | null;
  } {
    const parsedSchedule = scheduledAt
      ? parseIsoDate(scheduledAt, 'scheduledAt')
      : null;
    if (mode === InitialPublishingMode.SCHEDULED && !parsedSchedule) {
      throw new BadRequestException(
        'scheduledAt is required when job status is SCHEDULED.',
      );
    }
    if (mode === InitialPublishingMode.QUEUED) {
      return {
        status: PublishingStatus.QUEUED,
        scheduledAt: parsedSchedule,
        queuedAt: new Date(),
      };
    }
    if (mode === InitialPublishingMode.SCHEDULED) {
      return {
        status: PublishingStatus.SCHEDULED,
        scheduledAt: parsedSchedule,
        queuedAt: null,
      };
    }
    return {
      status: PublishingStatus.DRAFT,
      scheduledAt: parsedSchedule,
      queuedAt: null,
    };
  }

  private async resolveOwnedContentAndVersion(
    tx: Prisma.TransactionClient,
    userId: string,
    contentId: string,
    requestedVersionId?: string,
  ) {
    const content = await tx.content.findFirst({
      where: { id: contentId, userId },
    });
    if (!content) {
      throw new NotFoundException('Content not found.');
    }
    if (content.status === ContentStatus.ARCHIVED) {
      throw new BadRequestException(
        'Cannot create publishing jobs for archived content.',
      );
    }

    const versionId = requestedVersionId ?? content.currentVersionId;
    if (!versionId) {
      throw new BadRequestException(
        'Content does not have an active version to publish.',
      );
    }

    const version = await tx.contentVersion.findFirst({
      where: { id: versionId, contentId: content.id },
    });
    if (!version) {
      throw new NotFoundException('Source content version not found.');
    }

    return { content, version };
  }

  private async resolveTargetAndPlatform(
    tx: Prisma.TransactionClient,
    userId: string,
    target: {
      targetType: PublishingTargetType;
      socialAccountId?: string | null;
      websiteIntegrationId?: string | null;
    },
    requireActiveChannel: boolean,
  ): Promise<{
    platform: Platform;
    socialAccountId: string | null;
    websiteIntegrationId: string | null;
    targetMetadata: Record<string, unknown>;
  }> {
    if (target.targetType === PublishingTargetType.SOCIAL_ACCOUNT) {
      if (!target.socialAccountId || target.websiteIntegrationId) {
        throw new BadRequestException(
          'SOCIAL_ACCOUNT jobs require socialAccountId and must omit websiteIntegrationId.',
        );
      }
      const account = await tx.socialAccount.findFirst({
        where: { id: target.socialAccountId, userId },
      });
      if (!account) {
        throw new NotFoundException('Social account not found.');
      }
      if (
        requireActiveChannel &&
        account.status !== ConnectionStatus.CONNECTED
      ) {
        throw new BadRequestException(
          `Social account "${account.displayName}" is not connected.`,
        );
      }
      return {
        platform: account.platform as unknown as Platform,
        socialAccountId: account.id,
        websiteIntegrationId: null,
        targetMetadata: {
          accountName: account.displayName,
          handle: account.handle,
        },
      };
    }

    if (!target.websiteIntegrationId || target.socialAccountId) {
      throw new BadRequestException(
        'WEBSITE_INTEGRATION jobs require websiteIntegrationId and must omit socialAccountId.',
      );
    }
    const website = await tx.websiteIntegration.findFirst({
      where: { id: target.websiteIntegrationId, userId },
    });
    if (!website) {
      throw new NotFoundException('Website integration not found.');
    }
    if (
      requireActiveChannel &&
      (website.status === ConnectionStatus.DISCONNECTED ||
        !website.isPublishingActive)
    ) {
      throw new BadRequestException(
        `Website integration "${website.name}" is disconnected or paused.`,
      );
    }
    return {
      platform: Platform.WEBSITE,
      socialAccountId: null,
      websiteIntegrationId: website.id,
      targetMetadata: {
        websiteName: website.name,
        siteUrl: website.siteUrl,
        defaultCategory: website.defaultCategory,
      },
    };
  }

  private async buildJobCreateData(
    tx: Prisma.TransactionClient,
    userId: string,
    contentId: string,
    version: {
      id: string;
      versionNumber: number;
      title: string;
      slug: string | null;
      category: string | null;
      description: string | null;
      contentType: string;
      body: Prisma.JsonValue;
    },
    targetSpec: PublishingBatchTargetDto,
    lifecycle: {
      status: PublishingStatus;
      scheduledAt: Date | null;
      queuedAt: Date | null;
    },
    maxAttempts: number,
  ): Promise<Prisma.PublishingJobUncheckedCreateInput> {
    const requireActive = lifecycle.status !== PublishingStatus.DRAFT;
    const target = await this.resolveTargetAndPlatform(
      tx,
      userId,
      targetSpec,
      requireActive,
    );

    let variant: {
      id: string;
      title: string | null;
      caption: string | null;
      hashtags: string[];
      body: Prisma.JsonValue;
      platform: Platform;
      status: VariantStatus;
      sourceVersionId: string;
    } | null = null;

    if (targetSpec.contentVariantId) {
      variant = await tx.contentVariant.findFirst({
        where: { id: targetSpec.contentVariantId, contentId },
        select: {
          id: true,
          title: true,
          caption: true,
          hashtags: true,
          body: true,
          platform: true,
          status: true,
          sourceVersionId: true,
        },
      });
      if (!variant) {
        throw new NotFoundException('Content variant not found.');
      }
      if (variant.platform !== target.platform) {
        throw new BadRequestException(
          `Content variant platform (${variant.platform}) does not match target platform (${target.platform}).`,
        );
      }
      if (variant.sourceVersionId !== version.id) {
        throw new BadRequestException(
          'Content variant belongs to a different source version.',
        );
      }
      if (variant.status === VariantStatus.ARCHIVED) {
        throw new BadRequestException(
          'Cannot publish an archived content variant.',
        );
      }
    }

    const baseSnapshot: Record<string, unknown> = {
      contentType: version.contentType,
      versionNumber: version.versionNumber,
      title: variant?.title ?? version.title,
      slug: version.slug,
      category: version.category,
      description: version.description,
      caption: variant?.caption ?? version.description,
      hashtags: variant?.hashtags ?? [],
      body: variant?.body ?? version.body,
      target: target.targetMetadata,
    };
    const payloadSnapshot = mergePayloadSnapshot(
      baseSnapshot,
      targetSpec.payloadOverrides,
    );

    return {
      userId,
      contentId,
      sourceVersionId: version.id,
      contentVariantId: variant?.id ?? null,
      targetType: targetSpec.targetType,
      socialAccountId: target.socialAccountId,
      websiteIntegrationId: target.websiteIntegrationId,
      platform: target.platform,
      status: lifecycle.status,
      scheduledAt: lifecycle.scheduledAt,
      queuedAt: lifecycle.queuedAt,
      maxAttempts,
      idempotencyKey: targetSpec.idempotencyKey ?? null,
      payloadSnapshot: payloadSnapshot as Prisma.InputJsonValue,
    };
  }

  /** Creates a single multi-platform publishing job with frozen payloadSnapshot. */
  async createJob(
    userId: string,
    dto: CreatePublishingJobDto,
  ): Promise<PublishingJobResponseDto> {
    const mode = dto.status ?? InitialPublishingMode.DRAFT;
    const lifecycle = this.validateModeAndSchedule(mode, dto.scheduledAt);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const { content, version } = await this.resolveOwnedContentAndVersion(
          tx,
          userId,
          dto.contentId,
          dto.sourceVersionId,
        );
        const data = await this.buildJobCreateData(
          tx,
          userId,
          content.id,
          version,
          dto,
          lifecycle,
          dto.maxAttempts ?? 3,
        );
        return tx.publishingJob.create({
          data,
          include: JOB_INCLUDE,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A publishing job with this idempotencyKey already exists.',
        );
      }
      throw error;
    }
  }

  /** Creates independent publishing jobs for multiple selected targets in one transaction. */
  async createBatch(
    userId: string,
    dto: CreateBatchPublishingJobsDto,
  ): Promise<PublishingJobResponseDto[]> {
    const mode = dto.status ?? InitialPublishingMode.QUEUED;
    const lifecycle = this.validateModeAndSchedule(mode, dto.scheduledAt);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const { content, version } = await this.resolveOwnedContentAndVersion(
          tx,
          userId,
          dto.contentId,
          dto.sourceVersionId,
        );
        const created: PublishingJobResponseDto[] = [];
        for (const target of dto.targets) {
          const data = await this.buildJobCreateData(
            tx,
            userId,
            content.id,
            version,
            target,
            lifecycle,
            3,
          );
          const row = await tx.publishingJob.create({
            data,
            include: JOB_INCLUDE,
          });
          created.push(row);
        }
        return created;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'One or more targets contain a duplicate idempotencyKey.',
        );
      }
      throw error;
    }
  }

  /** Lists publishing jobs across Queue, Published Posts, and Website Publishing views. */
  async listJobs(
    userId: string,
    query: ListPublishingJobsDto,
  ): Promise<PaginatedPublishingJobsResponseDto> {
    const where: Prisma.PublishingJobWhereInput = {
      userId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.targetType ? { targetType: query.targetType } : {}),
      ...(query.platform ? { platform: query.platform } : {}),
      ...(query.contentId ? { contentId: query.contentId } : {}),
      ...(query.socialAccountId
        ? { socialAccountId: query.socialAccountId }
        : {}),
      ...(query.websiteIntegrationId
        ? { websiteIntegrationId: query.websiteIntegrationId }
        : {}),
      ...(query.search
        ? {
            content: { title: { contains: query.search, mode: 'insensitive' } },
          }
        : {}),
    };

    const orderMap: Record<
      PublishingSortBy,
      Prisma.PublishingJobOrderByWithRelationInput[]
    > = {
      [PublishingSortBy.SCHEDULED_AT]: [
        { scheduledAt: 'asc' },
        { createdAt: 'desc' },
      ],
      [PublishingSortBy.PUBLISHED_AT]: [
        { publishedAt: 'desc' },
        { createdAt: 'desc' },
      ],
      [PublishingSortBy.UPDATED_AT]: [{ updatedAt: 'desc' }, { id: 'desc' }],
      [PublishingSortBy.CREATED_AT]: [{ createdAt: 'desc' }, { id: 'desc' }],
      [PublishingSortBy.LATEST_REACH]: [
        { latestReach: 'desc' },
        { publishedAt: 'desc' },
      ],
    };

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.publishingJob.findMany({
        where,
        include: JOB_INCLUDE,
        orderBy: orderMap[query.sortBy],
        skip,
        take: query.limit,
      }),
      this.prisma.publishingJob.count({ where }),
    ]);

    return {
      items,
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  /** Returns scheduled and published jobs inside a calendar date window. */
  async getCalendar(
    userId: string,
    query: CalendarQueryDto,
  ): Promise<CalendarPublishingResponseDto> {
    const from = parseIsoDate(query.from, 'from');
    const to = parseIsoDate(query.to, 'to');
    if (from.getTime() > to.getTime()) {
      throw new BadRequestException('from date must be before or equal to to.');
    }
    const maxSpanMs = 100 * 24 * 60 * 60 * 1000;
    if (to.getTime() - from.getTime() > maxSpanMs) {
      throw new BadRequestException(
        'Calendar range cannot exceed 100 days per query.',
      );
    }

    const items = await this.prisma.publishingJob.findMany({
      where: {
        userId,
        ...(query.platform ? { platform: query.platform } : {}),
        ...(query.targetType ? { targetType: query.targetType } : {}),
        ...(query.status
          ? { status: query.status }
          : { status: { not: PublishingStatus.CANCELLED } }),
        OR: [
          { scheduledAt: { gte: from, lte: to } },
          { publishedAt: { gte: from, lte: to } },
        ],
      },
      include: JOB_INCLUDE,
      orderBy: [{ scheduledAt: 'asc' }, { publishedAt: 'asc' }],
    });

    return { from, to, items };
  }

  /** Retrieves a single owned publishing job. */
  async findOne(userId: string, id: string): Promise<PublishingJobResponseDto> {
    const job = await this.prisma.publishingJob.findFirst({
      where: { id, userId },
      include: JOB_INCLUDE,
    });
    if (!job) {
      throw new NotFoundException('Publishing job not found.');
    }
    return job;
  }

  /** Updates schedule, status, or frozen payload overrides while job is not published/cancelled. */
  async updateJob(
    userId: string,
    id: string,
    dto: UpdatePublishingJobDto,
  ): Promise<PublishingJobResponseDto> {
    const existing = await this.prisma.publishingJob.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Publishing job not found.');
    }
    if (IMMUTABLE_EDIT_STATUSES.has(existing.status)) {
      throw new ConflictException(
        `Cannot modify a publishing job in ${existing.status} state.`,
      );
    }

    const nextScheduledAt =
      dto.scheduledAt !== undefined
        ? dto.scheduledAt
          ? parseIsoDate(dto.scheduledAt, 'scheduledAt')
          : null
        : existing.scheduledAt;

    const nextStatus: PublishingStatus = dto.status
      ? (dto.status as unknown as PublishingStatus)
      : existing.status;

    if (nextStatus === PublishingStatus.SCHEDULED && !nextScheduledAt) {
      throw new BadRequestException(
        'scheduledAt cannot be null when status is SCHEDULED.',
      );
    }

    const baseSnapshot =
      existing.payloadSnapshot &&
      typeof existing.payloadSnapshot === 'object' &&
      !Array.isArray(existing.payloadSnapshot)
        ? (existing.payloadSnapshot as Record<string, unknown>)
        : {};

    const mergedSnapshot = dto.payloadOverrides
      ? (mergePayloadSnapshot(
          baseSnapshot,
          dto.payloadOverrides,
        ) as Prisma.InputJsonValue)
      : undefined;

    return this.prisma.publishingJob.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        scheduledAt: nextScheduledAt,
        ...(nextStatus === PublishingStatus.QUEUED && !existing.queuedAt
          ? { queuedAt: new Date() }
          : {}),
        ...(mergedSnapshot !== undefined
          ? { payloadSnapshot: mergedSnapshot }
          : {}),
      },
      include: JOB_INCLUDE,
    });
  }

  /** Dispatches a draft/scheduled/queued/failed job (live HTTP when enabled, stub otherwise) without holding DB locks during HTTP. */
  async publishNow(
    userId: string,
    id: string,
  ): Promise<PublishingJobResponseDto> {
    if (!this.isExternalPublishingLive()) {
      const { published, notifyTitle, notifyPlatform } =
        await this.prisma.$transaction(async (tx) => {
          const locked = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM publishing_jobs
            WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
            FOR UPDATE
          `;
          if (locked.length === 0) {
            throw new NotFoundException('Publishing job not found.');
          }

          const existing = await tx.publishingJob.findFirst({
            where: { id, userId },
            include: {
              socialAccount: true,
              websiteIntegration: true,
              content: true,
            },
          });
          if (!existing) {
            throw new NotFoundException('Publishing job not found.');
          }
          if (!PUBLISHABLE_STATUSES.has(existing.status)) {
            throw new ConflictException(
              `Cannot publish job from ${existing.status} state.`,
            );
          }
          if (existing.attemptCount >= existing.maxAttempts) {
            throw new ConflictException(
              'Maximum publish retry attempts have already been reached.',
            );
          }

          if (
            existing.socialAccount &&
            existing.socialAccount.status !== ConnectionStatus.CONNECTED
          ) {
            throw new BadRequestException(
              `Target social account "${existing.socialAccount.displayName}" is not connected.`,
            );
          }
          if (
            existing.websiteIntegration &&
            (existing.websiteIntegration.status !== ConnectionStatus.CONNECTED ||
              !existing.websiteIntegration.isPublishingActive)
          ) {
            throw new BadRequestException(
              `Target website "${existing.websiteIntegration.name}" is disconnected or paused.`,
            );
          }

          const now = new Date();
          const result = await this.executeExternalPublish(existing);

          const updatedJob = await tx.publishingJob.update({
            where: { id: existing.id },
            data: {
              status: PublishingStatus.PUBLISHED,
              publishedAt: now,
              attemptCount: existing.attemptCount + 1,
              errorMessage: null,
              nextRetryAt: null,
              externalPostId: result.externalPostId,
              externalPostUrl: result.externalPostUrl,
            },
            include: JOB_INCLUDE,
          });

          return {
            published: updatedJob,
            notifyTitle: existing.content.title,
            notifyPlatform: existing.platform,
          };
        });

      const prefs = await this.prisma.workspacePreference.findUnique({
        where: { userId },
        select: { notifyPublishSuccess: true },
      });
      if (!prefs || prefs.notifyPublishSuccess) {
        await this.notificationsService.createForUser(userId, {
          category: 'publishing',
          title: `Published to ${notifyPlatform}`,
          detail: `"${notifyTitle}" was published cleanly.`,
          tone: NotificationTone.SUCCESS,
          entityType: 'publishing_job',
          entityId: published.id,
        });
      }

      return published;
    }

    // Live external publishing mode: claim atomically first, release DB lock, then call external HTTP.
    const claimed = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM publishing_jobs
        WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException('Publishing job not found.');
      }

      const existing = await tx.publishingJob.findFirst({
        where: { id, userId },
        include: {
          socialAccount: true,
          websiteIntegration: true,
          content: true,
        },
      });
      if (!existing) {
        throw new NotFoundException('Publishing job not found.');
      }
      if (!PUBLISHABLE_STATUSES.has(existing.status)) {
        throw new ConflictException(
          `Cannot publish job from ${existing.status} state.`,
        );
      }
      if (existing.attemptCount >= existing.maxAttempts) {
        throw new ConflictException(
          'Maximum publish retry attempts have already been reached.',
        );
      }
      if (
        existing.socialAccount &&
        existing.socialAccount.status !== ConnectionStatus.CONNECTED
      ) {
        throw new BadRequestException(
          `Target social account "${existing.socialAccount.displayName}" is not connected.`,
        );
      }
      if (
        existing.websiteIntegration &&
        (existing.websiteIntegration.status !== ConnectionStatus.CONNECTED ||
          !existing.websiteIntegration.isPublishingActive)
      ) {
        throw new BadRequestException(
          `Target website "${existing.websiteIntegration.name}" is disconnected or paused.`,
        );
      }

      await tx.publishingJob.update({
        where: { id: existing.id },
        data: { status: PublishingStatus.PUBLISHING },
      });

      return existing;
    });

    const nextAttempt = claimed.attemptCount + 1;
    try {
      const result = await this.executeExternalPublish(claimed);
      const published = await this.prisma.publishingJob.update({
        where: { id: claimed.id },
        data: {
          status: PublishingStatus.PUBLISHED,
          publishedAt: new Date(),
          attemptCount: nextAttempt,
          errorMessage: null,
          nextRetryAt: null,
          externalPostId: result.externalPostId,
          externalPostUrl: result.externalPostUrl,
        },
        include: JOB_INCLUDE,
      });

      const prefs = await this.prisma.workspacePreference.findUnique({
        where: { userId },
        select: { notifyPublishSuccess: true },
      });
      if (!prefs || prefs.notifyPublishSuccess) {
        await this.notificationsService
          .createForUser(userId, {
            category: 'publishing',
            title: `Published to ${claimed.platform}`,
            detail: `"${claimed.content.title}" was published live.`,
            tone: NotificationTone.SUCCESS,
            entityType: 'publishing_job',
            entityId: published.id,
          })
          .catch(() => undefined);
      }
      return published;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'External publishing failed.';
      const canRetry = nextAttempt < claimed.maxAttempts;
      const backoffMinutes = 5 * Math.pow(2, Math.max(0, nextAttempt - 1));
      const failed = await this.prisma.publishingJob.update({
        where: { id: claimed.id },
        data: {
          status: PublishingStatus.FAILED,
          attemptCount: nextAttempt,
          errorMessage: message.slice(0, 1900),
          nextRetryAt: canRetry
            ? new Date(Date.now() + backoffMinutes * 60_000)
            : null,
        },
        include: JOB_INCLUDE,
      });
      const prefs = await this.prisma.workspacePreference.findUnique({
        where: { userId },
        select: { notifyPublishFailures: true },
      });
      if (!prefs || prefs.notifyPublishFailures) {
        await this.notificationsService
          .createForUser(userId, {
            category: 'publishing',
            title: `Publish failed (${claimed.platform})`,
            detail: `"${claimed.content.title}": ${message.slice(0, 240)}`,
            tone: NotificationTone.DANGER,
            entityType: 'publishing_job',
            entityId: failed.id,
          })
          .catch(() => undefined);
      }
      return failed;
    }
  }

  /** Re-queues a FAILED publishing job when retry attempts remain. */
  async retryJob(
    userId: string,
    id: string,
  ): Promise<PublishingJobResponseDto> {
    const existing = await this.prisma.publishingJob.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Publishing job not found.');
    }
    if (existing.status !== PublishingStatus.FAILED) {
      throw new ConflictException(
        'Only FAILED publishing jobs can be retried.',
      );
    }
    if (existing.attemptCount >= existing.maxAttempts) {
      throw new ConflictException(
        'Cannot retry job: maximum attempts have been exhausted.',
      );
    }

    return this.prisma.publishingJob.update({
      where: { id: existing.id },
      data: {
        status: PublishingStatus.QUEUED,
        queuedAt: new Date(),
        nextRetryAt: null,
        errorMessage: null,
      },
      include: JOB_INCLUDE,
    });
  }

  /** Cancels a DRAFT, SCHEDULED, or QUEUED publishing job without deleting audit history. */
  async cancelJob(
    userId: string,
    id: string,
  ): Promise<PublishingJobResponseDto> {
    const existing = await this.prisma.publishingJob.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Publishing job not found.');
    }
    if (!CANCELLABLE_STATUSES.has(existing.status)) {
      throw new ConflictException(
        `Cannot cancel a publishing job in ${existing.status} state.`,
      );
    }

    return this.prisma.publishingJob.update({
      where: { id: existing.id },
      data: { status: PublishingStatus.CANCELLED },
      include: JOB_INCLUDE,
    });
  }

  /** Deletes un-published draft/cancelled/failed jobs while preserving published audit records. */
  async removeJob(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.publishingJob.findFirst({
      where: { id, userId },
      select: { id: true, status: true },
    });
    if (!existing) {
      throw new NotFoundException('Publishing job not found.');
    }
    if (
      existing.status === PublishingStatus.PUBLISHED ||
      existing.status === PublishingStatus.PUBLISHING
    ) {
      throw new ConflictException(
        `Cannot delete a publishing job in ${existing.status} state.`,
      );
    }

    await this.prisma.publishingJob.delete({ where: { id: existing.id } });
  }

  /**
   * Atomically claims due SCHEDULED jobs (and eligible FAILED retries) using FOR UPDATE SKIP LOCKED
   * so multiple workers never double-publish the same job.
   */
  async processDueScheduledJobs(
    batchSize = 10,
  ): Promise<{ processed: number; published: number; failed: number }> {
    const claimed = await this.prisma.$transaction(async (tx) => {
      const due = await tx.$queryRaw<Array<{ id: string; user_id: string }>>`
        SELECT id, user_id
        FROM publishing_jobs
        WHERE (status = 'SCHEDULED' AND scheduled_at <= NOW())
           OR (status = 'FAILED' AND next_retry_at IS NOT NULL AND next_retry_at <= NOW() AND attempt_count < max_attempts)
        ORDER BY COALESCE(scheduled_at, next_retry_at) ASC
        FOR UPDATE SKIP LOCKED
        LIMIT ${batchSize}
      `;
      if (due.length === 0) return [];

      await tx.publishingJob.updateMany({
        where: { id: { in: due.map((row) => row.id) } },
        data: { status: PublishingStatus.PUBLISHING },
      });
      return due;
    });

    let published = 0;
    let failed = 0;

    for (const row of claimed) {
      const ok = await this.dispatchClaimedJob(row.user_id, row.id);
      if (ok) published += 1;
      else failed += 1;
    }

    return {
      processed: claimed.length,
      published,
      failed,
    };
  }

  private async dispatchClaimedJob(
    userId: string,
    jobId: string,
  ): Promise<boolean> {
    const job = await this.prisma.publishingJob.findFirst({
      where: { id: jobId, userId },
      include: {
        socialAccount: true,
        websiteIntegration: true,
        content: true,
      },
    });
    if (!job || job.status !== PublishingStatus.PUBLISHING) {
      return false;
    }

    const nextAttempt = job.attemptCount + 1;
    let failureReason: string | null = null;

    if (
      job.socialAccount &&
      job.socialAccount.status !== ConnectionStatus.CONNECTED
    ) {
      failureReason = `Target social account "${job.socialAccount.displayName}" is not connected.`;
    } else if (
      job.websiteIntegration &&
      (job.websiteIntegration.status !== ConnectionStatus.CONNECTED ||
        !job.websiteIntegration.isPublishingActive)
    ) {
      failureReason = `Target website "${job.websiteIntegration.name}" is disconnected or paused.`;
    }

    if (failureReason) {
      const canRetry = nextAttempt < job.maxAttempts;
      const backoffMinutes = 5 * Math.pow(2, Math.max(0, nextAttempt - 1));
      const nextRetryAt = canRetry
        ? new Date(Date.now() + backoffMinutes * 60_000)
        : null;

      await this.prisma.publishingJob.update({
        where: { id: job.id },
        data: {
          status: PublishingStatus.FAILED,
          attemptCount: nextAttempt,
          errorMessage: failureReason,
          nextRetryAt,
        },
      });

      const prefs = await this.prisma.workspacePreference.findUnique({
        where: { userId },
        select: { notifyPublishFailures: true },
      });
      if (!prefs || prefs.notifyPublishFailures) {
        await this.notificationsService
          .createForUser(userId, {
            category: 'publishing',
            title: `Scheduled publish failed (${job.platform})`,
            detail: `"${job.content.title}": ${failureReason}`,
            tone: NotificationTone.DANGER,
            entityType: 'publishing_job',
            entityId: job.id,
          })
          .catch(() => undefined);
      }
      return false;
    }

    let externalResult: { externalPostId: string; externalPostUrl: string };
    try {
      externalResult = await this.executeExternalPublish(job);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'External publishing failed.';
      const canRetry = nextAttempt < job.maxAttempts;
      const backoffMinutes = 5 * Math.pow(2, Math.max(0, nextAttempt - 1));
      await this.prisma.publishingJob.update({
        where: { id: job.id },
        data: {
          status: PublishingStatus.FAILED,
          attemptCount: nextAttempt,
          errorMessage: message.slice(0, 1900),
          nextRetryAt: canRetry
            ? new Date(Date.now() + backoffMinutes * 60_000)
            : null,
        },
      });
      const prefs = await this.prisma.workspacePreference.findUnique({
        where: { userId },
        select: { notifyPublishFailures: true },
      });
      if (!prefs || prefs.notifyPublishFailures) {
        await this.notificationsService
          .createForUser(userId, {
            category: 'publishing',
            title: `Scheduled publish failed (${job.platform})`,
            detail: `"${job.content.title}": ${message.slice(0, 240)}`,
            tone: NotificationTone.DANGER,
            entityType: 'publishing_job',
            entityId: job.id,
          })
          .catch(() => undefined);
      }
      return false;
    }

    await this.prisma.publishingJob.update({
      where: { id: job.id },
      data: {
        status: PublishingStatus.PUBLISHED,
        publishedAt: new Date(),
        attemptCount: nextAttempt,
        errorMessage: null,
        nextRetryAt: null,
        externalPostId: externalResult.externalPostId,
        externalPostUrl: externalResult.externalPostUrl,
      },
    });

    const prefs = await this.prisma.workspacePreference.findUnique({
      where: { userId },
      select: { notifyPublishSuccess: true },
    });
    if (!prefs || prefs.notifyPublishSuccess) {
      await this.notificationsService
        .createForUser(userId, {
          category: 'publishing',
          title: `Scheduled post published (${job.platform})`,
          detail: `"${job.content.title}" was published on schedule.`,
          tone: NotificationTone.SUCCESS,
          entityType: 'publishing_job',
          entityId: job.id,
        })
        .catch(() => undefined);
    }

    return true;
  }
}
