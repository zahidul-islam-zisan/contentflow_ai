import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Globe } from 'lucide-react'
import { Modal } from '@/components/ui/overlays'
import {
  Badge,
  Button,
  Field,
  Input,
  PlatformIcon,
  Select,
  Skeleton,
} from '@/components/ui/primitives'
import { ContentPlatformIcon } from '@/features/content/components'
import { getApiErrorMessage } from '@/features/content/hooks/useContentList'
import type { Content } from '@/features/content/types'
import {
  notifyPublishingUpdated,
  type PublishingBatchTargetInput,
  type SocialAccountRecord,
  type WebsiteIntegrationRecord,
} from '@/features/publishing/types'
import { isMockMode } from '@/services/api-client'
import { contentService } from '@/services/content.service'
import { publishingService } from '@/services/publishing.service'
import { socialAccountsService } from '@/services/social-accounts.service'
import { websiteIntegrationsService } from '@/services/website-integrations.service'
import { useApp } from '@/store/AppContext'
import type { Platform } from '@/types'
import { cn, platformMeta } from '@/lib/utils'

const toDateInput = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function ScheduleModal() {
  const {
    scheduleOpen,
    scheduleDefaults,
    closeSchedule,
    posts,
    addPost,
    updatePost,
    toast,
    accounts,
  } = useApp()

  // Shared
  const [date, setDate] = useState(toDateInput(new Date()))
  const [time, setTime] = useState('10:00')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Mock state
  const [postId, setPostId] = useState('new')
  const [headline, setHeadline] = useState('')
  const [platforms, setPlatforms] = useState<Platform[]>(['facebook'])

  // Live state
  const [loadingLive, setLoadingLive] = useState(false)
  const [liveContents, setLiveContents] = useState<Content[]>([])
  const [selectedContentId, setSelectedContentId] = useState('')
  const [liveSocial, setLiveSocial] = useState<SocialAccountRecord[]>([])
  const [liveSites, setLiveSites] = useState<WebsiteIntegrationRecord[]>([])
  const [selectedTargetKeys, setSelectedTargetKeys] = useState<string[]>([])

  useEffect(() => {
    if (!scheduleOpen) return
    const d = scheduleDefaults?.scheduledAt
      ? new Date(scheduleDefaults.scheduledAt)
      : new Date(Date.now() + 86400000)
    setDate(toDateInput(d))
    setTime(
      scheduleDefaults?.scheduledAt
        ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
        : '10:00',
    )
    setError('')

    if (isMockMode) {
      setPostId(scheduleDefaults?.id ?? 'new')
      setHeadline(scheduleDefaults?.headline ?? '')
      setPlatforms(scheduleDefaults?.platforms ?? ['facebook'])
      return
    }

    let active = true
    setLoadingLive(true)
    Promise.all([
      contentService.list({ limit: 50 }),
      socialAccountsService.list({ status: 'CONNECTED' }),
      websiteIntegrationsService.list({ status: 'CONNECTED' }),
    ])
      .then(([contentsRes, socialRows, siteRows]) => {
        if (!active) return
        const usableContents = contentsRes.items.filter(
          (c) => c.status !== 'ARCHIVED',
        )
        const activeSites = siteRows.filter((s) => s.isPublishingActive)
        setLiveContents(usableContents)
        setLiveSocial(socialRows)
        setLiveSites(activeSites)
        setSelectedContentId(usableContents[0]?.id ?? '')
        const defaults: string[] = []
        if (socialRows[0]) defaults.push(`social:${socialRows[0].id}`)
        else if (activeSites[0]) defaults.push(`site:${activeSites[0].id}`)
        setSelectedTargetKeys(defaults)
      })
      .catch((err) => {
        if (!active) return
        setError(
          getApiErrorMessage(err, 'Failed to load content or destinations.'),
        )
      })
      .finally(() => {
        if (active) setLoadingLive(false)
      })

    return () => {
      active = false
    }
  }, [scheduleOpen, scheduleDefaults])

  const editable = posts.filter(
    (p) =>
      p.status === 'draft' || p.status === 'scheduled' || p.status === 'failed',
  )
  const pick = (id: string) => {
    setPostId(id)
    const p = posts.find((x) => x.id === id)
    if (p) {
      setHeadline(p.headline)
      setPlatforms(p.platforms)
    }
  }
  const toggleMockPlatform = (p: Platform) =>
    setPlatforms((s) =>
      s.includes(p) ? s.filter((x) => x !== p) : [...s, p],
    )
  const toggleLiveTarget = (key: string) =>
    setSelectedTargetKeys((s) =>
      s.includes(key) ? s.filter((x) => x !== key) : [...s, key],
    )

  const submit = async () => {
    const when = new Date(`${date}T${time}`)
    if (isNaN(when.getTime())) {
      return setError('Choose a valid date and time.')
    }
    if (when.getTime() < Date.now()) {
      return setError('Scheduled time must be in the future.')
    }
    const scheduledAt = when.toISOString()

    if (isMockMode) {
      if (postId === 'new' && !headline.trim()) {
        return setError('Enter a headline or choose an existing draft.')
      }
      if (!platforms.length) return setError('Select at least one platform.')
      if (postId === 'new') {
        addPost({
          headline: headline.trim(),
          body: '',
          summary: '',
          category: 'General',
          type: 'Social Post',
          platforms,
          status: 'scheduled',
          scheduledAt,
        })
      } else {
        updatePost(postId, {
          platforms,
          status: 'scheduled',
          scheduledAt,
          error: undefined,
        })
      }
      toast(
        `Scheduled for ${when.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.`,
      )
      closeSchedule()
      return
    }

    if (!selectedContentId) {
      return setError('Select a content item (or create one in Studio first).')
    }
    if (!selectedTargetKeys.length) {
      return setError('Select at least one connected destination.')
    }

    setSubmitting(true)
    setError('')
    try {
      const detail = await contentService.getById(selectedContentId)
      const activeVariantFor = (platform: string) =>
        detail.variants.find(
          (v) =>
            v.platform === platform &&
            v.status !== 'ARCHIVED' &&
            v.status !== 'OUTDATED',
        )?.id ?? null

      const targets: PublishingBatchTargetInput[] = []
      for (const key of selectedTargetKeys) {
        if (key.startsWith('social:')) {
          const id = key.slice('social:'.length)
          const acc = liveSocial.find((s) => s.id === id)
          if (!acc) continue
          targets.push({
            targetType: 'SOCIAL_ACCOUNT',
            socialAccountId: acc.id,
            contentVariantId: activeVariantFor(acc.platform),
          })
        } else if (key.startsWith('site:')) {
          const id = key.slice('site:'.length)
          const site = liveSites.find((s) => s.id === id)
          if (!site) continue
          targets.push({
            targetType: 'WEBSITE_INTEGRATION',
            websiteIntegrationId: site.id,
            contentVariantId: activeVariantFor('WEBSITE'),
          })
        }
      }

      if (!targets.length) {
        setError('No valid connected destination selected.')
        setSubmitting(false)
        return
      }

      await publishingService.createBatch({
        contentId: detail.id,
        sourceVersionId: detail.currentVersionId ?? undefined,
        status: 'SCHEDULED',
        scheduledAt,
        targets,
      })
      notifyPublishingUpdated()
      toast(
        `Scheduled ${targets.length} job${targets.length === 1 ? '' : 's'} for ${when.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.`,
      )
      closeSchedule()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to schedule post.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={scheduleOpen}
      onClose={() => !submitting && closeSchedule()}
      title="Schedule a post"
      description="Choose content, connected destinations, and when it should go live."
      footer={
        <>
          <Button onClick={closeSchedule} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={submitting}
            disabled={!isMockMode && loadingLive}
            onClick={() => void submit()}
          >
            Schedule post
          </Button>
        </>
      }
    >
      {isMockMode ? (
        <div className="space-y-4">
          <Field label="Content">
            <Select value={postId} onChange={(e) => pick(e.target.value)}>
              <option value="new">Create a new quick post…</option>
              {editable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.headline.slice(0, 70)}
                </option>
              ))}
            </Select>
          </Field>
          {postId === 'new' && (
            <Field label="Headline">
              <Input
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="e.g. City council approves new bus routes"
              />
            </Field>
          )}
          <div>
            <span className="mb-1.5 block text-xs font-semibold">Platforms</span>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(platformMeta) as Platform[]).map((p) => {
                const acc = accounts.find((a) => a.platform === p)
                const on = platforms.includes(p)
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => toggleMockPlatform(p)}
                    aria-pressed={on}
                    className={cn(
                      'flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors',
                      on
                        ? 'border-brand bg-brand-soft text-brand-strong'
                        : 'border-line hover:bg-subtle',
                    )}
                  >
                    <PlatformIcon platform={p} size={22} />
                    {platformMeta[p].label}
                    {acc?.status !== 'connected' && (
                      <span className="text-[10px] text-warning">
                        needs account
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date">
              <Input
                type="date"
                value={date}
                min={toDateInput(new Date())}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
            <Field label="Time">
              <Input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </Field>
          </div>
          {error && (
            <p
              role="alert"
              className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger"
            >
              {error}
            </p>
          )}
        </div>
      ) : loadingLive ? (
        <div className="space-y-3">
          <Skeleton className="h-10 w-full rounded-lg" />
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      ) : (
        <div className="space-y-4">
          <Field label="Content">
            {liveContents.length === 0 ? (
              <p className="rounded-lg bg-subtle px-3 py-2.5 text-xs text-muted">
                No non-archived content found.{' '}
                <Link
                  to="/studio"
                  onClick={closeSchedule}
                  className="font-semibold text-brand hover:underline"
                >
                  Create content in Studio
                </Link>{' '}
                first.
              </p>
            ) : (
              <Select
                value={selectedContentId}
                onChange={(e) => setSelectedContentId(e.target.value)}
              >
                {liveContents.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title.slice(0, 75)} ({c.status})
                  </option>
                ))}
              </Select>
            )}
          </Field>

          <div>
            <span className="mb-1.5 block text-xs font-semibold">
              Connected Destinations
            </span>
            {liveSocial.length === 0 && liveSites.length === 0 ? (
              <p className="rounded-lg bg-subtle px-3 py-2.5 text-xs text-muted">
                No connected accounts or active websites yet. Connect one in{' '}
                <Link
                  to="/accounts"
                  onClick={closeSchedule}
                  className="font-semibold text-brand hover:underline"
                >
                  Social Accounts
                </Link>{' '}
                or{' '}
                <Link
                  to="/websites"
                  onClick={closeSchedule}
                  className="font-semibold text-brand hover:underline"
                >
                  Website Integration
                </Link>
                .
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {liveSocial.map((acc) => {
                  const key = `social:${acc.id}`
                  const on = selectedTargetKeys.includes(key)
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleLiveTarget(key)}
                      aria-pressed={on}
                      className={cn(
                        'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors',
                        on
                          ? 'border-brand bg-brand-soft text-brand-strong'
                          : 'border-line hover:bg-subtle',
                      )}
                    >
                      <ContentPlatformIcon platform={acc.platform} size={18} />
                      <span>{acc.displayName}</span>
                      {on && <Check className="h-3.5 w-3.5" />}
                    </button>
                  )
                })}
                {liveSites.map((site) => {
                  const key = `site:${site.id}`
                  const on = selectedTargetKeys.includes(key)
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleLiveTarget(key)}
                      aria-pressed={on}
                      className={cn(
                        'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors',
                        on
                          ? 'border-brand bg-brand-soft text-brand-strong'
                          : 'border-line hover:bg-subtle',
                      )}
                    >
                      <Globe className="h-4 w-4 text-brand" />
                      <span>{site.name}</span>
                      <Badge className="bg-surface text-[10px] text-muted">
                        Web
                      </Badge>
                      {on && <Check className="h-3.5 w-3.5" />}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Date">
              <Input
                type="date"
                value={date}
                min={toDateInput(new Date())}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
            <Field label="Time">
              <Input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </Field>
          </div>
          {error && (
            <p
              role="alert"
              className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger"
            >
              {error}
            </p>
          )}
        </div>
      )}
    </Modal>
  )
}
