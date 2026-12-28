import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { NotificationTone } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { ListNotificationsDto } from './dto/list-notifications.dto.js';
import type {
  MarkAllNotificationsReadResponseDto,
  NotificationResponseDto,
  PaginatedNotificationsResponseDto,
} from './dto/notification-response.dto.js';

export interface CreateNotificationInput {
  category: string;
  title: string;
  detail: string;
  tone?: NotificationTone;
  entityType?: string | null;
  entityId?: string | null;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Internal helper for publishing and automation modules to emit user notifications. */
  async createForUser(
    userId: string,
    input: CreateNotificationInput,
  ): Promise<NotificationResponseDto> {
    return this.prisma.notification.create({
      data: {
        userId,
        category: input.category,
        title: input.title,
        detail: input.detail,
        tone: input.tone ?? NotificationTone.INFO,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
      },
    });
  }

  /** Lists user-owned notifications with filters plus total unread count. */
  async list(
    userId: string,
    query: ListNotificationsDto,
  ): Promise<PaginatedNotificationsResponseDto> {
    const where: Prisma.NotificationWhereInput = {
      userId,
      ...(query.isRead !== undefined ? { isRead: query.isRead } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.tone ? { tone: query.tone } : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [items, total, unreadCount] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { userId, isRead: false } }),
    ]);

    return {
      items,
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
      unreadCount,
    };
  }

  /** Marks an owned notification read while preserving its existing readAt timestamp. */
  async markRead(userId: string, id: string): Promise<NotificationResponseDto> {
    const existing = await this.prisma.notification.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Notification not found.');
    }
    if (existing.isRead) {
      return existing;
    }

    return this.prisma.notification.update({
      where: { id: existing.id },
      data: { isRead: true, readAt: new Date() },
    });
  }

  /** Marks all unread notifications belonging to the user as read. */
  async markAllRead(
    userId: string,
  ): Promise<MarkAllNotificationsReadResponseDto> {
    const result = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });

    return { updatedCount: result.count };
  }

  /** Deletes an owned notification or throws 404 when missing/cross-user. */
  async remove(userId: string, id: string): Promise<void> {
    const result = await this.prisma.notification.deleteMany({
      where: { id, userId },
    });
    if (result.count === 0) {
      throw new NotFoundException('Notification not found.');
    }
  }
}
