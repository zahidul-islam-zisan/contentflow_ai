import { apiClient, buildQueryString } from './api-client'

export type NotificationTone = 'INFO' | 'SUCCESS' | 'WARNING' | 'DANGER'

export interface NotificationDto {
  id: string
  userId: string
  category: string
  title: string
  detail: string
  tone: NotificationTone
  isRead: boolean
  readAt: string | null
  entityType: string | null
  entityId: string | null
  createdAt: string
}

export interface PaginatedNotificationsDto {
  items: NotificationDto[]
  meta: {
    total: number
    page: number
    limit: number
    totalPages: number
  }
  unreadCount: number
}

export interface MarkAllNotificationsReadDto {
  updatedCount: number
}

export const NOTIFICATIONS_UPDATED_EVENT = 'contentflow:notifications-updated'

export function notifyNotificationsUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT))
  }
}

export const notificationsService = {
  list(params?: {
    page?: number
    limit?: number
    isRead?: boolean
    category?: string
    tone?: NotificationTone
  }): Promise<PaginatedNotificationsDto> {
    const qs = buildQueryString({
      page: params?.page,
      limit: params?.limit,
      isRead: params?.isRead,
      category: params?.category,
      tone: params?.tone,
    })
    return apiClient.get<PaginatedNotificationsDto>(`/notifications${qs}`)
  },

  markRead(id: string): Promise<NotificationDto> {
    return apiClient.patch<NotificationDto>(
      `/notifications/${encodeURIComponent(id)}/read`,
    )
  },

  markAllRead(): Promise<MarkAllNotificationsReadDto> {
    return apiClient.post<MarkAllNotificationsReadDto>('/notifications/read-all')
  },

  remove(id: string): Promise<void> {
    return apiClient.delete(`/notifications/${encodeURIComponent(id)}`)
  },
}
