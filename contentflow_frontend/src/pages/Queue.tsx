import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  CalendarClock,
  CalendarX,
  Clock,
  Eye,
  RotateCcw,
  Rocket,
  Send,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  PageHeader,
  PlatformStack,
  Skeleton,
  StatusBadge,
  Tabs,
  Thumb,
} from '@/components/ui/primitives'
import { ConfirmDialog, Modal } from '@/components/ui/overlays'
import { PostPreviewModal } from '@/components/shared/PostPreviewModal'
import { ContentPlatformIcon } from '@/features/content/components'
import { getApiErrorMessage } from '@/features/content/hooks/useContentList'
import {
  extractJobBodyText,
  extractJobExcerpt,
  extractJobTargetName,
  extractJobTitle,
  toLocalDateTimeInput,
} from '@/features/publishing/job-helpers'
import {
  PUBLISHING_UPDATED_EVENT,
  notifyPublishingUpdated,
  type PublishingJobRecord,
} from '@/features/publishing/types'
import { isMockMode } from '@/services/api-client'
import { publishingService } from '@/services/publishing.service'
import { useApp } from '@/store/AppContext'
import type { Post } from '@/types'
import { fmtDate, fmtDateTime, fmtTime, timeAgo } from '@/lib/utils'

const QUEUE_STATUS_META: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: 'Draft', cls: 'bg-subtle text-muted' },
  SCHEDULED: { label: 'Scheduled', cls: 'bg-brand-soft text-brand-strong' },
  QUEUED: { label: 'Queued', cls: 'bg-brand-soft text-brand-strong' },
  PUBLISHING: { label: 'Publishing', cls: 'bg-accent/15 text-warning' },
  FAILED: { label: 'Failed', cls: 'bg-danger/10 text-danger' },
}

export default function Queue() {
  const { posts, updatePost, openSchedule, toast } = useApp()
  const [tab, setTab] = useState<'all' | 'scheduled' | 'failed'>('all')
  const [cancelMock, setCancelMock] = useState<Post | null>(null)
  const [previewMock, setPreviewMock] = useState<Post | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  // Live mode state
  const [liveJobs, setLiveJobs] = useState<PublishingJobRecord[]>([])
  const [loading, setLoading] = useState(!isMockMode)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [cancelJob, setCancelJob] = useState<PublishingJobRecord | null>(null)
  const [previewJob, setPreviewJob] = useState<PublishingJobRecord | null>(null)
  const [editJob, setEditJob] = useState<PublishingJobRecord | null>(null)
  const [when, setWhen] = useState('')

  const loadLive = useCallback(async () => {
    if (isMockMode) return
    setLoading(true)
    setLoadError(null)
    try {
      const res = await publishingService.listJobs({
        limit: 100,
        sortBy: 'scheduledAt',
      })
      setLiveJobs(
        res.items.filter(
          (j) =>
            j.status === 'DRAFT' ||
            j.status === 'SCHEDULED' ||
            j.status === 'QUEUED' ||
            j.status === 'PUBLISHING' ||
            j.status === 'FAILED',
        ),
      )
    } catch (err) {
      setLoadError(
        getApiErrorMessage(err, 'Failed to load publishing queue.'),
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadLive()
  }, [loadLive])

  useEffect(() => {
    if (isMockMode) return
    const handler = () => void loadLive()
    window.addEventListener(PUBLISHING_UPDATED_EVENT, handler)
    return () => window.removeEventListener(PUBLISHING_UPDATED_EVENT, handler)
  }, [loadLive])

  // Live actions
  const publishLiveJob = async (job: PublishingJobRecord) => {
    setBusy(job.id)
    try {
      if (job.status === 'FAILED') {
        await publishingService.retryJob(job.id)
      }
      await publishingService.publishNow(job.id)
      await loadLive()
      notifyPublishingUpdated()
      toast(`Published “${extractJobTitle(job).slice(0, 40)}” to ${extractJobTargetName(job)}.`)
    } catch (err) {
      toast(getApiErrorMessage(err, 'Failed to publish job.'), 'error')
    } finally {
      setBusy(null)
    }
  }

  const saveEditSchedule = async () => {
    if (!editJob) return
    if (!when || new Date(when).getTime() < Date.now()) {
      toast('Choose a time in the future.', 'error')
      return
    }
    setBusy(editJob.id)
    try {
      await publishingService.updateJob(editJob.id, {
        status: 'SCHEDULED',
        scheduledAt: new Date(when).toISOString(),
      })
      await loadLive()
      notifyPublishingUpdated()
      setEditJob(null)
      toast('Schedule updated.')
    } catch (err) {
      toast(getApiErrorMessage(err, 'Failed to update schedule.'), 'error')
    } finally {
      setBusy(null)
    }
  }

  const confirmCancelLive = async () => {
    if (!cancelJob) return
    try {
      await publishingService.cancelJob(cancelJob.id)
      await loadLive()
      notifyPublishingUpdated()
      toast('Scheduled post cancelled.', 'info')
    } catch (err) {
      toast(getApiErrorMessage(err, 'Failed to cancel post.'), 'error')
    }
  }

  // Mock actions
  const mockQueue = useMemo(
    () =>
      posts
        .filter((p) => p.status === 'scheduled' || p.status === 'failed')
        .sort(
          (a, b) =>
            +new Date(a.scheduledAt ?? 0) - +new Date(b.scheduledAt ?? 0),
        ),
    [posts],
  )
  const mockList = mockQueue.filter((p) => tab === 'all' || p.status === tab)
  const mockFailed = mockQueue.filter((p) => p.status === 'failed').length

  const retryMock = (p: Post) => {
    setBusy(p.id)
    setTimeout(() => {
      updatePost(p.id, {
        status: 'published',
        publishedAt: new Date().toISOString(),
        scheduledAt: undefined,
        error: undefined,
        metrics: { reach: 0, likes: 0, comments: 0, shares: 0 },
      })
      setBusy(null)
      toast('Published successfully.')
    }, 800)
  }

  if (!isMockMode) {
    const failedCount = liveJobs.filter((j) => j.status === 'FAILED').length
    const list = liveJobs.filter((j) =>
      tab === 'all'
        ? true
        : tab === 'failed'
          ? j.status === 'FAILED'
          : j.status !== 'FAILED',
    )

    if (loading) {
      return (
        <div className="space-y-4">
          <PageHeader
            title="Publishing Queue"
            text="Loading upcoming publishing jobs…"
          />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      )
    }

    if (loadError) {
      return (
        <div>
          <PageHeader
            title="Publishing Queue"
            text="Everything waiting to go live, in publishing order."
          />
          <Card>
            <ErrorState
              title="Could not load publishing queue"
              text={loadError}
              onRetry={() => void loadLive()}
            />
          </Card>
        </div>
      )
    }

    return (
      <div>
        <PageHeader
          title="Publishing Queue"
          text="Everything waiting to go live across social accounts and websites."
          actions={
            <Button
              variant="primary"
              icon={CalendarClock}
              onClick={() => openSchedule()}
            >
              Schedule post
            </Button>
          }
        />
        {failedCount > 0 && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
            <p>
              <strong className="text-danger">
                {failedCount} job{failedCount > 1 ? 's' : ''} failed to publish.
              </strong>{' '}
              Review the error and retry.
            </p>
          </div>
        )}
        <Tabs
          className="mb-4"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'all', label: `All (${liveJobs.length})` },
            {
              id: 'scheduled',
              label: `Scheduled & Queued (${liveJobs.length - failedCount})`,
            },
            { id: 'failed', label: `Failed (${failedCount})` },
          ]}
        />

        <Card className="overflow-hidden">
          {list.length === 0 ? (
            <EmptyState
              icon={Send}
              title={tab === 'failed' ? 'No failed jobs' : 'Your queue is empty'}
              text={
                tab === 'failed'
                  ? 'Everything published cleanly.'
                  : 'Schedule content from Studio or the Schedule button and it will appear here.'
              }
              action={
                <Button variant="primary" onClick={() => openSchedule()}>
                  Schedule post
                </Button>
              }
            />
          ) : (
            <ul className="divide-y divide-line">
              {list.map((job) => {
                const sm =
                  QUEUE_STATUS_META[job.status] ?? QUEUE_STATUS_META.DRAFT
                const title = extractJobTitle(job)
                return (
                  <li
                    key={job.id}
                    className="flex flex-col gap-3 p-4 transition-colors hover:bg-subtle/50 lg:flex-row lg:items-center"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <ContentPlatformIcon platform={job.platform} size={36} />
                      <div className="min-w-0">
                        <p className="line-clamp-2 text-sm font-semibold text-ink">
                          {title}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {extractJobTargetName(job)} · v
                          {job.sourceVersion.versionNumber}
                          {job.contentVariant ? ' · Variant' : ' · Original'}
                        </p>
                        {job.errorMessage && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-danger">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                            {job.errorMessage}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 lg:w-[340px] lg:flex-nowrap">
                      <div className="min-w-[150px] text-sm">
                        {job.scheduledAt ? (
                          <>
                            <p className="flex items-center gap-1.5 font-medium">
                              <Clock className="h-3.5 w-3.5 text-muted" />
                              {fmtDate(job.scheduledAt)} ·{' '}
                              {fmtTime(job.scheduledAt)}
                            </p>
                            <p className="text-xs text-muted">
                              {timeAgo(job.scheduledAt)}
                            </p>
                          </>
                        ) : (
                          <p className="text-xs text-muted">Ready to dispatch</p>
                        )}
                      </div>
                      <Badge className={sm.cls}>{sm.label}</Badge>
                    </div>
                    <div className="flex items-center gap-1 lg:justify-end">
                      {job.status === 'FAILED' ? (
                        <Button
                          size="sm"
                          variant="primary"
                          icon={RotateCcw}
                          loading={busy === job.id}
                          onClick={() => void publishLiveJob(job)}
                        >
                          Retry
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          icon={Rocket}
                          loading={busy === job.id}
                          disabled={job.status === 'PUBLISHING'}
                          onClick={() => void publishLiveJob(job)}
                        >
                          Publish now
                        </Button>
                      )}
                      <IconButton
                        icon={CalendarClock}
                        label="Edit schedule"
                        onClick={() => {
                          setEditJob(job)
                          setWhen(toLocalDateTimeInput(job.scheduledAt))
                        }}
                      />
                      <IconButton
                        icon={Eye}
                        label="Preview"
                        onClick={() => setPreviewJob(job)}
                      />
                      <IconButton
                        icon={CalendarX}
                        label="Cancel job"
                        className="hover:text-danger"
                        onClick={() => setCancelJob(job)}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        <Modal
          open={!!editJob}
          onClose={() => setEditJob(null)}
          title="Edit schedule"
          description={editJob ? extractJobTitle(editJob) : ''}
          footer={
            <>
              <Button onClick={() => setEditJob(null)}>Cancel</Button>
              <Button
                variant="primary"
                loading={!!editJob && busy === editJob.id}
                onClick={() => void saveEditSchedule()}
              >
                Save schedule
              </Button>
            </>
          }
        >
          <Field label="Publish at">
            <Input
              type="datetime-local"
              value={when}
              onChange={(e) => setWhen(e.target.value)}
            />
          </Field>
        </Modal>

        <Modal
          open={!!previewJob}
          onClose={() => setPreviewJob(null)}
          title={previewJob ? extractJobTitle(previewJob) : 'Preview'}
          description={
            previewJob
              ? `${extractJobTargetName(previewJob)} · ${previewJob.scheduledAt ? fmtDateTime(previewJob.scheduledAt) : previewJob.status}`
              : ''
          }
        >
          {previewJob && (
            <div className="space-y-3 text-sm">
              <div className="flex items-center gap-2">
                <ContentPlatformIcon platform={previewJob.platform} size={24} />
                <Badge className="bg-subtle text-ink">
                  {previewJob.platform}
                </Badge>
                <Badge className="bg-brand-soft text-brand-strong">
                  v{previewJob.sourceVersion.versionNumber}
                </Badge>
              </div>
              <p className="text-muted">
                {extractJobExcerpt(previewJob) || 'No excerpt.'}
              </p>
              <div className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line bg-subtle/40 p-3.5 text-xs leading-relaxed text-ink">
                {extractJobBodyText(previewJob) || 'Empty body snapshot.'}
              </div>
            </div>
          )}
        </Modal>

        <ConfirmDialog
          open={!!cancelJob}
          onClose={() => setCancelJob(null)}
          danger
          title="Cancel this publishing job?"
          confirmLabel="Cancel job"
          text="The job will be marked Cancelled and will not be published."
          onConfirm={() => void confirmCancelLive()}
        />
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Publishing Queue"
        text="Everything waiting to go live, in publishing order."
        actions={
          <Button
            variant="primary"
            icon={CalendarClock}
            onClick={() => openSchedule()}
          >
            Schedule post
          </Button>
        }
      />
      {mockFailed > 0 && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
          <p>
            <strong className="text-danger">
              {mockFailed} post{mockFailed > 1 ? 's' : ''} failed to publish.
            </strong>{' '}
            Review the error and retry.
          </p>
        </div>
      )}
      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'all', label: `All (${mockQueue.length})` },
          {
            id: 'scheduled',
            label: `Scheduled (${mockQueue.length - mockFailed})`,
          },
          { id: 'failed', label: `Failed (${mockFailed})` },
        ]}
      />

      <Card className="overflow-hidden">
        {mockList.length === 0 ? (
          <EmptyState
            icon={Send}
            title={tab === 'failed' ? 'No failed posts' : 'Your queue is empty'}
            text={
              tab === 'failed'
                ? 'Everything published successfully.'
                : 'Schedule a post and it will appear here.'
            }
            action={
              <Button variant="primary" onClick={() => openSchedule()}>
                Schedule post
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {mockList.map((p) => (
              <li
                key={p.id}
                className="flex flex-col gap-3 p-4 transition-colors hover:bg-subtle/50 lg:flex-row lg:items-center"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Thumb id={p.id} className="hidden h-14 w-20 sm:flex" />
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-sm font-semibold">
                      {p.headline}
                    </p>
                    {p.error && (
                      <p className="mt-1 flex items-center gap-1 text-xs text-danger">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        {p.error}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 lg:w-[430px] lg:flex-nowrap">
                  <PlatformStack platforms={p.platforms} />
                  <div className="min-w-[110px] text-sm">
                    <p className="flex items-center gap-1.5 font-medium">
                      <Clock className="h-3.5 w-3.5 text-muted" />
                      {fmtDate(p.scheduledAt)} · {fmtTime(p.scheduledAt)}
                    </p>
                    <p className="text-xs text-muted">
                      {timeAgo(p.scheduledAt!)}
                    </p>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
                <div className="flex items-center gap-1 lg:justify-end">
                  {p.status === 'failed' ? (
                    <Button
                      size="sm"
                      variant="primary"
                      icon={RotateCcw}
                      loading={busy === p.id}
                      onClick={() => retryMock(p)}
                    >
                      Retry
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      icon={Rocket}
                      loading={busy === p.id}
                      onClick={() => retryMock(p)}
                    >
                      Publish now
                    </Button>
                  )}
                  <IconButton
                    icon={CalendarClock}
                    label="Edit schedule"
                    onClick={() => openSchedule(p)}
                  />
                  <IconButton
                    icon={Eye}
                    label="Preview"
                    onClick={() => setPreviewMock(p)}
                  />
                  <IconButton
                    icon={CalendarX}
                    label="Cancel scheduled post"
                    className="hover:text-danger"
                    onClick={() => setCancelMock(p)}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <PostPreviewModal
        post={previewMock}
        onClose={() => setPreviewMock(null)}
      />
      <ConfirmDialog
        open={!!cancelMock}
        onClose={() => setCancelMock(null)}
        danger
        title="Cancel this scheduled post?"
        confirmLabel="Cancel post"
        text="The post will be moved back to drafts and won’t be published."
        onConfirm={() => {
          const c = cancelMock!
          updatePost(c.id, {
            status: 'draft',
            scheduledAt: undefined,
            error: undefined,
          })
          toast('Schedule cancelled. Moved to drafts.', 'info')
        }}
      />
    </div>
  )
}
