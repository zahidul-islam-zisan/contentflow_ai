import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  CalendarClock,
  Check,
  Globe,
  Send,
} from 'lucide-react'
import { Modal } from '@/components/ui/overlays'
import {
  Badge,
  Button,
  Field,
  Input,
  Skeleton,
  Tabs,
} from '@/components/ui/primitives'
import { toLocalDateTimeInput } from '@/features/publishing/job-helpers'
import {
  notifyPublishingUpdated,
  type PublishingBatchTargetInput,
  type SocialAccountRecord,
  type WebsiteIntegrationRecord,
} from '@/features/publishing/types'
import { isMockMode } from '@/services/api-client'
import { publishingService } from '@/services/publishing.service'
import { socialAccountsService } from '@/services/social-accounts.service'
import { websiteIntegrationsService } from '@/services/website-integrations.service'
import { useApp } from '@/store/AppContext'
import { cn } from '@/lib/utils'
import { getApiErrorMessage } from '../hooks/useContentList'
import type { ContentDetail, ContentPlatform } from '../types'
import { ContentPlatformIcon } from './ContentBadges'

interface PublishContentModalProps {
  open: boolean
  onClose: () => void
  content: ContentDetail
  defaultPlatform?: ContentPlatform
  defaultVariantId?: string | null
  onPublished?: () => void
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void
}

interface DestinationItem {
  key: string
  targetType: 'SOCIAL_ACCOUNT' | 'WEBSITE_INTEGRATION'
  id: string
  platform: ContentPlatform
  name: string
  subtitle: string
  available: boolean
  reason?: string
}

export function PublishContentModal({
  open,
  onClose,
  content,
  defaultPlatform,
  defaultVariantId,
  onPublished,
  onToast,
}: PublishContentModalProps) {
  const { accounts: mockAccounts, websites: mockWebsites, addPost } = useApp()
  const [mode, setMode] = useState<'now' | 'schedule'>('now')
  const [when, setWhen] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 3600_000).toISOString()),
  )
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])
  const [liveSocial, setLiveSocial] = useState<SocialAccountRecord[]>([])
  const [liveSites, setLiveSites] = useState<WebsiteIntegrationRecord[]>([])

  const activeVariantFor = (platform: ContentPlatform) => {
    if (defaultPlatform === platform && defaultVariantId) {
      const explicit = content.variants.find(
        (v) =>
          v.id === defaultVariantId &&
          v.status !== 'ARCHIVED' &&
          v.status !== 'OUTDATED',
      )
      if (explicit) return explicit
    }
    return (
      content.variants.find(
        (v) =>
          v.platform === platform &&
          v.status !== 'ARCHIVED' &&
          v.status !== 'OUTDATED',
      ) ?? null
    )
  }

  const destinations: DestinationItem[] = useMemo(() => {
    if (isMockMode) {
      const socialItems: DestinationItem[] = mockAccounts.map((a) => ({
        key: `social:${a.platform}`,
        targetType: 'SOCIAL_ACCOUNT',
        id: a.platform,
        platform: a.platform.toUpperCase() as ContentPlatform,
        name: a.name ?? a.platform,
        subtitle: a.handle ?? a.platform,
        available: a.status === 'connected',
        reason:
          a.status === 'connected'
            ? undefined
            : a.status === 'expired'
              ? 'Reconnect needed'
              : 'Disconnected',
      }))
      const siteItems: DestinationItem[] = mockWebsites.map((w) => ({
        key: `site:${w.id}`,
        targetType: 'WEBSITE_INTEGRATION',
        id: w.id,
        platform: 'WEBSITE',
        name: w.name,
        subtitle: w.url,
        available: w.status === 'connected' && w.publishing === 'active',
        reason:
          w.status !== 'connected'
            ? 'Disconnected'
            : w.publishing !== 'active'
              ? 'Publishing paused'
              : undefined,
      }))
      return [...socialItems, ...siteItems]
    }

    const socialItems: DestinationItem[] = liveSocial.map((a) => ({
      key: `social:${a.id}`,
      targetType: 'SOCIAL_ACCOUNT',
      id: a.id,
      platform: a.platform,
      name: a.displayName,
      subtitle: a.handle ?? a.externalAccountId,
      available: a.status === 'CONNECTED',
      reason:
        a.status === 'CONNECTED'
          ? undefined
          : a.status === 'EXPIRED'
            ? 'Reconnect needed'
            : 'Disconnected',
    }))

    const siteItems: DestinationItem[] = liveSites.map((s) => ({
      key: `site:${s.id}`,
      targetType: 'WEBSITE_INTEGRATION',
      id: s.id,
      platform: 'WEBSITE',
      name: s.name,
      subtitle: s.siteUrl,
      available: s.status === 'CONNECTED' && s.isPublishingActive,
      reason:
        s.status !== 'CONNECTED'
          ? 'Disconnected'
          : !s.isPublishingActive
            ? 'Publishing paused'
            : undefined,
    }))

    return [...socialItems, ...siteItems]
  }, [mockAccounts, mockWebsites, liveSocial, liveSites])

  useEffect(() => {
    if (!open) return
    setError('')
    setMode('now')
    setWhen(
      toLocalDateTimeInput(new Date(Date.now() + 3600_000).toISOString()),
    )

    if (isMockMode) {
      const defaults = destinations
        .filter(
          (d) =>
            d.available &&
            (!defaultPlatform || d.platform === defaultPlatform),
        )
        .map((d) => d.key)
      setSelectedKeys(defaults)
      return
    }

    let active = true
    setLoading(true)
    Promise.all([
      socialAccountsService.list(),
      websiteIntegrationsService.list(),
    ])
      .then(([socialRows, siteRows]) => {
        if (!active) return
        setLiveSocial(socialRows)
        setLiveSites(siteRows)
        const availKeys: string[] = []
        for (const a of socialRows) {
          if (
            a.status === 'CONNECTED' &&
            (!defaultPlatform || a.platform === defaultPlatform)
          ) {
            availKeys.push(`social:${a.id}`)
          }
        }
        for (const s of siteRows) {
          if (
            s.status === 'CONNECTED' &&
            s.isPublishingActive &&
            (!defaultPlatform || defaultPlatform === 'WEBSITE')
          ) {
            availKeys.push(`site:${s.id}`)
          }
        }
        setSelectedKeys(availKeys)
      })
      .catch((err) => {
        if (!active) return
        setError(
          getApiErrorMessage(err, 'Failed to load connected destinations.'),
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, content.id, defaultPlatform])

  const toggle = (key: string, available: boolean) => {
    if (!available) return
    setError('')
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    )
  }

  const handleSubmit = async () => {
    if (!selectedKeys.length) {
      setError('Select at least one connected destination.')
      return
    }

    if (mode === 'schedule') {
      const targetTime = new Date(when)
      if (isNaN(targetTime.getTime()) || targetTime.getTime() < Date.now()) {
        setError('Choose a valid future date and time.')
        return
      }
    }

    setSubmitting(true)
    setError('')

    if (isMockMode) {
      const socialPlatforms = selectedKeys
        .filter((k) => k.startsWith('social:'))
        .map((k) => k.slice('social:'.length) as 'facebook' | 'instagram' | 'linkedin')
      if (socialPlatforms.length > 0) {
        addPost({
          headline: content.title,
          summary: content.description ?? '',
          body: content.description ?? '',
          category: content.category ?? 'News',
          type: content.contentType === 'SOCIAL_POST' ? 'Social Post' : 'Article',
          platforms: socialPlatforms,
          status: mode === 'now' ? 'published' : 'scheduled',
          scheduledAt:
            mode === 'schedule' ? new Date(when).toISOString() : undefined,
          publishedAt: mode === 'now' ? new Date().toISOString() : undefined,
          metrics:
            mode === 'now'
              ? { reach: 0, likes: 0, comments: 0, shares: 0 }
              : undefined,
        })
      }
      setSubmitting(false)
      onToast(
        mode === 'now'
          ? `Demo: published to ${selectedKeys.length} destination(s).`
          : `Demo: scheduled for ${selectedKeys.length} destination(s).`,
      )
      onPublished?.()
      onClose()
      return
    }

    try {
      const targets: PublishingBatchTargetInput[] = []
      for (const key of selectedKeys) {
        const dest = destinations.find((d) => d.key === key && d.available)
        if (!dest) continue
        const matchedVariant = activeVariantFor(dest.platform)
        targets.push({
          targetType: dest.targetType,
          socialAccountId:
            dest.targetType === 'SOCIAL_ACCOUNT' ? dest.id : null,
          websiteIntegrationId:
            dest.targetType === 'WEBSITE_INTEGRATION' ? dest.id : null,
          contentVariantId: matchedVariant?.id ?? null,
        })
      }

      if (!targets.length) {
        setError('No valid connected destinations selected.')
        setSubmitting(false)
        return
      }

      const createdJobs = await publishingService.createBatch({
        contentId: content.id,
        sourceVersionId: content.currentVersionId ?? undefined,
        status: mode === 'now' ? 'QUEUED' : 'SCHEDULED',
        scheduledAt:
          mode === 'schedule' ? new Date(when).toISOString() : null,
        targets,
      })

      if (mode === 'now') {
        let publishedCount = 0
        let failedCount = 0
        for (const job of createdJobs) {
          try {
            await publishingService.publishNow(job.id)
            publishedCount += 1
          } catch {
            failedCount += 1
          }
        }
        notifyPublishingUpdated()
        if (failedCount > 0) {
          onToast(
            `Published ${publishedCount} job(s); ${failedCount} failed — check Publishing Queue.`,
            'error',
          )
        } else {
          onToast(
            `Published “${content.title.slice(0, 40)}” to ${publishedCount} destination(s).`,
          )
        }
      } else {
        notifyPublishingUpdated()
        onToast(
          `Scheduled ${createdJobs.length} publishing job(s) for ${new Date(when).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.`,
        )
      }

      onPublished?.()
      onClose()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to submit publishing jobs.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !submitting && onClose()}
      wide
      title={mode === 'now' ? 'Publish Content Now' : 'Schedule Publishing'}
      description={`Choose connected destinations for “${content.title}” (v${content.currentVersion?.versionNumber ?? 1}).`}
      footer={
        <>
          <Button onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            icon={mode === 'now' ? Send : CalendarClock}
            loading={submitting}
            disabled={loading || selectedKeys.length === 0}
            onClick={() => void handleSubmit()}
          >
            {mode === 'now'
              ? `Publish to ${selectedKeys.length || 0} destination${selectedKeys.length === 1 ? '' : 's'}`
              : `Schedule for ${selectedKeys.length || 0} destination${selectedKeys.length === 1 ? '' : 's'}`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Tabs
          value={mode}
          onChange={setMode}
          tabs={[
            {
              id: 'now',
              label: (
                <>
                  <Send className="h-4 w-4" />
                  Publish Now
                </>
              ),
            },
            {
              id: 'schedule',
              label: (
                <>
                  <CalendarClock className="h-4 w-4" />
                  Schedule for Later
                </>
              ),
            },
          ]}
        />

        {mode === 'schedule' && (
          <Field label="Publish Date & Time">
            <Input
              type="datetime-local"
              value={when}
              onChange={(e) => setWhen(e.target.value)}
            />
          </Field>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-ink">
              Select Destinations
            </span>
            <span className="text-muted">
              Uses tailored Variant when active, otherwise Original Content
            </span>
          </div>

          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-14 w-full rounded-xl" />
              <Skeleton className="h-14 w-full rounded-xl" />
            </div>
          ) : destinations.length === 0 ? (
            <div className="rounded-xl border border-line bg-subtle/40 p-4 text-xs text-muted">
              No social accounts or websites configured yet. Connect one in{' '}
              <Link
                to="/accounts"
                onClick={onClose}
                className="font-semibold text-brand hover:underline"
              >
                Social Accounts
              </Link>{' '}
              or{' '}
              <Link
                to="/websites"
                onClick={onClose}
                className="font-semibold text-brand hover:underline"
              >
                Website Integration
              </Link>
              .
            </div>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {destinations.map((dest) => {
                const checked = selectedKeys.includes(dest.key)
                const variant = activeVariantFor(dest.platform)
                return (
                  <button
                    key={dest.key}
                    type="button"
                    disabled={!dest.available}
                    aria-pressed={checked}
                    onClick={() => toggle(dest.key, dest.available)}
                    className={cn(
                      'flex items-start gap-3 rounded-xl border p-3 text-left transition-all disabled:cursor-not-allowed disabled:opacity-55',
                      checked
                        ? 'border-brand bg-brand-soft/60 ring-1 ring-brand'
                        : 'border-line bg-surface hover:bg-subtle/60',
                    )}
                  >
                    {dest.targetType === 'WEBSITE_INTEGRATION' ? (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                        <Globe className="h-4 w-4" />
                      </span>
                    ) : (
                      <ContentPlatformIcon platform={dest.platform} size={32} />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate text-sm font-semibold text-ink">
                          {dest.name}
                        </span>
                        {checked && (
                          <Check className="h-4 w-4 shrink-0 text-brand" />
                        )}
                      </div>
                      <p className="truncate text-xs text-muted">
                        {dest.subtitle}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {dest.available ? (
                          <Badge
                            className={
                              variant
                                ? 'bg-brand-soft text-brand-strong'
                                : 'bg-subtle text-muted'
                            }
                          >
                            {variant
                              ? `Using ${dest.platform} Variant`
                              : 'Using Original Content (Direct)'}
                          </Badge>
                        ) : (
                          <Badge className="bg-danger/10 text-danger">
                            {dest.reason}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {error && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}
