import { randomUUID } from 'node:crypto';
import { createReadStream, type ReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../../generated/prisma/client.js';
import {
  ContentStatus,
  MediaType,
  VariantStatus,
} from '../../generated/prisma/enums.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { AttachMediaDto } from './dto/attach-media.dto.js';
import type { CreateMediaAssetDto } from './dto/create-media-asset.dto.js';
import type { ListMediaAssetsDto } from './dto/list-media-assets.dto.js';
import type {
  ContentMediaResponseDto,
  MediaAssetResponseDto,
  PaginatedMediaAssetsResponseDto,
} from './dto/media-response.dto.js';
import type { UploadMediaDto } from './dto/upload-media.dto.js';
import {
  ALLOWED_UPLOAD_MIME_TYPES,
  resolveSafeStoragePath,
  SAFE_STORAGE_KEY_REGEX,
  type UploadedBinaryFile,
  validateAndInspectUploadedFile,
} from './local-file-storage.util.js';

@Injectable()
export class MediaService {
  private readonly uploadDir: string;
  private readonly apiPrefix: string;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() configService?: ConfigService,
  ) {
    this.uploadDir =
      configService?.get<string>('uploadDir')?.trim() || 'uploads';
    this.apiPrefix = (
      configService?.get<string>('apiPrefix') ?? 'api/v1'
    ).replace(/^\/+|\/+$/g, '');
  }

  async uploadLocalFile(
    userId: string,
    file: UploadedBinaryFile | undefined,
    dto: UploadMediaDto,
  ): Promise<MediaAssetResponseDto> {
    const inspected = validateAndInspectUploadedFile(file);
    const storageKey = `${randomUUID()}.${inspected.safeExt}`;
    const targetPath = resolveSafeStoragePath(this.uploadDir, storageKey);
    const publicUrl = `/${this.apiPrefix}/media/files/${storageKey}`;

    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, file!.buffer);

    try {
      return await this.prisma.mediaAsset.create({
        data: {
          userId,
          url: publicUrl,
          storageKey,
          fileName: inspected.sanitizedOriginalName,
          mimeType: inspected.mimeType,
          mediaType: inspected.mediaType,
          sizeBytes: file!.buffer.length,
          width: dto.width ?? null,
          height: dto.height ?? null,
          altText: dto.altText ?? null,
          metadata: {
            storageDriver: 'local',
          } as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      await fs.unlink(targetPath).catch(() => undefined);
      throw error;
    }
  }

  async openLocalFile(storageKey: string): Promise<{
    stream: ReadStream;
    mimeType: string;
    dispositionHeader: string;
    sizeBytes: number;
  }> {
    const targetPath = resolveSafeStoragePath(this.uploadDir, storageKey);

    const asset = await this.prisma.mediaAsset.findFirst({
      where: {
        storageKey,
        mimeType: { in: ALLOWED_UPLOAD_MIME_TYPES },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        fileName: true,
        mimeType: true,
        mediaType: true,
      },
    });
    if (!asset) {
      throw new NotFoundException('Media file not found.');
    }

    let stats;
    try {
      stats = await fs.stat(targetPath);
    } catch {
      throw new NotFoundException('Media file not found.');
    }
    if (!stats.isFile()) {
      throw new NotFoundException('Media file not found.');
    }

    const safeDownloadName = asset.fileName
      .replace(/["\r\n\\;]/g, '_')
      .slice(0, 180);
    const dispositionType =
      asset.mediaType === MediaType.DOCUMENT ? 'attachment' : 'inline';

    return {
      stream: createReadStream(targetPath),
      mimeType: asset.mimeType,
      dispositionHeader: `${dispositionType}; filename="${safeDownloadName}"`,
      sizeBytes: stats.size,
    };
  }

  async register(
    userId: string,
    dto: CreateMediaAssetDto,
  ): Promise<MediaAssetResponseDto> {
    return this.prisma.mediaAsset.create({
      data: {
        userId,
        url: dto.url,
        storageKey: dto.storageKey ?? null,
        fileName: dto.fileName,
        mimeType: dto.mimeType,
        mediaType: dto.mediaType,
        sizeBytes: dto.sizeBytes,
        width: dto.width ?? null,
        height: dto.height ?? null,
        altText: dto.altText ?? null,
        metadata: dto.metadata
          ? (dto.metadata as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
    });
  }

  async list(
    userId: string,
    query: ListMediaAssetsDto,
  ): Promise<PaginatedMediaAssetsResponseDto> {
    const where: Prisma.MediaAssetWhereInput = {
      userId,
      ...(query.mediaType ? { mediaType: query.mediaType } : {}),
      ...(query.search
        ? { fileName: { contains: query.search, mode: 'insensitive' } }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.mediaAsset.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.mediaAsset.count({ where }),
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

  async findOne(userId: string, id: string): Promise<MediaAssetResponseDto> {
    const asset = await this.prisma.mediaAsset.findFirst({
      where: { id, userId },
    });
    if (!asset) {
      throw new NotFoundException('Media asset not found.');
    }
    return asset;
  }

  async remove(userId: string, id: string): Promise<void> {
    const asset = await this.prisma.mediaAsset.findFirst({
      where: { id, userId },
      select: { id: true, storageKey: true },
    });
    if (!asset) {
      throw new NotFoundException('Media asset not found.');
    }

    const result = await this.prisma.mediaAsset.deleteMany({
      where: { id, userId },
    });
    if (result.count === 0) {
      throw new NotFoundException('Media asset not found.');
    }

    if (asset.storageKey && SAFE_STORAGE_KEY_REGEX.test(asset.storageKey)) {
      const targetPath = resolveSafeStoragePath(
        this.uploadDir,
        asset.storageKey,
      );
      await fs.unlink(targetPath).catch((err: NodeJS.ErrnoException) => {
        if (err.code !== 'ENOENT') throw err;
      });
    }
  }

  async attachToTarget(
    userId: string,
    contentId: string,
    dto: AttachMediaDto,
  ): Promise<ContentMediaResponseDto> {
    const [asset, content] = await Promise.all([
      this.prisma.mediaAsset.findFirst({
        where: { id: dto.mediaAssetId, userId },
        select: { id: true },
      }),
      this.prisma.content.findFirst({
        where: { id: contentId, userId },
        select: { id: true, status: true },
      }),
    ]);

    if (!asset) {
      throw new NotFoundException('Media asset not found.');
    }
    if (!content) {
      throw new NotFoundException('Content not found.');
    }
    if (content.status === ContentStatus.ARCHIVED) {
      throw new BadRequestException('Cannot attach media to archived content.');
    }

    if (dto.variantId) {
      const variant = await this.prisma.contentVariant.findFirst({
        where: { id: dto.variantId, contentId },
        select: { id: true, status: true },
      });
      if (!variant) {
        throw new NotFoundException('Content variant not found.');
      }
      if (variant.status === VariantStatus.ARCHIVED) {
        throw new BadRequestException(
          'Cannot attach media to an archived variant.',
        );
      }
    }

    try {
      return await this.prisma.contentMedia.create({
        data: {
          mediaAssetId: dto.mediaAssetId,
          contentId: dto.variantId ? null : contentId,
          variantId: dto.variantId ?? null,
          position: dto.position ?? 0,
        },
        include: { mediaAsset: true },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'This media asset is already attached to the target.',
        );
      }
      throw error;
    }
  }

  async listForContent(
    userId: string,
    contentId: string,
    variantId?: string,
  ): Promise<ContentMediaResponseDto[]> {
    const content = await this.prisma.content.findFirst({
      where: { id: contentId, userId },
      select: { id: true },
    });
    if (!content) {
      throw new NotFoundException('Content not found.');
    }

    if (variantId) {
      const variant = await this.prisma.contentVariant.findFirst({
        where: { id: variantId, contentId },
        select: { id: true },
      });
      if (!variant) {
        throw new NotFoundException('Content variant not found.');
      }
    }

    return this.prisma.contentMedia.findMany({
      where: variantId
        ? { variantId }
        : {
            OR: [{ contentId }, { variant: { contentId } }],
          },
      include: { mediaAsset: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async detach(
    userId: string,
    contentId: string,
    mediaLinkId: string,
  ): Promise<void> {
    const content = await this.prisma.content.findFirst({
      where: { id: contentId, userId },
      select: { id: true },
    });
    if (!content) {
      throw new NotFoundException('Content not found.');
    }

    const link = await this.prisma.contentMedia.findFirst({
      where: {
        id: mediaLinkId,
        OR: [{ contentId }, { variant: { contentId } }],
      },
      select: { id: true },
    });
    if (!link) {
      throw new NotFoundException('Media attachment not found.');
    }

    await this.prisma.contentMedia.delete({ where: { id: link.id } });
  }
}
