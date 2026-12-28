import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../database/prisma.service.js';
import { NotificationTone } from '../../generated/prisma/enums.js';
import { NotificationsService } from './notifications.service.js';

describe('NotificationsService (unit, mocked Prisma)', () => {
  let service: NotificationsService;
  const userId = '00000000-0000-0000-0000-000000000001';
  const notifId = '00000000-0000-0000-0000-000000000077';

  const mockPrisma = {
    notification: {
      create: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(async (ops: any) => Promise.all(ops)),
  } as unknown as PrismaService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new NotificationsService(mockPrisma);
  });

  it('lists paginated notifications with filters and unreadCount', async () => {
    const row = {
      id: notifId,
      userId,
      category: 'publishing',
      title: 'Post published',
      detail: 'Facebook post is live.',
      tone: NotificationTone.SUCCESS,
      isRead: false,
      readAt: null,
      entityType: 'publishing_job',
      entityId: null,
      createdAt: new Date(),
    };
    (mockPrisma.notification.findMany as any).mockResolvedValue([row]);
    (mockPrisma.notification.count as any)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(3);

    const res = await service.list(userId, {
      page: 1,
      limit: 10,
      isRead: false,
      category: 'publishing',
      tone: NotificationTone.SUCCESS,
    });

    expect(res.items).toHaveLength(1);
    expect(res.meta.total).toBe(1);
    expect(res.unreadCount).toBe(3);
    expect(mockPrisma.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId,
          isRead: false,
          category: 'publishing',
          tone: NotificationTone.SUCCESS,
        },
        skip: 0,
        take: 10,
      }),
    );
  });

  it('marks notification read with readAt and stays idempotent if already read', async () => {
    const existingReadAt = new Date('2026-12-10T10:00:00.000Z');
    const unreadRow = {
      id: notifId,
      userId,
      category: 'automation',
      title: 'Pending approval',
      detail: 'Reply needs review.',
      tone: NotificationTone.WARNING,
      isRead: false,
      readAt: null,
      entityType: null,
      entityId: null,
      createdAt: new Date(),
    };
    (mockPrisma.notification.findFirst as any).mockResolvedValueOnce(unreadRow);
    (mockPrisma.notification.update as any).mockResolvedValueOnce({
      ...unreadRow,
      isRead: true,
      readAt: existingReadAt,
    });

    const first = await service.markRead(userId, notifId);
    expect(first.isRead).toBe(true);
    expect(first.readAt).toBe(existingReadAt);

    (mockPrisma.notification.findFirst as any).mockResolvedValueOnce({
      ...unreadRow,
      isRead: true,
      readAt: existingReadAt,
    });
    const second = await service.markRead(userId, notifId);
    expect(second.readAt).toBe(existingReadAt);
    expect(mockPrisma.notification.update).toHaveBeenCalledTimes(1);
  });

  it('throws 404 for missing or cross-user notifications on read/delete and supports read-all', async () => {
    (mockPrisma.notification.findFirst as any).mockResolvedValue(null);
    await expect(service.markRead(userId, notifId)).rejects.toThrow(
      NotFoundException,
    );

    (mockPrisma.notification.deleteMany as any).mockResolvedValue({ count: 0 });
    await expect(service.remove(userId, notifId)).rejects.toThrow(
      NotFoundException,
    );

    (mockPrisma.notification.updateMany as any).mockResolvedValue({ count: 4 });
    const all = await service.markAllRead(userId);
    expect(all).toEqual({ updatedCount: 4 });
  });

  it('creates notifications for a user with INFO default tone via createForUser', async () => {
    const created = {
      id: notifId,
      userId,
      category: 'publishing',
      title: 'Queued job',
      detail: 'Scheduled for 09:00.',
      tone: NotificationTone.INFO,
      isRead: false,
      readAt: null,
      entityType: null,
      entityId: null,
      createdAt: new Date(),
    };
    (mockPrisma.notification.create as any).mockResolvedValue(created);

    const res = await service.createForUser(userId, {
      category: 'publishing',
      title: 'Queued job',
      detail: 'Scheduled for 09:00.',
    });

    expect(res.id).toBe(notifId);
    expect(mockPrisma.notification.create).toHaveBeenCalledWith({
      data: {
        userId,
        category: 'publishing',
        title: 'Queued job',
        detail: 'Scheduled for 09:00.',
        tone: NotificationTone.INFO,
        entityType: null,
        entityId: null,
      },
    });
  });
});
