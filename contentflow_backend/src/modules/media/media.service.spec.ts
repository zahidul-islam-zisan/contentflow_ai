import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '../../generated/prisma/client.js';
import {
  ContentStatus,
  MediaType,
  VariantStatus,
} from '../../generated/prisma/enums.js';
import type { PrismaService } from '../../database/prisma.service.js';
import {
  resolveSafeStoragePath,
  validateAndInspectUploadedFile,
} from './local-file-storage.util.js';
import { MediaService } from './media.service.js';

describe('MediaService (unit, mocked Prisma)', () => {
  let service: MediaService;
  const userId = '00000000-0000-0000-0000-000000000001';
  const assetId = '00000000-0000-0000-0000-000000000010';
  const contentId = '00000000-0000-0000-0000-000000000020';
  const variantId = '00000000-0000-0000-0000-000000000030';
  const linkId = '00000000-0000-0000-0000-000000000040';

  const mockPrisma = {
    mediaAsset: {
      create: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      findFirst: vi.fn(),
      deleteMany: vi.fn(),
    },
    content: {
      findFirst: vi.fn(),
    },
    contentVariant: {
      findFirst: vi.fn(),
    },
    contentMedia: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      delete: vi.fn(),
    },
    $transaction: vi.fn(async (ops: any) => Promise.all(ops)),
  } as unknown as PrismaService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new MediaService(mockPrisma);
  });

  it('registers media asset metadata scoped to the authenticated user', async () => {
    const record = {
      id: assetId,
      userId,
      url: 'https://cdn.example.com/hero.jpg',
      storageKey: 'uploads/hero.jpg',
      fileName: 'hero.jpg',
      mimeType: 'image/jpeg',
      mediaType: MediaType.IMAGE,
      sizeBytes: 12000,
      width: 1200,
      height: 630,
      altText: 'Hero',
      metadata: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    (mockPrisma.mediaAsset.create as any).mockResolvedValue(record);

    const created = await service.register(userId, {
      url: record.url,
      storageKey: record.storageKey,
      fileName: record.fileName,
      mimeType: record.mimeType,
      mediaType: record.mediaType,
      sizeBytes: record.sizeBytes,
      width: 1200,
      height: 630,
      altText: 'Hero',
    });

    expect(created.id).toBe(assetId);
    expect(mockPrisma.mediaAsset.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId }),
      }),
    );
  });

  it('returns 404 when media asset does not belong to user', async () => {
    (mockPrisma.mediaAsset.findFirst as any).mockResolvedValue(null);
    await expect(service.findOne(userId, assetId)).rejects.toThrow(
      NotFoundException,
    );

    (mockPrisma.mediaAsset.deleteMany as any).mockResolvedValue({ count: 0 });
    await expect(service.remove(userId, assetId)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('attaches media to Content (variantId=null) or ContentVariant (contentId=null)', async () => {
    (mockPrisma.mediaAsset.findFirst as any).mockResolvedValue({ id: assetId });
    (mockPrisma.content.findFirst as any).mockResolvedValue({
      id: contentId,
      status: ContentStatus.DRAFT,
    });
    (mockPrisma.contentMedia.create as any).mockResolvedValue({
      id: linkId,
      mediaAssetId: assetId,
      contentId,
      variantId: null,
      position: 0,
      createdAt: new Date(),
      mediaAsset: { id: assetId },
    });

    await service.attachToTarget(userId, contentId, {
      mediaAssetId: assetId,
      position: 0,
    });
    expect(mockPrisma.contentMedia.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          mediaAssetId: assetId,
          contentId,
          variantId: null,
          position: 0,
        },
      }),
    );

    (mockPrisma.contentVariant.findFirst as any).mockResolvedValue({
      id: variantId,
      status: VariantStatus.DRAFT,
    });
    await service.attachToTarget(userId, contentId, {
      mediaAssetId: assetId,
      variantId,
      position: 1,
    });
    expect(mockPrisma.contentMedia.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: {
          mediaAssetId: assetId,
          contentId: null,
          variantId,
          position: 1,
        },
      }),
    );
  });

  it('rejects attaching to archived targets, cross-user assets, or duplicates', async () => {
    (mockPrisma.mediaAsset.findFirst as any).mockResolvedValue(null);
    (mockPrisma.content.findFirst as any).mockResolvedValue({
      id: contentId,
      status: ContentStatus.DRAFT,
    });
    await expect(
      service.attachToTarget(userId, contentId, {
        mediaAssetId: assetId,
        position: 0,
      }),
    ).rejects.toThrow(NotFoundException);

    (mockPrisma.mediaAsset.findFirst as any).mockResolvedValue({ id: assetId });
    (mockPrisma.content.findFirst as any).mockResolvedValue({
      id: contentId,
      status: ContentStatus.ARCHIVED,
    });
    await expect(
      service.attachToTarget(userId, contentId, {
        mediaAssetId: assetId,
        position: 0,
      }),
    ).rejects.toThrow(BadRequestException);

    (mockPrisma.content.findFirst as any).mockResolvedValue({
      id: contentId,
      status: ContentStatus.DRAFT,
    });
    (mockPrisma.contentMedia.create as any).mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: '7.10.1',
      }),
    );
    await expect(
      service.attachToTarget(userId, contentId, {
        mediaAssetId: assetId,
        position: 0,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('detaches ContentMedia association without deleting MediaAsset', async () => {
    (mockPrisma.content.findFirst as any).mockResolvedValue({ id: contentId });
    (mockPrisma.contentMedia.findFirst as any).mockResolvedValue({
      id: linkId,
    });
    (mockPrisma.contentMedia.delete as any).mockResolvedValue({ id: linkId });

    await service.detach(userId, contentId, linkId);

    expect(mockPrisma.contentMedia.delete).toHaveBeenCalledWith({
      where: { id: linkId },
    });
    expect(mockPrisma.mediaAsset.deleteMany).not.toHaveBeenCalled();
  });

  it('validates magic bytes, rejects SVG/spoofed MIME, and writes/cleans local uploaded binaries', async () => {
    const fakeSvg = Buffer.from('<svg onload="alert(1)"></svg>', 'utf8');
    expect(() =>
      validateAndInspectUploadedFile({
        originalname: 'xss.svg',
        mimetype: 'image/svg+xml',
        size: fakeSvg.length,
        buffer: fakeSvg,
      }),
    ).toThrow(BadRequestException);

    // Declared image/png but payload is plain text (MIME spoofing)
    const spoofed = Buffer.from('not really a png', 'utf8');
    expect(() =>
      validateAndInspectUploadedFile({
        originalname: 'evil.png',
        mimetype: 'image/png',
        size: spoofed.length,
        buffer: spoofed,
      }),
    ).toThrow(BadRequestException);

    // Path traversal blocked
    expect(() => resolveSafeStoragePath(os.tmpdir(), '../secrets.txt')).toThrow(
      BadRequestException,
    );

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cf-media-test-'));
    try {
      const config = {
        get: vi.fn((key: string) =>
          key === 'uploadDir'
            ? tempDir
            : key === 'apiPrefix'
              ? 'api/v1'
              : undefined,
        ),
      } as unknown as ConfigService;

      const scopedService = new MediaService(mockPrisma, config);
      const validPng = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
      ]);

      (mockPrisma.mediaAsset.create as any).mockImplementation(
        async ({ data }: any) => ({
          id: assetId,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      );

      const uploaded = await scopedService.uploadLocalFile(
        userId,
        {
          originalname: '../../hero banner.png',
          mimetype: 'image/png',
          size: validPng.length,
          buffer: validPng,
        },
        { altText: 'Newsroom Banner', width: 1200, height: 630 },
      );

      expect(uploaded.mediaType).toBe(MediaType.IMAGE);
      expect(uploaded.fileName).toBe('hero banner.png');
      expect(uploaded.url).toMatch(
        /^\/api\/v1\/media\/files\/[0-9a-f-]+\.png$/,
      );
      expect(uploaded.storageKey).toMatch(/^[0-9a-f-]+\.png$/);

      const diskPath = path.join(tempDir, uploaded.storageKey!);
      const savedBytes = await fs.readFile(diskPath);
      expect(savedBytes.equals(validPng)).toBe(true);

      (mockPrisma.mediaAsset.findFirst as any).mockResolvedValueOnce({
        id: assetId,
        storageKey: uploaded.storageKey,
      });
      (mockPrisma.mediaAsset.deleteMany as any).mockResolvedValueOnce({
        count: 1,
      });

      await scopedService.remove(userId, assetId);
      await expect(fs.stat(diskPath)).rejects.toThrow();
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });
});
