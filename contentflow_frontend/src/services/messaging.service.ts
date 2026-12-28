import { apiClient, buildQueryString } from './api-client'
import type {
  ApproveDraftReplyPayload,
  AutomationLogDto,
  AutomationOverviewDto,
  ChannelConnectionStatus,
  ConnectMessagingChannelPayload,
  ConversationDetailDto,
  IngestIncomingMessagePayload,
  IngestMessageResultDto,
  ListAutomationLogsParams,
  ListConversationsParams,
  MessageDto,
  MessagingChannelDto,
  MessagingPlatform,
  PaginatedAutomationLogsDto,
  PaginatedConversationsDto,
  ReconnectMessagingChannelPayload,
  SendHumanReplyPayload,
  UpdateConversationPayload,
  UpdateMessagingChannelPayload,
} from '@/features/automation/types'

export const messagingService = {
  /* ------------------------------- Channels ------------------------------- */

  listChannels(params?: {
    channel?: MessagingPlatform
    status?: ChannelConnectionStatus
  }): Promise<MessagingChannelDto[]> {
    const qs = buildQueryString({
      channel: params?.channel,
      status: params?.status,
    })
    return apiClient.get<MessagingChannelDto[]>(`/messaging/channels${qs}`)
  },

  getChannel(id: string): Promise<MessagingChannelDto> {
    return apiClient.get<MessagingChannelDto>(
      `/messaging/channels/${encodeURIComponent(id)}`,
    )
  },

  connectChannel(
    payload: ConnectMessagingChannelPayload,
  ): Promise<MessagingChannelDto> {
    return apiClient.post<MessagingChannelDto>('/messaging/channels', payload)
  },

  updateChannel(
    id: string,
    payload: UpdateMessagingChannelPayload,
  ): Promise<MessagingChannelDto> {
    return apiClient.patch<MessagingChannelDto>(
      `/messaging/channels/${encodeURIComponent(id)}`,
      payload,
    )
  },

  reconnectChannel(
    id: string,
    payload: ReconnectMessagingChannelPayload = {},
  ): Promise<MessagingChannelDto> {
    return apiClient.post<MessagingChannelDto>(
      `/messaging/channels/${encodeURIComponent(id)}/reconnect`,
      payload,
    )
  },

  disconnectChannel(id: string): Promise<MessagingChannelDto> {
    return apiClient.post<MessagingChannelDto>(
      `/messaging/channels/${encodeURIComponent(id)}/disconnect`,
    )
  },

  deleteChannel(id: string): Promise<void> {
    return apiClient.delete(`/messaging/channels/${encodeURIComponent(id)}`)
  },

  /* --------------------------------- Inbox -------------------------------- */

  ingestIncoming(
    channelId: string,
    payload: IngestIncomingMessagePayload,
  ): Promise<IngestMessageResultDto> {
    return apiClient.post<IngestMessageResultDto>(
      `/messaging/channels/${encodeURIComponent(channelId)}/ingest`,
      payload,
    )
  },

  listConversations(
    params: ListConversationsParams = {},
  ): Promise<PaginatedConversationsDto> {
    const qs = buildQueryString({
      page: params.page,
      limit: params.limit,
      channel: params.channel,
      status: params.status,
      unreadOnly: params.unreadOnly,
      isAutomationPaused: params.isAutomationPaused,
      search: params.search?.trim(),
    })
    return apiClient.get<PaginatedConversationsDto>(
      `/messaging/conversations${qs}`,
    )
  },

  getConversation(id: string): Promise<ConversationDetailDto> {
    return apiClient.get<ConversationDetailDto>(
      `/messaging/conversations/${encodeURIComponent(id)}`,
    )
  },

  updateConversation(
    id: string,
    payload: UpdateConversationPayload,
  ): Promise<ConversationDetailDto> {
    return apiClient.patch<ConversationDetailDto>(
      `/messaging/conversations/${encodeURIComponent(id)}`,
      payload,
    )
  },

  markRead(id: string): Promise<ConversationDetailDto> {
    return apiClient.post<ConversationDetailDto>(
      `/messaging/conversations/${encodeURIComponent(id)}/read`,
    )
  },

  takeoverConversation(id: string): Promise<ConversationDetailDto> {
    return apiClient.post<ConversationDetailDto>(
      `/messaging/conversations/${encodeURIComponent(id)}/takeover`,
    )
  },

  resumeAutomation(id: string): Promise<ConversationDetailDto> {
    return apiClient.post<ConversationDetailDto>(
      `/messaging/conversations/${encodeURIComponent(id)}/resume`,
    )
  },

  approveDraft(
    conversationId: string,
    messageId: string,
    payload: ApproveDraftReplyPayload = {},
  ): Promise<MessageDto> {
    return apiClient.post<MessageDto>(
      `/messaging/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/approve`,
      payload,
    )
  },

  regenerateDraft(
    conversationId: string,
    messageId: string,
  ): Promise<MessageDto> {
    return apiClient.post<MessageDto>(
      `/messaging/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/regenerate`,
    )
  },

  sendHumanReply(
    conversationId: string,
    payload: SendHumanReplyPayload,
  ): Promise<MessageDto> {
    return apiClient.post<MessageDto>(
      `/messaging/conversations/${encodeURIComponent(conversationId)}/replies`,
      payload,
    )
  },

  /* --------------------------- Overview & History ------------------------- */

  getAutomationOverview(): Promise<AutomationOverviewDto> {
    return apiClient.get<AutomationOverviewDto>('/automation/overview')
  },

  listAutomationLogs(
    params: ListAutomationLogsParams = {},
  ): Promise<PaginatedAutomationLogsDto> {
    const qs = buildQueryString({
      page: params.page,
      limit: params.limit,
      channel: params.channel,
      status: params.status,
      modeUsed: params.modeUsed,
      conversationId: params.conversationId,
      from: params.from,
      to: params.to,
      search: params.search?.trim(),
    })
    return apiClient.get<PaginatedAutomationLogsDto>(`/automation/logs${qs}`)
  },

  getAutomationLog(id: string): Promise<AutomationLogDto> {
    return apiClient.get<AutomationLogDto>(
      `/automation/logs/${encodeURIComponent(id)}`,
    )
  },
}
