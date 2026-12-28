import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '../../generated/prisma/client.js';
import {
  ContentStatus,
  ContentType,
  Platform,
  VariantStatus,
} from '../../generated/prisma/enums.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { ContentService } from './content.service.js';

describe('ContentService (unit, mocked Prisma)', () => {
  let service: ContentService;
  const userId = '00000000-0000-0000-0000-000000000001';
  const contentId = '00000000-0000-0000-0000-000000000020';
  const v1Id = '00000000-0000-0000-0000-000000000021';
  const v2Id = '00000000-0000-0000-0000-000000000022';
  const variantId = '00000000-0000-0000-0000-000000000031';

  const doc1 = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Initial body' }] },
    ],
  };
  const doc2 = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Revised body' }] },
    ],
  };

  const mockTx: any = {
    $queryRaw: vi.fn(),
    content: {
      create: vi.fn(),
      update: vi.fn(),
      findFirst: vi.fn(),
      findFirstOrThrow: vi.fn(),
    },
    contentVersion: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    contentVariant: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
  };

  const mockPrisma = {
    content: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
    },
    contentVersion: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    contentVariant: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(async (arg: any) =>
      typeof arg === 'function' ? arg(mockTx) : Promise.all(arg),
    ),
  } as unknown as PrismaService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ContentService(mockPrisma);
  });

  it('creates Content, automatic Version 1, and links currentVersionId transactionally', async () => {
    mockTx.content.create.mockResolvedValue({
      id: contentId,
      userId,
      title: 'Metro Extension',
      slug: 'metro-extension',
      category: 'Transport',
      description: 'Summary',
      contentType: ContentType.ARTICLE,
      status: ContentStatus.DRAFT,
    });
    mockTx.contentVersion.create.mockResolvedValue({
      id: v1Id,
      versionNumber: 1,
    });
    mockTx.content.update.mockResolvedValue({
      id: contentId,
      currentVersionId: v1Id,
      currentVersion: { id: v1Id, versionNumber: 1, body: doc1 },
      variants: [],
      mediaLinks: [],
    });

    const res = await service.create(userId, {
      title: 'Metro Extension',
      slug: 'metro-extension',
      category: 'Transport',
      description: 'Summary',
      contentType: ContentType.ARTICLE,
      body: doc1,
    });

    expect(res.currentVersionId).toBe(v1Id);
    expect(mockTx.contentVersion.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ contentId, versionNumber: 1 }),
      }),
    );
    expect(mockTx.content.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: contentId },
        data: { currentVersionId: v1Id },
      }),
    );
  });

  it('maps slug conflict on create to ConflictException', async () => {
    mockTx.content.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup slug', {
        code: 'P2002',
        clientVersion: '7.10.1',
      }),
    );

    await expect(
      service.create(userId, {
        title: 'Dup',
        slug: 'dup',
        contentType: ContentType.ARTICLE,
        body: doc1,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('status-only PATCH does not create a new version or outdate variants', async () => {
    mockTx.$queryRaw.mockResolvedValue([{ id: contentId }]);
    mockTx.content.findFirst.mockResolvedValue({
      id: contentId,
      userId,
      status: ContentStatus.DRAFT,
      currentVersionId: v1Id,
      currentVersion: {
        id: v1Id,
        versionNumber: 1,
        title: 'Metro Extension',
        slug: 'metro-extension',
        category: 'Transport',
        description: null,
        contentType: ContentType.ARTICLE,
        body: doc1,
      },
    });
    mockTx.content.update.mockResolvedValue({
      id: contentId,
      status: ContentStatus.READY,
      currentVersionId: v1Id,
    });

    const res = await service.update(userId, contentId, {
      status: ContentStatus.READY,
    });

    expect(res.status).toBe(ContentStatus.READY);
    expect(mockTx.contentVersion.create).not.toHaveBeenCalled();
    expect(mockTx.contentVariant.updateMany).not.toHaveBeenCalled();
  });

  it('versioned PATCH locks row, creates new immutable version, and marks active variants OUTDATED', async () => {
    mockTx.$queryRaw.mockResolvedValue([{ id: contentId }]);
    mockTx.content.findFirst.mockResolvedValue({
      id: contentId,
      userId,
      status: ContentStatus.READY,
      currentVersionId: v1Id,
      currentVersion: {
        id: v1Id,
        versionNumber: 1,
        title: 'Metro Extension',
        slug: 'metro-extension',
        category: 'Transport',
        description: null,
        contentType: ContentType.ARTICLE,
        body: doc1,
      },
    });
    mockTx.contentVersion.findFirst.mockResolvedValue({ versionNumber: 1 });
    mockTx.contentVersion.create.mockResolvedValue({
      id: v2Id,
      versionNumber: 2,
    });
    mockTx.content.update.mockResolvedValue({
      id: contentId,
      currentVersionId: v2Id,
      currentVersion: { id: v2Id, versionNumber: 2, body: doc2 },
    });

    const res = await service.update(userId, contentId, { body: doc2 });

    expect(mockTx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(mockTx.contentVersion.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ contentId, versionNumber: 2 }),
      }),
    );
    expect(mockTx.contentVariant.updateMany).toHaveBeenCalledWith({
      where: {
        contentId,
        status: { in: [VariantStatus.DRAFT, VariantStatus.READY] },
      },
      data: { status: VariantStatus.OUTDATED },
    });
    expect(res.currentVersionId).toBe(v2Id);
  });

  it('restores an older version by creating a new version snapshot without mutating the old one', async () => {
    mockTx.$queryRaw.mockResolvedValue([{ id: contentId }]);
    mockTx.content.findFirst.mockResolvedValue({
      id: contentId,
      userId,
      status: ContentStatus.DRAFT,
      currentVersionId: v2Id,
    });
    mockTx.contentVersion.findFirst
      .mockResolvedValueOnce({
        id: v1Id,
        contentId,
        versionNumber: 1,
        title: 'Original Title',
        slug: 'orig',
        category: 'News',
        description: 'v1 desc',
        contentType: ContentType.ARTICLE,
        body: doc1,
      })
      .mockResolvedValueOnce({ versionNumber: 2 });
    mockTx.contentVersion.create.mockResolvedValue({
      id: '00000000-0000-0000-0000-000000000023',
      versionNumber: 3,
    });
    mockTx.content.update.mockResolvedValue({
      id: contentId,
      currentVersionId: '00000000-0000-0000-0000-000000000023',
    });

    await service.restoreVersion(userId, contentId, v1Id);

    expect(mockTx.contentVersion.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          contentId,
          versionNumber: 3,
          title: 'Original Title',
          body: doc1,
        }),
      }),
    );
    expect(mockTx.contentVariant.updateMany).toHaveBeenCalled();
  });

  it('enforces archive and restore status transitions and cross-user 404s', async () => {
    (mockPrisma.content.findFirst as any).mockResolvedValue(null);
    await expect(service.findOne(userId, contentId)).rejects.toThrow(
      NotFoundException,
    );

    (mockPrisma.content.findFirst as any).mockResolvedValue({
      id: contentId,
      status: ContentStatus.ARCHIVED,
    });
    await expect(service.archive(userId, contentId)).rejects.toThrow(
      ConflictException,
    );

    (mockPrisma.content.findFirst as any).mockResolvedValue({
      id: contentId,
      status: ContentStatus.DRAFT,
    });
    await expect(service.restoreContent(userId, contentId)).rejects.toThrow(
      ConflictException,
    );
  });

  it('creates variants only for selected platforms and prevents duplicate requests', async () => {
    mockTx.$queryRaw.mockResolvedValue([{ id: contentId }]);
    mockTx.content.findFirst.mockResolvedValue({
      id: contentId,
      userId,
      status: ContentStatus.DRAFT,
      currentVersionId: v1Id,
    });

    await expect(
      service.createVariants(userId, contentId, {
        variants: [
          { platform: Platform.FACEBOOK, body: doc1 },
          { platform: Platform.FACEBOOK, body: doc2 },
        ],
      }),
    ).rejects.toThrow(ConflictException);

    mockTx.contentVersion.findMany.mockResolvedValue([{ id: v1Id }]);
    mockTx.contentVariant.create.mockResolvedValue({
      id: variantId,
      platform: Platform.FACEBOOK,
      sourceVersionId: v1Id,
      status: VariantStatus.DRAFT,
    });

    const created = await service.createVariants(userId, contentId, {
      variants: [{ platform: Platform.FACEBOOK, body: doc1 }],
    });
    expect(created).toHaveLength(1);
    expect(mockTx.contentVariant.create).toHaveBeenCalledTimes(1);
  });

  it('archives previous variant before creating replacement during regeneration', async () => {
    mockTx.$queryRaw.mockResolvedValue([{ id: contentId }]);
    mockTx.content.findFirst.mockResolvedValue({
      id: contentId,
      userId,
      status: ContentStatus.DRAFT,
      currentVersionId: v2Id,
    });
    mockTx.contentVariant.findFirst.mockResolvedValue({
      id: variantId,
      contentId,
      sourceVersionId: v1Id,
      platform: Platform.LINKEDIN,
      status: VariantStatus.OUTDATED,
      title: 'Old',
      caption: 'Cap',
      hashtags: ['#News'],
      body: doc1,
    });
    mockTx.contentVersion.findFirst.mockResolvedValue({ id: v2Id });
    mockTx.contentVariant.update.mockResolvedValue({
      id: variantId,
      status: VariantStatus.ARCHIVED,
    });
    mockTx.contentVariant.create.mockResolvedValue({
      id: '00000000-0000-0000-0000-000000000032',
      sourceVersionId: v2Id,
      platform: Platform.LINKEDIN,
      status: VariantStatus.DRAFT,
    });

    const replaced = await service.regenerateVariant(
      userId,
      contentId,
      variantId,
      {
        body: doc2,
      },
    );

    expect(mockTx.contentVariant.update).toHaveBeenCalledWith({
      where: { id: variantId },
      data: { status: VariantStatus.ARCHIVED },
    });
    expect(replaced.sourceVersionId).toBe(v2Id);
  });

  it('rejects editing OUTDATED variants or empty PATCH payloads', async () => {
    await expect(service.update(userId, contentId, {})).rejects.toThrow(
      BadRequestException,
    );

    (mockPrisma.content.findFirst as any).mockResolvedValue({
      id: contentId,
      status: ContentStatus.DRAFT,
      currentVersionId: v1Id,
    });
    (mockPrisma.contentVariant.findFirst as any).mockResolvedValue({
      id: variantId,
      status: VariantStatus.OUTDATED,
    });

    await expect(
      service.updateVariant(userId, contentId, variantId, { caption: 'Edit' }),
    ).rejects.toThrow(ConflictException);
  });
});
