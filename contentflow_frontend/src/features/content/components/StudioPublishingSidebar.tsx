import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  MessageSquare,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
} from 'lucide-react'
import { Modal } from '@/components/ui/overlays'
import {
  Badge,
  Button,
  Field,
  Input,
  Select,
  Skeleton,
} from '@/components/ui/primitives'
import type { MessagingChannelDto } from '@/features/automation/types'
import {
  PUBLISHING_UPDATED_EVENT,
  notifyPublishingUpdated,
  type PublishingBatchTargetInput,
  type PublishingJobRecord,
  type SocialAccountRecord,
  type WebsiteIntegrationRecord,
} from '@/features/publishing/types'
import { messagingService } from '@/services/messaging.service'
import { publishingService } from '@/services/publishing.service'
import { socialAccountsService } from '@/services/social-accounts.service'
import { websiteIntegrationsService } from '@/services/website-integrations.service'
import { cn, fmtDateTime } from '@/lib/utils'
import { getApiErrorMessage } from '../hooks/useContentList'
import { CONTENT_PLATFORM_META } from '../lib/content-meta'
import { isRichTextEmpty, richTextToPlainText } from '../lib/rich-text'
import {
  getDefaultDhakaSchedule,
  TIMEZONE_OPTIONS,
  zonedDateTimeToIso,
} from '../lib/studio-import'
import type {
  ContentDetail,
  ContentPlatform,
  MediaAsset,
  RichTextDocument,
} from '../types'
import { ContentPlatformIcon } from './ContentBadges'
import type { StudioPreviewTab } from './StudioPreviewModal'

export interface PublishingIntegrationsSnapshot {
  socialAccounts: SocialAccountRecord[]
  websites: WebsiteIntegrationRecord[]
  whatsappChannel: MessagingChannelDto | null
}

interface StudioPublishingSidebarProps {
  content: ContentDetail | null
  title: string
  body: RichTextDocument
  status: 'DRAFT' | 'READY'
  mediaAssets: MediaAsset[]
  selectedPlatforms: ContentPlatform[]
  onTogglePlatform: (platform: ContentPlatform) => void
  saving?: boolean
  inDrawer?: boolean
  isArchived?: boolean
  onSaveDraft: () => Promise<ContentDetail | null>
  onMarkReady: () => Promise<ContentDetail | null>
  onOpenPreview: (tab: StudioPreviewTab) => void
  onIntegrationsLoaded?: (snapshot: PublishingIntegrationsSnapshot) => void
  onJobsLoaded?: (jobs: PublishingJobRecord[]) => void
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void
}

const PUBLISH_PLATFORMS: ContentPlatform[] = [
  'FACEBOOK',
  'INSTAGRAM',
  'LINKEDIN',
  'WEBSITE',
]

function jobStatusBadgeClass(status: PublishingJobRecord['status']): string {
  switch (status) {
    case 'PUBLISHED':
      return 'bg-success/10 text-success'
    case 'SCHEDULED':
    case 'QUEUED':
      return 'bg-brand-soft text-brand-strong'
    case 'PUBLISHING':
      return 'bg-accent/15 text-warning'
    case 'FAILED':
      return 'bg-danger/10 text-danger'
    default:
      return 'bg-subtle text-muted'
  }
}

export function StudioPublishingSidebar({
  content,
  title,
  body,
  status,
  mediaAssets,
  selectedPlatforms,
  onTogglePlatform,
  saving = false,
  inDrawer = false,
  isArchived = false,
  onSaveDraft,
  onMarkReady,
  onOpenPreview,
  onIntegrationsLoaded,
  onJobsLoaded,
  onToast,
}: StudioPublishingSidebarProps) {
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [socialAccounts, setSocialAccounts] = useState<SocialAccountRecord[]>([])
  const [websites, setWebsites] = useState<WebsiteIntegrationRecord[]>([])
  const [whatsappChannels, setWhatsappChannels] = useState<MessagingChannelDto[]>([])
  const [jobs, setJobs] = useState<PublishingJobRecord[]>([])
  const [refreshing, setRefreshing] = useState(false)

  // Publish confirmation modal
  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [publishError, setPublishError] = useState('')

  // Schedule modal (Asia/Dhaka default)
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [schedDate, setSchedDate] = useState(() => getDefaultDhakaSchedule().date)
  const [schedTime, setSchedTime] = useState(() => getDefaultDhakaSchedule().time)
  const [schedTz, setSchedTz] = useState(() => getDefaultDhakaSchedule().timeZone)
  const [scheduling, setScheduling] = useState(false)
  const [scheduleError, setScheduleError] = useState('')

  const loadIntegrations = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
    setLoadError('')
    try {
      const [socialRes, siteRes, waRes] = await Promise.allSettled([
        socialAccountsService.list(),
        websiteIntegrationsService.list(),
        messagingService.listChannels({ channel: 'WHATSAPP' }),
      ])

      const socialRows = socialRes.status === 'fulfilled' ? socialRes.value : []
      const siteRows = siteRes.status === 'fulfilled' ? siteRes.value : []
      const waRows = waRes.status === 'fulfilled' ? waRes.value : []

      if (socialRes.status === 'rejected' && siteRes.status === 'rejected') {
        setLoadError('Could not load connected publishing accounts.')
      }

      setSocialAccounts(socialRows)
      setWebsites(siteRows)
      setWhatsappChannels(waRows)

      const connectedWa =
        waRows.find((c) => c.status === 'CONNECTED') ?? waRows[0] ?? null
      onIntegrationsLoaded?.({
        socialAccounts: socialRows,
        websites: siteRows,
        whatsappChannel: connectedWa,
      })
    } catch (err) {
      setLoadError(getApiErrorMessage(err, 'Failed to load integrations.'))
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [onIntegrationsLoaded])

  const loadJobs = useCallback(async (contentId: string) => {
    try {
      const res = await publishingService.listJobs({ contentId, limit: 15 })
      setJobs(res.items)
      onJobsLoaded?.(res.items)
    } catch {
      // Non-blocking for editor
    }
  }, [onJobsLoaded])

  useEffect(() => {
    void loadIntegrations(false)
  }, [loadIntegrations])

  useEffect(() => {
    if (!content?.id) {
      setJobs([])
      onJobsLoaded?.([])
      return
    }
    void loadJobs(content.id)
    const onUpdated = () => void loadJobs(content.id)
    window.addEventListener(PUBLISHING_UPDATED_EVENT, onUpdated)
    return () => window.removeEventListener(PUBLISHING_UPDATED_EVENT, onUpdated)
  }, [content?.id, loadJobs, onJobsLoaded])

  // Real destination map by platform
  const destinationStatusByPlatform = useMemo(() => {
    const getSocial = (platform: 'FACEBOOK' | 'INSTAGRAM' | 'LINKEDIN') => {
      const matching = socialAccounts.filter((a) => a.platform === platform)
      const connected = matching.filter((a) => a.status === 'CONNECTED')
      const errored = matching.find(
        (a) => a.status === 'ERROR' || a.status === 'EXPIRED',
      )
      return {
        connected,
        primary: connected[0] ?? errored ?? matching[0] ?? null,
        isConnected: connected.length > 0,
        hasError: Boolean(connected.length === 0 && errored),
      }
    }

    const activeSites = websites.filter(
      (w) => w.status === 'CONNECTED' && w.isPublishingActive,
    )
    const erroredSite = websites.find(
      (w) => w.status === 'ERROR' || w.status === 'EXPIRED',
    )

    return {
      FACEBOOK: getSocial('FACEBOOK'),
      INSTAGRAM: getSocial('INSTAGRAM'),
      LINKEDIN: getSocial('LINKEDIN'),
      WEBSITE: {
        connected: activeSites,
        primary: activeSites[0] ?? erroredSite ?? websites[0] ?? null,
        isConnected: activeSites.length > 0,
        hasError: Boolean(activeSites.length === 0 && erroredSite),
      },
    }
  }, [socialAccounts, websites])

  const connectedWhatsApp = useMemo(
    () =>
      whatsappChannels.find((c) => c.status === 'CONNECTED') ??
      whatsappChannels[0] ??
      null,
    [whatsappChannels],
  )

  const selectedPublishPlatforms = useMemo(
    () =>
      selectedPlatforms.filter(
        (p) =>
          p !== 'WHATSAPP' &&
          destinationStatusByPlatform[p as Exclude<ContentPlatform, 'WHATSAPP'>]
            ?.isConnected,
      ),
    [selectedPlatforms, destinationStatusByPlatform],
  )

  const activeVariantFor = useCallback(
    (platform: ContentPlatform, targetContent: ContentDetail | null = content) =>
      targetContent?.variants.find(
        (v) =>
          v.platform === platform &&
          (v.status === 'DRAFT' || v.status === 'READY'),
      ) ?? null,
    [content],
  )

  const outdatedVariantFor = useCallback(
    (platform: ContentPlatform) =>
      content?.variants.find(
        (v) => v.platform === platform && v.status === 'OUTDATED',
      ) ?? null,
    [content],
  )

  // Validation checklist
  const validation = useMemo(() => {
    const hasTitle = title.trim().length > 0
    const hasBody = !isRichTextEmpty(body)
    const hasImage = mediaAssets.some((m) => m.mediaType === 'IMAGE')
    const needsIgImage =
      selectedPublishPlatforms.includes('INSTAGRAM') && !hasImage
    const outdatedSelected = selectedPublishPlatforms.filter((p) =>
      Boolean(outdatedVariantFor(p)),
    )
    const unconnectedSelected = selectedPlatforms.filter(
      (p) =>
        p !== 'WHATSAPP' &&
        !destinationStatusByPlatform[p as Exclude<ContentPlatform, 'WHATSAPP'>]
          ?.isConnected,
    )

    const blockers: string[] = []
    if (!hasTitle) blockers.push('Add a headline/title in the Master Editor.')
    if (!hasBody) blockers.push('Add body copy before publishing.')
    if (selectedPublishPlatforms.length === 0) {
      blockers.push('Select at least one connected publishing destination.')
    }

    const warnings: string[] = []
    if (needsIgImage) {
      warnings.push(
        'Instagram requires an attached Image asset before live publishing.',
      )
    }
    if (outdatedSelected.length > 0) {
      warnings.push(
        `Outdated variant(s) for ${outdatedSelected.map((p) => CONTENT_PLATFORM_META[p].label).join(', ')} — Master Content will be used unless regenerated.`,
      )
    }
    if (unconnectedSelected.length > 0) {
      warnings.push(
        `${unconnectedSelected.map((p) => CONTENT_PLATFORM_META[p].label).join(', ')} is selected but not connected yet.`,
      )
    }

    return {
      hasTitle,
      hasBody,
      hasDestination: selectedPublishPlatforms.length > 0,
      blockers,
      warnings,
      canPublish: !isArchived && blockers.length === 0,
    }
  }, [
    title,
    body,
    mediaAssets,
    selectedPlatforms,
    selectedPublishPlatforms,
    destinationStatusByPlatform,
    outdatedVariantFor,
    isArchived,
  ])

  const buildTargetsForContent = (
    targetContent: ContentDetail,
  ): PublishingBatchTargetInput[] => {
    const targets: PublishingBatchTargetInput[] = []
    for (const p of selectedPublishPlatforms) {
      const variant = activeVariantFor(p, targetContent)
      if (p === 'WEBSITE') {
        for (const site of destinationStatusByPlatform.WEBSITE.connected) {
          targets.push({
            targetType: 'WEBSITE_INTEGRATION',
            websiteIntegrationId: site.id,
            contentVariantId: variant?.id ?? null,
          })
        }
      } else {
        const accounts =
          destinationStatusByPlatform[p as 'FACEBOOK' | 'INSTAGRAM' | 'LINKEDIN']
            .connected
        for (const acc of accounts) {
          targets.push({
            targetType: 'SOCIAL_ACCOUNT',
            socialAccountId: acc.id,
            contentVariantId: variant?.id ?? null,
          })
        }
      }
    }
    return targets
  }

  const handleOpenPublishConfirm = () => {
    setPublishError('')
    if (!validation.canPublish) {
      onToast(validation.blockers[0] ?? 'Complete required checks first.', 'error')
      return
    }
    setPublishConfirmOpen(true)
  }

  const handleConfirmPublishNow = async () => {
    setPublishError('')
    setPublishing(true)
    try {
      const saved = await onSaveDraft()
      if (!saved) {
        setPublishError('Could not save Master Content before publishing.')
        return
      }
      const targets = buildTargetsForContent(saved)
      if (targets.length === 0) {
        setPublishError('No connected destinations selected.')
        return
      }

      const jobsCreated = await publishingService.createBatch({
        contentId: saved.id,
        sourceVersionId: saved.currentVersionId ?? undefined,
        status: 'QUEUED',
        scheduledAt: null,
        targets,
      })

      let publishedCount = 0
      let failedCount = 0
      let firstError = ''
      for (const job of jobsCreated) {
        try {
          const result = await publishingService.publishNow(job.id)
          if (result.status === 'PUBLISHED') {
            publishedCount += 1
          } else {
            failedCount += 1
            if (!firstError && result.errorMessage) firstError = result.errorMessage
          }
        } catch (err) {
          failedCount += 1
          if (!firstError) {
            firstError = getApiErrorMessage(err, 'Provider rejected publish request.')
          }
        }
      }

      notifyPublishingUpdated()
      await loadJobs(saved.id)
      setPublishConfirmOpen(false)

      if (failedCount > 0) {
        onToast(
          `Confirmed ${publishedCount} published; ${failedCount} failed${firstError ? ` (${firstError})` : ''}. Check Queue for retry.`,
          'error',
        )
      } else {
        onToast(
          `Confirmed published to ${publishedCount} destination${publishedCount === 1 ? '' : 's'}.`,
        )
      }
    } catch (err) {
      setPublishError(getApiErrorMessage(err, 'Publishing failed.'))
    } finally {
      setPublishing(false)
    }
  }

  const handleOpenSchedule = () => {
    setScheduleError('')
    if (!validation.canPublish) {
      onToast(validation.blockers[0] ?? 'Complete required checks first.', 'error')
      return
    }
    const def = getDefaultDhakaSchedule()
    setSchedDate(def.date)
    setSchedTime(def.time)
    setSchedTz(def.timeZone)
    setScheduleOpen(true)
  }

  const handleConfirmSchedule = async () => {
    setScheduleError('')
    const iso = zonedDateTimeToIso(schedDate, schedTime, schedTz)
    if (!iso || new Date(iso).getTime() <= Date.now()) {
      setScheduleError('Choose a valid future date and time.')
      return
    }

    setScheduling(true)
    try {
      const saved = await onSaveDraft()
      if (!saved) {
        setScheduleError('Could not save Master Content before scheduling.')
        return
      }
      const targets = buildTargetsForContent(saved)
      if (targets.length === 0) {
        setScheduleError('No connected destinations selected.')
        return
      }

      const jobsCreated = await publishingService.createBatch({
        contentId: saved.id,
        sourceVersionId: saved.currentVersionId ?? undefined,
        status: 'SCHEDULED',
        scheduledAt: iso,
        targets,
      })

      notifyPublishingUpdated()
      await loadJobs(saved.id)
      setScheduleOpen(false)
      onToast(
        `Scheduled ${jobsCreated.length} job${jobsCreated.length === 1 ? '' : 's'} for ${schedDate} ${schedTime} (${schedTz}).`,
      )
    } catch (err) {
      setScheduleError(getApiErrorMessage(err, 'Failed to schedule publishing.'))
    } finally {
      setScheduling(false)
    }
  }

  const handleCopyWhatsAppDraft = async () => {
    const waVariant = content?.variants.find(
      (v) => v.platform === 'WHATSAPP' && v.status !== 'ARCHIVED',
    )
    const draftText = waVariant
      ? [
          waVariant.title ? `*${waVariant.title}*` : '',
          waVariant.caption ?? '',
          richTextToPlainText(waVariant.body),
        ]
          .filter(Boolean)
          .join('\n\n')
      : [title.trim() ? `*${title.trim()}*` : '', richTextToPlainText(body)]
          .filter(Boolean)
          .join('\n\n')

    if (!draftText) {
      onToast('Add content first to copy a WhatsApp message draft.', 'info')
      return
    }
    try {
      await navigator.clipboard.writeText(draftText)
      onToast('WhatsApp alert draft copied.')
    } catch {
      onToast('Could not copy to clipboard.', 'error')
    }
  }

  const schedulePreviewIso = zonedDateTimeToIso(schedDate, schedTime, schedTz)

  return (
    <div
      className={cn(
        'flex flex-col bg-surface',
        !inDrawer && 'overflow-hidden rounded-2xl border border-line shadow-card',
      )}
    >
      {!inDrawer && (
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate font-display text-sm font-bold text-ink">
              Publishing Control
            </h2>
            <p className="truncate text-[11px] text-muted">
              Live accounts, preview & scheduling
            </p>
          </div>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadIntegrations(true)}
            aria-label="Refresh connection statuses"
            className="rounded-lg p-1.5 text-muted hover:bg-subtle hover:text-ink disabled:opacity-50"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
          </button>
        </div>
      )}

      <div className={cn('space-y-4', inDrawer ? 'pb-4' : 'p-4')}>
        {/* A. Target Platforms */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Target Destinations
            </span>
            <span className="text-[11px] text-muted">
              {selectedPublishPlatforms.length} ready
            </span>
          </div>

          {loading ? (
            <div className="space-y-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12 w-full rounded-xl" />
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {loadError && (
                <p className="rounded-lg bg-danger/10 px-2.5 py-1.5 text-[11px] text-danger">
                  {loadError}
                </p>
              )}

              {PUBLISH_PLATFORMS.map((platform) => {
                const info =
                  destinationStatusByPlatform[
                    platform as Exclude<ContentPlatform, 'WHATSAPP'>
                  ]
                const meta = CONTENT_PLATFORM_META[platform]
                const isSelected = selectedPlatforms.includes(platform)
                const variant = activeVariantFor(platform)
                const outdated = outdatedVariantFor(platform)
                const connectHref = platform === 'WEBSITE' ? '/websites' : '/accounts'
                const accountName = info.isConnected
                  ? platform === 'WEBSITE'
                    ? (info.primary as WebsiteIntegrationRecord | null)?.name
                    : (info.primary as SocialAccountRecord | null)?.displayName
                  : null
                const extraCount = Math.max(0, info.connected.length - 1)
                const errorText = info.hasError
                  ? (info.primary as SocialAccountRecord | WebsiteIntegrationRecord | null)
                      ?.lastError
                  : null

                return (
                  <div
                    key={platform}
                    className={cn(
                      'rounded-xl border p-2.5 transition-colors',
                      isSelected && info.isConnected
                        ? 'border-brand bg-brand-soft/45'
                        : 'border-line bg-surface',
                    )}
                  >
                    <div className="flex items-start gap-2.5">
                      {platform === 'WEBSITE' ? (
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                          <Globe className="h-3.5 w-3.5" />
                        </span>
                      ) : (
                        <ContentPlatformIcon platform={platform} size={28} />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="truncate text-xs font-semibold text-ink">
                            {meta.label}
                          </span>
                          {info.isConnected ? (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              disabled={isArchived}
                              onChange={() => onTogglePlatform(platform)}
                              aria-label={`Select ${meta.label} destination`}
                              className="h-4 w-4 rounded border-line text-brand focus:ring-brand"
                            />
                          ) : (
                            <Badge
                              className={
                                info.hasError
                                  ? 'bg-danger/10 text-[10px] text-danger'
                                  : 'bg-subtle text-[10px] text-muted'
                              }
                            >
                              {info.hasError ? 'Reconnect' : 'Not Connected'}
                            </Badge>
                          )}
                        </div>

                        {info.isConnected ? (
                          <div className="mt-0.5 space-y-1">
                            <p className="truncate text-[11px] text-muted">
                              <span className="inline-block h-1.5 w-1.5 rounded-full bg-success mr-1 align-middle" />
                              {accountName}
                              {extraCount > 0 ? ` +${extraCount}` : ''}
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {outdated ? (
                                <Badge className="bg-accent/15 px-1.5 py-0 text-[10px] text-warning">
                                  Variant Outdated
                                </Badge>
                              ) : variant ? (
                                <Badge className="bg-brand-soft px-1.5 py-0 text-[10px] text-brand-strong">
                                  Variant · {variant.status}
                                </Badge>
                              ) : (
                                <Badge className="bg-subtle px-1.5 py-0 text-[10px] text-muted">
                                  Uses Master
                                </Badge>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="mt-1 space-y-1">
                            {errorText && (
                              <p className="line-clamp-1 text-[10px] text-danger">
                                {errorText}
                              </p>
                            )}
                            <Link
                              to={connectHref}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline"
                            >
                              Connect Account
                              <ExternalLink className="h-3 w-3" />
                            </Link>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}

              {/* Distinct WhatsApp Business Card */}
              <div className="rounded-xl border border-dashed border-line bg-subtle/40 p-3 text-xs">
                <div className="flex items-start gap-2.5">
                  <ContentPlatformIcon platform="WHATSAPP" size={26} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-ink">
                        WhatsApp Business
                      </span>
                      <Badge
                        className={
                          connectedWhatsApp?.status === 'CONNECTED'
                            ? 'bg-success/10 text-[10px] text-success'
                            : 'bg-subtle text-[10px] text-muted'
                        }
                      >
                        {connectedWhatsApp?.status === 'CONNECTED'
                          ? 'Connected'
                          : 'Not Connected'}
                      </Badge>
                    </div>
                    <p className="text-[11px] leading-snug text-muted">
                      Uses message & approved template delivery — separate from social feed posts.
                    </p>
                    {connectedWhatsApp?.status === 'CONNECTED' && (
                      <p className="truncate text-[11px] font-medium text-ink">
                        {connectedWhatsApp.displayName}
                        {connectedWhatsApp.phoneNumber
                          ? ` · ${connectedWhatsApp.phoneNumber}`
                          : ''}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
                      <button
                        type="button"
                        onClick={() => void handleCopyWhatsAppDraft()}
                        className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"
                      >
                        <Copy className="h-3 w-3" />
                        Copy Alert Draft
                      </button>
                      <Link
                        to={
                          connectedWhatsApp?.status === 'CONNECTED'
                            ? '/inbox'
                            : '/automation/whatsapp'
                        }
                        className="inline-flex items-center gap-1 font-semibold text-muted hover:text-ink"
                      >
                        <MessageSquare className="h-3 w-3" />
                        {connectedWhatsApp?.status === 'CONNECTED'
                          ? 'Open Inbox'
                          : 'Setup Channel'}
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* B. Platform Preview */}
        <div className="space-y-1.5 border-t border-line pt-3">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            Quick Preview
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'MASTER', label: 'Master' },
                { id: 'FACEBOOK', label: 'Facebook' },
                { id: 'INSTAGRAM', label: 'Instagram' },
                { id: 'LINKEDIN', label: 'LinkedIn' },
                { id: 'WEBSITE', label: 'Website' },
              ] as Array<{ id: StudioPreviewTab; label: string }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenPreview(item.id)}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-line bg-surface px-2 py-1.5 text-[11px] font-medium text-muted transition-colors hover:bg-subtle hover:text-ink"
              >
                <Eye className="h-3 w-3" />
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* C. Pre-Publish Validation */}
        <div className="space-y-2 border-t border-line pt-3 text-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-brand" />
            Publishing Checks
          </div>
          <ul className="space-y-1.5 text-[11px]">
            <li className="flex items-center gap-2">
              {validation.hasTitle ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-muted" />
              )}
              <span className={validation.hasTitle ? 'text-ink' : 'text-muted'}>
                Headline / title ready
              </span>
            </li>
            <li className="flex items-center gap-2">
              {validation.hasBody ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-muted" />
              )}
              <span className={validation.hasBody ? 'text-ink' : 'text-muted'}>
                Master body copy non-empty
              </span>
            </li>
            <li className="flex items-center gap-2">
              {validation.hasDestination ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-muted" />
              )}
              <span
                className={validation.hasDestination ? 'text-ink' : 'text-muted'}
              >
                {validation.hasDestination
                  ? `${selectedPublishPlatforms.length} connected target${selectedPublishPlatforms.length === 1 ? '' : 's'} selected`
                  : 'Select a connected destination'}
              </span>
            </li>
          </ul>
          {validation.warnings.map((w) => (
            <p
              key={w}
              className="flex items-start gap-1.5 rounded-lg bg-accent/15 px-2.5 py-1.5 text-[11px] text-warning"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{w}</span>
            </p>
          ))}
        </div>

        {/* D. Primary Actions */}
        <div className="space-y-2 border-t border-line pt-3">
          <Button
            type="button"
            variant="primary"
            icon={Send}
            loading={publishing}
            disabled={isArchived || saving || scheduling}
            className="w-full"
            onClick={handleOpenPublishConfirm}
          >
            Publish Now
          </Button>
          <Button
            type="button"
            variant="secondary"
            icon={CalendarClock}
            loading={scheduling}
            disabled={isArchived || saving || publishing}
            className="w-full"
            onClick={handleOpenSchedule}
          >
            Schedule
          </Button>
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <Button
              type="button"
              size="sm"
              icon={Save}
              loading={saving}
              disabled={isArchived || publishing || scheduling}
              onClick={() => void onSaveDraft()}
            >
              Save Draft
            </Button>
            <Button
              type="button"
              size="sm"
              icon={Check}
              loading={saving}
              disabled={isArchived || publishing || scheduling}
              onClick={() => void onMarkReady()}
            >
              {status === 'READY' ? 'Ready ✓' : 'Mark Ready'}
            </Button>
          </div>
        </div>

        {/* E. Recent Publishing Activity for this content */}
        {content && (
          <div className="space-y-2 border-t border-line pt-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold uppercase tracking-wide text-muted">
                Publishing Activity
              </span>
              <Link
                to="/queue"
                className="font-semibold text-brand hover:underline"
              >
                View Queue
              </Link>
            </div>
            {jobs.length === 0 ? (
              <p className="text-[11px] text-muted">
                No publish or schedule jobs yet for this item.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {jobs.slice(0, 5).map((job) => (
                  <li
                    key={job.id}
                    className="rounded-lg border border-line bg-subtle/35 p-2 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate font-semibold text-ink">
                        {job.websiteIntegration?.name ||
                          job.socialAccount?.displayName ||
                          CONTENT_PLATFORM_META[job.platform]?.label ||
                          job.platform}
                      </span>
                      <Badge
                        className={cn(
                          'px-1.5 py-0 text-[10px]',
                          jobStatusBadgeClass(job.status),
                        )}
                      >
                        {job.status}
                      </Badge>
                    </div>
                    <p className="mt-0.5 flex items-center gap-1 text-[10px] text-muted">
                      <Clock className="h-3 w-3" />
                      {job.publishedAt
                        ? `Published ${fmtDateTime(job.publishedAt)}`
                        : job.scheduledAt
                          ? `Scheduled ${fmtDateTime(job.scheduledAt)}`
                          : `Updated ${fmtDateTime(job.updatedAt)}`}
                    </p>
                    {job.errorMessage && job.status === 'FAILED' && (
                      <p className="mt-1 line-clamp-2 text-[10px] text-danger">
                        {job.errorMessage}
                      </p>
                    )}
                    {job.externalPostUrl && job.status === 'PUBLISHED' && (
                      <a
                        href={job.externalPostUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-brand hover:underline"
                      >
                        Open live post
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Publish Confirmation Summary Modal */}
      <Modal
        open={publishConfirmOpen}
        onClose={() => !publishing && setPublishConfirmOpen(false)}
        title="Confirm Live Publish"
        description="Content will only be marked Published after each external provider confirms success."
        footer={
          <>
            <Button
              onClick={() => setPublishConfirmOpen(false)}
              disabled={publishing}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              icon={Send}
              loading={publishing}
              onClick={() => void handleConfirmPublishNow()}
            >
              Confirm & Publish Now
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-line bg-subtle/40 p-3">
            <p className="text-[11px] font-semibold uppercase text-muted">
              Master Content
            </p>
            <p className="mt-0.5 font-display text-sm font-bold text-ink">
              {title.trim() || 'Untitled content'}
            </p>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-ink">
              Selected Connected Destinations
            </p>
            {selectedPublishPlatforms.map((platform) => {
              const variant = activeVariantFor(platform)
              const info =
                destinationStatusByPlatform[
                  platform as Exclude<ContentPlatform, 'WHATSAPP'>
                ]
              return (
                <div
                  key={platform}
                  className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <ContentPlatformIcon platform={platform} size={22} />
                    <div>
                      <p className="font-semibold text-ink">
                        {CONTENT_PLATFORM_META[platform].label}
                      </p>
                      <p className="text-[11px] text-muted">
                        {info.connected.length} connected account
                        {info.connected.length === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>
                  <Badge
                    className={
                      variant
                        ? 'bg-brand-soft text-brand-strong'
                        : 'bg-subtle text-muted'
                    }
                  >
                    {variant ? `Uses ${variant.status} Variant` : 'Uses Master Content'}
                  </Badge>
                </div>
              )
            })}
          </div>

          {validation.warnings.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-warning/30 bg-accent/15 p-3 text-warning">
              {validation.warnings.map((w) => (
                <p key={w} className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}

          {publishError && (
            <p role="alert" className="rounded-lg bg-danger/10 p-2.5 text-danger">
              {publishError}
            </p>
          )}
        </div>
      </Modal>

      {/* Schedule Dialog (Asia/Dhaka default) */}
      <Modal
        open={scheduleOpen}
        onClose={() => !scheduling && setScheduleOpen(false)}
        title="Schedule Publishing"
        description="Pick a date, time, and timezone. Backend stores all schedules in UTC."
        footer={
          <>
            <Button onClick={() => setScheduleOpen(false)} disabled={scheduling}>
              Cancel
            </Button>
            <Button
              variant="primary"
              icon={CalendarClock}
              loading={scheduling}
              onClick={() => void handleConfirmSchedule()}
            >
              Confirm Schedule
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date">
              <Input
                type="date"
                value={schedDate}
                onChange={(e) => {
                  setSchedDate(e.target.value)
                  setScheduleError('')
                }}
              />
            </Field>
            <Field label="Time">
              <Input
                type="time"
                value={schedTime}
                onChange={(e) => {
                  setSchedTime(e.target.value)
                  setScheduleError('')
                }}
              />
            </Field>
          </div>

          <Field label="Timezone">
            <Select
              value={schedTz}
              onChange={(e) => {
                setSchedTz(e.target.value)
                setScheduleError('')
              }}
            >
              {TIMEZONE_OPTIONS.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </Select>
          </Field>

          {schedulePreviewIso && (
            <p className="rounded-lg bg-subtle/60 px-3 py-2 text-[11px] text-muted">
              Stored UTC timestamp:{' '}
              <span className="font-mono text-ink">{schedulePreviewIso}</span>
            </p>
          )}

          <div className="space-y-1.5">
            <p className="font-semibold text-ink">
              Platforms to schedule ({selectedPublishPlatforms.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {selectedPublishPlatforms.map((p) => (
                <Badge key={p} className="bg-brand-soft text-brand-strong">
                  {CONTENT_PLATFORM_META[p].label}
                </Badge>
              ))}
            </div>
          </div>

          {scheduleError && (
            <p role="alert" className="rounded-lg bg-danger/10 p-2.5 text-danger">
              {scheduleError}
            </p>
          )}
        </div>
      </Modal>
    </div>
  )
}
