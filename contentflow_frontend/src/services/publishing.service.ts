import { apiClient, buildQueryString } from './api-client'
import type { ContentPlatform } from '@/features/content/types'
import type {
  CalendarPublishingResponse,
  CreateBatchPublishingJobsInput,
  CreatePublishingJobInput,
  ListPublishingJobsParams,
  PaginatedPublishingJobsResponse,
  PublishingJobRecord,
  PublishingStatusApi,
  PublishingTargetType,
  UpdatePublishingJobInput,
} from '@/features/publishing/types'

export const publishingService = {
  createJob(input: CreatePublishingJobInput): Promise<PublishingJobRecord> {
    return apiClient.post<PublishingJobRecord>('/publishing/jobs', input)
  },

  createBatch(
    input: CreateBatchPublishingJobsInput,
  ): Promise<PublishingJobRecord[]> {
    return apiClient.post<PublishingJobRecord[]>(
      '/publishing/jobs/batch',
      input,
    )
  },

  listJobs(
    params: ListPublishingJobsParams = {},
  ): Promise<PaginatedPublishingJobsResponse> {
    const qs = buildQueryString({
      page: params.page,
      limit: params.limit,
      status: params.status,
      targetType: params.targetType,
      platform: params.platform,
      contentId: params.contentId,
      socialAccountId: params.socialAccountId,
      websiteIntegrationId: params.websiteIntegrationId,
      search: params.search?.trim(),
      sortBy: params.sortBy,
    })
    return apiClient.get<PaginatedPublishingJobsResponse>(
      `/publishing/jobs${qs}`,
    )
  },

  getCalendar(params: {
    from: string
    to: string
    platform?: ContentPlatform
    targetType?: PublishingTargetType
    status?: PublishingStatusApi
  }): Promise<CalendarPublishingResponse> {
    const qs = buildQueryString(params)
    return apiClient.get<CalendarPublishingResponse>(
      `/publishing/calendar${qs}`,
    )
  },

  getJob(id: string): Promise<PublishingJobRecord> {
    return apiClient.get<PublishingJobRecord>(
      `/publishing/jobs/${encodeURIComponent(id)}`,
    )
  },

  updateJob(
    id: string,
    input: UpdatePublishingJobInput,
  ): Promise<PublishingJobRecord> {
    return apiClient.patch<PublishingJobRecord>(
      `/publishing/jobs/${encodeURIComponent(id)}`,
      input,
    )
  },

  publishNow(id: string): Promise<PublishingJobRecord> {
    return apiClient.post<PublishingJobRecord>(
      `/publishing/jobs/${encodeURIComponent(id)}/publish`,
    )
  },

  retryJob(id: string): Promise<PublishingJobRecord> {
    return apiClient.post<PublishingJobRecord>(
      `/publishing/jobs/${encodeURIComponent(id)}/retry`,
    )
  },

  cancelJob(id: string): Promise<PublishingJobRecord> {
    return apiClient.post<PublishingJobRecord>(
      `/publishing/jobs/${encodeURIComponent(id)}/cancel`,
    )
  },

  removeJob(id: string): Promise<void> {
    return apiClient.delete(`/publishing/jobs/${encodeURIComponent(id)}`)
  },
}
