import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import {
  ContentStatus,
  ContentType,
  VariantStatus,
} from '../../generated/prisma/enums.js';
import { PrismaService } from '../../database/prisma.service.js';
import type {
  ContentDetailResponseDto,
  ContentResponseDto,
  ContentVariantResponseDto,
  ContentVersionResponseDto,
  PaginatedContentResponseDto,
} from './dto/content-response.dto.js';
import type { CreateContentDto } from './dto/create-content.dto.js';
import type { CreateContentVariantsDto } from './dto/create-variants.dto.js';
import type { CreateContentVersionDto } from './dto/create-version.dto.js';
import type { ListContentDto } from './dto/list-content.dto.js';
import type { UpdateContentDto } from './dto/update-content.dto.js';
import type {
  ListVariantsDto,
  RegenerateVariantDto,
  UpdateVariantDto,
} from './dto/variant-operations.dto.js';

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(
    ([a], [b]) => a.localeCompare(b),
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`).join(',')}}`;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

const CONTENT_DETAIL_INCLUDE = {
  currentVersion: true,
  variants: { orderBy: { createdAt: 'asc' } },
  mediaLinks: {
    include: { mediaAsset: true },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  },
} satisfies Prisma.ContentInclude;

@Injectable()
export class ContentService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    dto: CreateContentDto,
  ): Promise<ContentDetailResponseDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.content.create({
          data: {
            userId,
            currentVersionId: null,
            title: dto.title,
            slug: dto.slug ?? null,
            category: dto.category ?? null,
            description: dto.description ?? null,
            contentType: dto.contentType,
            status: dto.status ?? ContentStatus.DRAFT,
          },
        });

        const version = await tx.contentVersion.create({
          data: {
            contentId: created.id,
            versionNumber: 1,
            title: created.title,
            slug: created.slug,
            category: created.category,
            description: created.description,
            contentType: created.contentType,
            body: dto.body as Prisma.InputJsonValue,
          },
        });

        return tx.content.update({
          where: { id: created.id },
          data: { currentVersionId: version.id },
          include: CONTENT_DETAIL_INCLUDE,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A content item with this slug already exists.',
        );
      }
      throw error;
    }
  }

  async list(
    userId: string,
    query: ListContentDto,
  ): Promise<PaginatedContentResponseDto> {
    const where: Prisma.ContentWhereInput = {
      userId,
      ...(query.contentType ? { contentType: query.contentType } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? { title: { contains: query.search, mode: 'insensitive' } }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.content.findMany({
        where,
        include: { currentVersion: true },
        orderBy: { updatedAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.content.count({ where }),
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

  async findOne(userId: string, id: string): Promise<ContentDetailResponseDto> {
    const content = await this.prisma.content.findFirst({
      where: { id, userId },
      include: CONTENT_DETAIL_INCLUDE,
    });
    if (!content) {
      throw new NotFoundException('Content not found.');
    }
    return content;
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateContentDto,
  ): Promise<ContentDetailResponseDto> {
    const hasAnyField = Object.values(dto).some((v) => v !== undefined);
    if (!hasAnyField) {
      throw new BadRequestException(
        'At least one field must be provided for update.',
      );
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const content = await this.lockAndLoadContent(tx, userId, id);

        if (content.status === ContentStatus.ARCHIVED) {
          throw new ConflictException(
            'Archived content cannot be updated. Restore it first.',
          );
        }

        const current = content.currentVersion;
        if (!current) {
          throw new ConflictException('Content has no current version.');
        }

        const nextTitle = dto.title ?? current.title;
        const nextSlug = dto.slug !== undefined ? dto.slug : current.slug;
        const nextCategory =
          dto.category !== undefined ? dto.category : current.category;
        const nextDescription =
          dto.description !== undefined ? dto.description : current.description;
        const nextContentType = dto.contentType ?? current.contentType;
        const nextBody = dto.body ?? current.body;

        const versionChanged =
          nextTitle !== current.title ||
          nextSlug !== current.slug ||
          nextCategory !== current.category ||
          nextDescription !== current.description ||
          nextContentType !== current.contentType ||
          canonicalize(nextBody) !== canonicalize(current.body);

        if (!versionChanged) {
          if (dto.status !== undefined && dto.status !== content.status) {
            return tx.content.update({
              where: { id: content.id },
              data: { status: dto.status },
              include: CONTENT_DETAIL_INCLUDE,
            });
          }

          return tx.content.findFirstOrThrow({
            where: { id: content.id, userId },
            include: CONTENT_DETAIL_INCLUDE,
          });
        }

        return this.appendVersionInTx(tx, content.id, {
          title: nextTitle,
          slug: nextSlug,
          category: nextCategory,
          description: nextDescription,
          contentType: nextContentType,
          body: nextBody,
          status: dto.status,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A content item with this slug already exists.',
        );
      }
      throw error;
    }
  }

  async archive(userId: string, id: string): Promise<ContentResponseDto> {
    const existing = await this.prisma.content.findFirst({
      where: { id, userId },
      select: { id: true, status: true },
    });
    if (!existing) {
      throw new NotFoundException('Content not found.');
    }
    if (existing.status === ContentStatus.ARCHIVED) {
      throw new ConflictException('Content is already archived.');
    }

    return this.prisma.content.update({
      where: { id: existing.id },
      data: { status: ContentStatus.ARCHIVED },
      include: { currentVersion: true },
    });
  }

  async restoreContent(
    userId: string,
    id: string,
  ): Promise<ContentResponseDto> {
    const existing = await this.prisma.content.findFirst({
      where: { id, userId },
      select: { id: true, status: true },
    });
    if (!existing) {
      throw new NotFoundException('Content not found.');
    }
    if (existing.status !== ContentStatus.ARCHIVED) {
      throw new ConflictException('Only archived content can be restored.');
    }

    return this.prisma.content.update({
      where: { id: existing.id },
      data: { status: ContentStatus.DRAFT },
      include: { currentVersion: true },
    });
  }

  /* ------------------------------------------------------------------------ */
  /*  Version Management                                                      */
  /* ------------------------------------------------------------------------ */

  async listVersions(
    userId: string,
    contentId: string,
  ): Promise<ContentVersionResponseDto[]> {
    await this.assertContentExists(userId, contentId);

    return this.prisma.contentVersion.findMany({
      where: { contentId },
      orderBy: { versionNumber: 'desc' },
    });
  }

  async findVersion(
    userId: string,
    contentId: string,
    versionId: string,
  ): Promise<ContentVersionResponseDto> {
    await this.assertContentExists(userId, contentId);

    const version = await this.prisma.contentVersion.findFirst({
      where: { id: versionId, contentId },
    });
    if (!version) {
      throw new NotFoundException('Content version not found.');
    }
    return version;
  }

  async createVersion(
    userId: string,
    contentId: string,
    dto: CreateContentVersionDto,
  ): Promise<ContentDetailResponseDto> {
    const hasAnyField = Object.values(dto).some((v) => v !== undefined);
    if (!hasAnyField) {
      throw new BadRequestException(
        'Provide at least one updated field to create a new version.',
      );
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const content = await this.lockAndLoadContent(tx, userId, contentId);

        if (content.status === ContentStatus.ARCHIVED) {
          throw new ConflictException(
            'Cannot create versions for archived content. Restore it first.',
          );
        }

        const current = content.currentVersion;
        if (!current) {
          throw new ConflictException('Content has no current version.');
        }

        return this.appendVersionInTx(tx, content.id, {
          title: dto.title ?? current.title,
          slug: dto.slug !== undefined ? dto.slug : current.slug,
          category:
            dto.category !== undefined ? dto.category : current.category,
          description:
            dto.description !== undefined
              ? dto.description
              : current.description,
          contentType: dto.contentType ?? current.contentType,
          body: dto.body ?? current.body,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A content item with this slug already exists.',
        );
      }
      throw error;
    }
  }

  async restoreVersion(
    userId: string,
    contentId: string,
    versionId: string,
  ): Promise<ContentDetailResponseDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const content = await this.lockAndLoadContent(tx, userId, contentId);

        if (content.status === ContentStatus.ARCHIVED) {
          throw new ConflictException(
            'Cannot restore a version on archived content. Restore the content first.',
          );
        }

        const targetVersion = await tx.contentVersion.findFirst({
          where: { id: versionId, contentId },
        });
        if (!targetVersion) {
          throw new NotFoundException('Content version not found.');
        }

        return this.appendVersionInTx(tx, content.id, {
          title: targetVersion.title,
          slug: targetVersion.slug,
          category: targetVersion.category,
          description: targetVersion.description,
          contentType: targetVersion.contentType,
          body: targetVersion.body,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A content item with this slug already exists.',
        );
      }
      throw error;
    }
  }

  /* ------------------------------------------------------------------------ */
  /*  Variant Management                                                      */
  /* ------------------------------------------------------------------------ */

  async createVariants(
    userId: string,
    contentId: string,
    dto: CreateContentVariantsDto,
  ): Promise<ContentVariantResponseDto[]> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const content = await this.lockAndLoadContent(tx, userId, contentId);

        if (content.status === ContentStatus.ARCHIVED) {
          throw new BadRequestException(
            'Cannot create variants for archived content.',
          );
        }
        if (!content.currentVersionId) {
          throw new ConflictException('Content has no current version.');
        }

        const defaultVersionId = content.currentVersionId;
        const resolved = dto.variants.map((item) => ({
          ...item,
          sourceVersionId: item.sourceVersionId ?? defaultVersionId,
        }));

        // Reject duplicates within the same request
        const seen = new Set<string>();
        for (const item of resolved) {
          const key = `${item.sourceVersionId}:${item.platform}`;
          if (seen.has(key)) {
            throw new ConflictException(
              `Duplicate platform "${item.platform}" for source version "${item.sourceVersionId}" in request.`,
            );
          }
          seen.add(key);
        }

        // Verify all referenced sourceVersionIds belong to this contentId
        const versionIds = [...new Set(resolved.map((r) => r.sourceVersionId))];
        const validVersions = await tx.contentVersion.findMany({
          where: { id: { in: versionIds }, contentId },
          select: { id: true },
        });
        if (validVersions.length !== versionIds.length) {
          throw new NotFoundException(
            'One or more referenced source versions do not belong to this content.',
          );
        }

        const created: ContentVariantResponseDto[] = [];
        for (const item of resolved) {
          const variant = await tx.contentVariant.create({
            data: {
              contentId,
              sourceVersionId: item.sourceVersionId,
              platform: item.platform,
              status: item.status ?? VariantStatus.DRAFT,
              title: item.title ?? null,
              caption: item.caption ?? null,
              hashtags: item.hashtags ?? [],
              body: item.body as Prisma.InputJsonValue,
            },
          });
          created.push(variant);
        }

        return created;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'An active variant already exists for one or more selected platforms on this version.',
        );
      }
      throw error;
    }
  }

  async listVariants(
    userId: string,
    contentId: string,
    query: ListVariantsDto,
  ): Promise<ContentVariantResponseDto[]> {
    await this.assertContentExists(userId, contentId);

    return this.prisma.contentVariant.findMany({
      where: {
        contentId,
        ...(query.platform ? { platform: query.platform } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.sourceVersionId
          ? { sourceVersionId: query.sourceVersionId }
          : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async findVariant(
    userId: string,
    contentId: string,
    variantId: string,
  ): Promise<ContentVariantResponseDto> {
    await this.assertContentExists(userId, contentId);

    const variant = await this.prisma.contentVariant.findFirst({
      where: { id: variantId, contentId },
    });
    if (!variant) {
      throw new NotFoundException('Content variant not found.');
    }
    return variant;
  }

  async updateVariant(
    userId: string,
    contentId: string,
    variantId: string,
    dto: UpdateVariantDto,
  ): Promise<ContentVariantResponseDto> {
    const hasAnyField = Object.values(dto).some((v) => v !== undefined);
    if (!hasAnyField) {
      throw new BadRequestException(
        'At least one field must be provided for update.',
      );
    }

    const content = await this.assertContentExists(userId, contentId);
    if (content.status === ContentStatus.ARCHIVED) {
      throw new ConflictException(
        'Cannot update variants of archived content.',
      );
    }

    const existing = await this.prisma.contentVariant.findFirst({
      where: { id: variantId, contentId },
    });
    if (!existing) {
      throw new NotFoundException('Content variant not found.');
    }
    if (
      existing.status === VariantStatus.ARCHIVED ||
      existing.status === VariantStatus.OUTDATED
    ) {
      throw new ConflictException(
        `Cannot update a variant with status ${existing.status}. Regenerate or archive it instead.`,
      );
    }

    return this.prisma.contentVariant.update({
      where: { id: existing.id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.caption !== undefined ? { caption: dto.caption } : {}),
        ...(dto.hashtags !== undefined ? { hashtags: dto.hashtags } : {}),
        ...(dto.body !== undefined
          ? { body: dto.body as Prisma.InputJsonValue }
          : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
      },
    });
  }

  async archiveVariant(
    userId: string,
    contentId: string,
    variantId: string,
  ): Promise<ContentVariantResponseDto> {
    await this.assertContentExists(userId, contentId);

    const existing = await this.prisma.contentVariant.findFirst({
      where: { id: variantId, contentId },
    });
    if (!existing) {
      throw new NotFoundException('Content variant not found.');
    }
    if (existing.status === VariantStatus.ARCHIVED) {
      throw new ConflictException('Content variant is already archived.');
    }

    return this.prisma.contentVariant.update({
      where: { id: existing.id },
      data: { status: VariantStatus.ARCHIVED },
    });
  }

  async regenerateVariant(
    userId: string,
    contentId: string,
    variantId: string,
    dto: RegenerateVariantDto,
  ): Promise<ContentVariantResponseDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const content = await this.lockAndLoadContent(tx, userId, contentId);

        if (content.status === ContentStatus.ARCHIVED) {
          throw new BadRequestException(
            'Cannot regenerate variants for archived content.',
          );
        }

        const existing = await tx.contentVariant.findFirst({
          where: { id: variantId, contentId },
        });
        if (!existing) {
          throw new NotFoundException('Content variant not found.');
        }
        if (existing.status === VariantStatus.ARCHIVED) {
          throw new ConflictException(
            'Archived variants cannot be regenerated; create a new variant instead.',
          );
        }

        const targetVersionId = dto.sourceVersionId ?? content.currentVersionId;
        if (!targetVersionId) {
          throw new ConflictException('Content has no current version.');
        }

        const version = await tx.contentVersion.findFirst({
          where: { id: targetVersionId, contentId },
          select: { id: true },
        });
        if (!version) {
          throw new NotFoundException(
            'Referenced source version does not belong to this content.',
          );
        }

        // Archive previous variant before inserting its replacement
        await tx.contentVariant.update({
          where: { id: existing.id },
          data: { status: VariantStatus.ARCHIVED },
        });

        return tx.contentVariant.create({
          data: {
            contentId,
            sourceVersionId: targetVersionId,
            platform: existing.platform,
            status: dto.status ?? VariantStatus.DRAFT,
            title: dto.title !== undefined ? dto.title : existing.title,
            caption: dto.caption !== undefined ? dto.caption : existing.caption,
            hashtags: dto.hashtags ?? existing.hashtags,
            body: (dto.body ?? existing.body) as Prisma.InputJsonValue,
          },
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'An active variant already exists for this platform on the target version.',
        );
      }
      throw error;
    }
  }

  /* ------------------------------------------------------------------------ */
  /*  Internal Helpers                                                        */
  /* ------------------------------------------------------------------------ */

  private async assertContentExists(userId: string, contentId: string) {
    const content = await this.prisma.content.findFirst({
      where: { id: contentId, userId },
      select: { id: true, status: true, currentVersionId: true },
    });
    if (!content) {
      throw new NotFoundException('Content not found.');
    }
    return content;
  }

  private async lockAndLoadContent(
    tx: Prisma.TransactionClient,
    userId: string,
    contentId: string,
  ) {
    // Serialize concurrent writers targeting the same Content row
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM contents
      WHERE id = ${contentId}::uuid AND user_id = ${userId}::uuid
      FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new NotFoundException('Content not found.');
    }

    const content = await tx.content.findFirst({
      where: { id: contentId, userId },
      include: { currentVersion: true },
    });
    if (!content) {
      throw new NotFoundException('Content not found.');
    }
    return content;
  }

  private async appendVersionInTx(
    tx: Prisma.TransactionClient,
    contentId: string,
    snapshot: {
      title: string;
      slug: string | null;
      category: string | null;
      description: string | null;
      contentType: ContentType;
      body: unknown;
      status?: ContentStatus;
    },
  ): Promise<ContentDetailResponseDto> {
    const latest = await tx.contentVersion.findFirst({
      where: { contentId },
      orderBy: { versionNumber: 'desc' },
      select: { versionNumber: true },
    });

    const nextVersionNumber = (latest?.versionNumber ?? 0) + 1;

    const newVersion = await tx.contentVersion.create({
      data: {
        contentId,
        versionNumber: nextVersionNumber,
        title: snapshot.title,
        slug: snapshot.slug,
        category: snapshot.category,
        description: snapshot.description,
        contentType: snapshot.contentType,
        body: snapshot.body as Prisma.InputJsonValue,
      },
    });

    await tx.contentVariant.updateMany({
      where: {
        contentId,
        status: { in: [VariantStatus.DRAFT, VariantStatus.READY] },
      },
      data: { status: VariantStatus.OUTDATED },
    });

    return tx.content.update({
      where: { id: contentId },
      data: {
        currentVersionId: newVersion.id,
        title: snapshot.title,
        slug: snapshot.slug,
        category: snapshot.category,
        description: snapshot.description,
        contentType: snapshot.contentType,
        ...(snapshot.status !== undefined ? { status: snapshot.status } : {}),
      },
      include: CONTENT_DETAIL_INCLUDE,
    });
  }
}
