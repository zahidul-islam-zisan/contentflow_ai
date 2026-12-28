import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CalendarClock,
  CalendarX,
  ChevronLeft,
  ChevronRight,
  Eye,
  Pencil,
  Plus,
  Rocket,
  RotateCcw,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  PlatformIcon,
  StatusBadge,
  Tabs,
  Thumb,
} from '@/components/ui/primitives'
import { Drawer } from '@/components/ui/overlays'
import { PostPreviewModal } from '@/components/shared/PostPreviewModal'
import { ContentPlatformIcon } from '@/features/content/components'
import { CONTENT_PLATFORM_META } from '@/features/content/lib/content-meta'
import { getApiErrorMessage } from '@/features/content/hooks/useContentList'
import type { ContentPlatform } from '@/features/content/types'
import {
  extractJobExcerpt,
  extractJobTargetName,
  extractJobTitle,
} from '@/features/publishing/job-helpers'
import {
  PUBLISHING_UPDATED_EVENT,
  notifyPublishingUpdated,
  type PublishingJobRecord,
} from '@/features/publishing/types'
import { isMockMode } from '@/services/api-client'
import { publishingService } from '@/services/publishing.service'
import { useApp } from '@/store/AppContext'
import type { Platform, Post } from '@/types'
import {
  cn,
  fmtDateTime,
  fmtTime,
  platformMeta,
  postDate,
  sameDay,
  statusMeta,
} from '@/lib/utils'

type View = 'month' | 'week' | 'day'
const startOfWeek = (d: Date) => {
  const x = new Date(d)
  x.setDate(x.getDate() - x.getDay())
  x.setHours(0, 0, 0, 0)
  return x
}
const addDays = (d: Date, n: number) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}
const dows = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const LIVE_PLATFORMS: ContentPlatform[] = [
  'FACEBOOK',
  'INSTAGRAM',
  'LINKEDIN',
  'WEBSITE',
]

function jobDate(job: PublishingJobRecord): string {
  return job.scheduledAt ?? job.publishedAt ?? job.updatedAt
}

function MockChip({
  p,
  onClick,
  compact,
}: {
  p: Post
  onClick: () => void
  compact?: boolean
}) {
  const c = platformMeta[p.platforms[0]].color
  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      title={p.headline}
      className="flex w-full items-center gap-1.5 truncate rounded-md border-l-[3px] px-1.5 py-1 text-left text-[11px] font-medium leading-tight transition-opacity hover:opacity-80"
      style={{
        borderColor: c,
        background: platformMeta[p.platforms[0]].bg,
        opacity: p.status === 'published' ? 0.75 : 1,
      }}
    >
      <span className="flex shrink-0 -space-x-0.5">
        {p.platforms.map((pl) => (
          <span
            key={pl}
            className="h-1.5 w-1.5 rounded-full ring-1 ring-surface"
            style={{ background: platformMeta[pl].color }}
          />
        ))}
      </span>
      {!compact && (
        <span className="shrink-0 text-muted">
          {fmtTime(postDate(p)).replace(' ', '').toLowerCase()}
        </span>
      )}
      <span className="truncate">{p.headline}</span>
      {p.status === 'failed' && (
        <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-danger" />
      )}
    </button>
  )
}

function LiveChip({
  job,
  onClick,
}: {
  job: PublishingJobRecord
  onClick: () => void
}) {
  const meta = CONTENT_PLATFORM_META[job.platform]
  const title = extractJobTitle(job)
  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      title={`${meta.label}: ${title}`}
      className="flex w-full items-center gap-1.5 truncate rounded-md border-l-[3px] px-1.5 py-1 text-left text-[11px] font-medium leading-tight transition-opacity hover:opacity-80"
      style={{
        borderColor: meta.color,
        background: meta.bg,
        opacity: job.status === 'PUBLISHED' ? 0.75 : 1,
      }}
    >
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ background: meta.color }}
      />
      <span className="shrink-0 text-muted">
        {fmtTime(jobDate(job)).replace(' ', '').toLowerCase()}
      </span>
      <span className="truncate">{title}</span>
      {job.status === 'FAILED' && (
        <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-danger" />
      )}
    </button>
  )
}

export default function CalendarPage() {
  const { posts, openSchedule, updatePost, toast } = useApp()
  const nav = useNavigate()
  const [view, setView] = useState<View>('month')
  const [cursor, setCursor] = useState(() => new Date())
  const [selMock, setSelMock] = useState<Post | null>(null)
  const [preview, setPreview] = useState<Post | null>(null)
  const [pf, setPf] = useState<ContentPlatform | 'all'>('all')
  const [liveJobs, setLiveJobs] = useState<PublishingJobRecord[]>([])
  const [selJob, setSelJob] = useState<PublishingJobRecord | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const today = new Date()

  const days = useMemo(() => {
    if (view === 'day') return [cursor]
    if (view === 'week') {
      const s = startOfWeek(cursor)
      return Array.from({ length: 7 }, (_, i) => addDays(s, i))
    }
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
    const s = startOfWeek(first)
    return Array.from({ length: 42 }, (_, i) => addDays(s, i))
  }, [view, cursor])

  const loadLive = useCallback(async () => {
    if (isMockMode) return
    const from = new Date(days[0])
    from.setHours(0, 0, 0, 0)
    const to = new Date(days[days.length - 1])
    to.setHours(23, 59, 59, 999)
    try {
      const res = await publishingService.getCalendar({
        from: from.toISOString(),
        to: to.toISOString(),
        platform: pf === 'all' ? undefined : pf,
      })
      setLiveJobs(res.items.filter((j) => j.status !== 'CANCELLED'))
    } catch (err) {
      toast(
        getApiErrorMessage(err, 'Failed to load calendar schedule.'),
        'error',
      )
    }
  }, [days, pf, toast])

  useEffect(() => {
    void loadLive()
  }, [loadLive])

  useEffect(() => {
    if (isMockMode) return
    const handler = () => void loadLive()
    window.addEventListener(PUBLISHING_UPDATED_EVENT, handler)
    return () => window.removeEventListener(PUBLISHING_UPDATED_EVENT, handler)
  }, [loadLive])

  const mockDated = useMemo(
    () =>
      posts.filter(
        (p) =>
          (p.scheduledAt || p.publishedAt) &&
          (pf === 'all' ||
            p.platforms.includes(pf.toLowerCase() as Platform)),
      ),
    [posts, pf],
  )
  const mockForDay = (d: Date) =>
    mockDated
      .filter((p) => sameDay(new Date(postDate(p)), d))
      .sort((a, b) => +new Date(postDate(a)) - +new Date(postDate(b)))

  const liveForDay = (d: Date) =>
    liveJobs
      .filter((j) => sameDay(new Date(jobDate(j)), d))
      .sort((a, b) => +new Date(jobDate(a)) - +new Date(jobDate(b)))

  const move = (dir: number) => {
    const d = new Date(cursor)
    if (view === 'month') d.setMonth(d.getMonth() + dir, 1)
    else d.setDate(d.getDate() + dir * (view === 'week' ? 7 : 1))
    setCursor(d)
  }

  const title =
    view === 'month'
      ? cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      : view === 'week'
        ? `${days[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${days[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
        : cursor.toLocaleDateString('en-US', {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })

  const create = (d: Date) => {
    const x = new Date(d)
    x.setHours(10, 0, 0, 0)
    if (x.getTime() < Date.now()) x.setTime(Date.now() + 3600_000)
    openSchedule({ scheduledAt: x.toISOString() })
  }

  const monthCount = isMockMode
    ? mockDated.filter((p) => {
        const d = new Date(postDate(p))
        return (
          d.getMonth() === cursor.getMonth() &&
          d.getFullYear() === cursor.getFullYear()
        )
      }).length
    : liveJobs.filter((j) => {
        const d = new Date(jobDate(j))
        return (
          d.getMonth() === cursor.getMonth() &&
          d.getFullYear() === cursor.getFullYear()
        )
      }).length

  const handlePublishLive = async (job: PublishingJobRecord) => {
    setBusyId(job.id)
    try {
      if (job.status === 'FAILED') await publishingService.retryJob(job.id)
      await publishingService.publishNow(job.id)
      await loadLive()
      notifyPublishingUpdated()
      setSelJob(null)
      toast(`Published “${extractJobTitle(job).slice(0, 40)}”.`)
    } catch (err) {
      toast(getApiErrorMessage(err, 'Publish failed.'), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleCancelLive = async (job: PublishingJobRecord) => {
    setBusyId(job.id)
    try {
      await publishingService.cancelJob(job.id)
      await loadLive()
      notifyPublishingUpdated()
      setSelJob(null)
      toast('Scheduled job cancelled.', 'info')
    } catch (err) {
      toast(getApiErrorMessage(err, 'Cancel failed.'), 'error')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div>
      <PageHeader
        title="Content Calendar"
        text="Your complete publishing schedule at a glance."
        actions={
          <Button variant="primary" icon={Plus} onClick={() => openSchedule()}>
            Create post
          </Button>
        }
      />

      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="secondary"
            aria-label="Previous"
            onClick={() => move(-1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            size="icon"
            variant="secondary"
            aria-label="Next"
            onClick={() => move(1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="secondary" onClick={() => setCursor(new Date())}>
            Today
          </Button>
        </div>
        <h3 className="min-w-0 flex-1 truncate font-display text-lg font-bold">
          {title}
        </h3>
        <div className="hidden items-center gap-3 text-xs text-muted md:flex">
          {(isMockMode
            ? (['FACEBOOK', 'INSTAGRAM', 'LINKEDIN'] as ContentPlatform[])
            : LIVE_PLATFORMS
          ).map((p) => (
            <button
              key={p}
              onClick={() => setPf(pf === p ? 'all' : p)}
              aria-pressed={pf === p}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-subtle',
                pf === p && 'bg-subtle text-ink',
              )}
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: CONTENT_PLATFORM_META[p].color }}
              />
              {CONTENT_PLATFORM_META[p].label}
            </button>
          ))}
        </div>
        <Tabs
          value={view}
          onChange={setView}
          tabs={[
            { id: 'month', label: 'Month' },
            { id: 'week', label: 'Week' },
            { id: 'day', label: 'Day' },
          ]}
        />
      </Card>

      {view === 'month' && (
        <Card className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-line bg-subtle/50 text-center text-xs font-semibold uppercase tracking-wide text-muted">
            {dows.map((d) => (
              <div key={d} className="py-2.5">
                <span className="hidden sm:inline">{d}</span>
                <span className="sm:hidden">{d[0]}</span>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d, i) => {
              const out = d.getMonth() !== cursor.getMonth()
              const isToday = sameDay(d, today)
              const mItems = isMockMode ? mockForDay(d) : []
              const lItems = isMockMode ? [] : liveForDay(d)
              const total = isMockMode ? mItems.length : lItems.length
              return (
                <div
                  key={i}
                  onClick={() => create(d)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && create(d)}
                  aria-label={`${d.toDateString()}, ${total} posts`}
                  className={cn(
                    'group min-h-[64px] cursor-pointer border-b border-r border-line p-1 transition-colors hover:bg-subtle/60 sm:min-h-[112px] sm:p-1.5',
                    out && 'bg-subtle/40 text-muted',
                    (i + 1) % 7 === 0 && 'border-r-0',
                    i >= 35 && 'border-b-0',
                  )}
                >
                  <div className="mb-1 flex items-center justify-between">
                    <span
                      className={cn(
                        'flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold',
                        isToday
                          ? 'bg-brand text-[rgb(var(--on-brand))]'
                          : out
                            ? 'text-muted'
                            : 'text-ink',
                      )}
                    >
                      {d.getDate()}
                    </span>
                    <Plus className="hidden h-3.5 w-3.5 text-muted opacity-0 group-hover:opacity-100 sm:block" />
                  </div>
                  <div className="hidden space-y-1 sm:block">
                    {isMockMode
                      ? mItems
                          .slice(0, 3)
                          .map((p) => (
                            <MockChip
                              key={p.id}
                              p={p}
                              onClick={() => setSelMock(p)}
                            />
                          ))
                      : lItems
                          .slice(0, 3)
                          .map((j) => (
                            <LiveChip
                              key={j.id}
                              job={j}
                              onClick={() => setSelJob(j)}
                            />
                          ))}
                    {total > 3 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          setCursor(d)
                          setView('day')
                        }}
                        className="px-1 text-[11px] font-medium text-brand hover:underline"
                      >
                        +{total - 3} more
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-0.5 px-0.5 sm:hidden">
                    {isMockMode
                      ? mItems.slice(0, 4).map((p) => (
                          <span
                            key={p.id}
                            className="h-1.5 w-1.5 rounded-full"
                            style={{
                              background: platformMeta[p.platforms[0]].color,
                            }}
                          />
                        ))
                      : lItems.slice(0, 4).map((j) => (
                          <span
                            key={j.id}
                            className="h-1.5 w-1.5 rounded-full"
                            style={{
                              background: CONTENT_PLATFORM_META[j.platform].color,
                            }}
                          />
                        ))}
                  </div>
                </div>
              )
            })}
          </div>
        </Card>
      )}

      {view === 'week' && (
        <div className="grid gap-3 md:grid-cols-7">
          {days.map((d) => {
            const isToday = sameDay(d, today)
            const mItems = isMockMode ? mockForDay(d) : []
            const lItems = isMockMode ? [] : liveForDay(d)
            const empty = isMockMode ? !mItems.length : !lItems.length
            return (
              <Card
                key={d.toISOString()}
                className={cn(
                  'flex min-h-[120px] flex-col p-2.5 md:min-h-[360px]',
                  isToday && 'ring-2 ring-brand/40',
                )}
              >
                <div className="mb-2 flex items-baseline justify-between md:block">
                  <p className="text-xs font-semibold uppercase text-muted">
                    {dows[d.getDay()]}
                  </p>
                  <p
                    className={cn(
                      'font-display text-xl font-bold',
                      isToday && 'text-brand',
                    )}
                  >
                    {d.getDate()}
                  </p>
                </div>
                <div className="flex-1 space-y-1.5">
                  {isMockMode
                    ? mItems.map((p) => (
                        <MockChip
                          key={p.id}
                          p={p}
                          onClick={() => setSelMock(p)}
                        />
                      ))
                    : lItems.map((j) => (
                        <LiveChip
                          key={j.id}
                          job={j}
                          onClick={() => setSelJob(j)}
                        />
                      ))}
                  {empty && <p className="text-xs text-muted">No posts</p>}
                </div>
                <button
                  onClick={() => create(d)}
                  className="mt-2 flex items-center justify-center gap-1 rounded-md border border-dashed border-line py-1 text-xs text-muted hover:border-brand hover:text-brand"
                >
                  <Plus className="h-3 w-3" />
                  Add
                </button>
              </Card>
            )
          })}
        </div>
      )}

      {view === 'day' && (
        <Card>
          {(isMockMode ? mockForDay(cursor).length : liveForDay(cursor).length) ===
          0 ? (
            <EmptyState
              icon={CalendarClock}
              title="Nothing scheduled for this day"
              text="Create a post to start filling your schedule."
              action={
                <Button
                  variant="primary"
                  icon={Plus}
                  onClick={() => create(cursor)}
                >
                  Schedule a post
                </Button>
              }
            />
          ) : isMockMode ? (
            <ul className="divide-y divide-line">
              {mockForDay(cursor).map((p) => (
                <li key={p.id}>
                  <button
                    onClick={() => setSelMock(p)}
                    className="flex w-full items-center gap-4 p-4 text-left hover:bg-subtle/60"
                  >
                    <span className="w-16 shrink-0 text-sm font-semibold">
                      {fmtTime(postDate(p))}
                    </span>
                    <Thumb id={p.id} className="hidden h-12 w-16 sm:flex" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">
                        {p.headline}
                      </span>
                      <span className="mt-1 flex gap-1">
                        {p.platforms.map((pl) => (
                          <PlatformIcon key={pl} platform={pl} size={20} />
                        ))}
                      </span>
                    </span>
                    <StatusBadge status={p.status} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="divide-y divide-line">
              {liveForDay(cursor).map((j) => (
                <li key={j.id}>
                  <button
                    onClick={() => setSelJob(j)}
                    className="flex w-full items-center gap-4 p-4 text-left hover:bg-subtle/60"
                  >
                    <span className="w-16 shrink-0 text-sm font-semibold">
                      {fmtTime(jobDate(j))}
                    </span>
                    <ContentPlatformIcon platform={j.platform} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">
                        {extractJobTitle(j)}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {extractJobTargetName(j)}
                      </span>
                    </span>
                    <Badge className="bg-subtle text-ink">{j.status}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      <p className="mt-3 text-xs text-muted">
        {monthCount} post{monthCount === 1 ? '' : 's'} in{' '}
        {cursor.toLocaleDateString('en-US', { month: 'long' })}. Click any day
        to schedule a post.
      </p>

      {/* Live Job Drawer */}
      <Drawer
        open={!!selJob}
        onClose={() => setSelJob(null)}
        title="Publishing job details"
        description={selJob ? fmtDateTime(jobDate(selJob)) : ''}
        footer={
          selJob && (
            <>
              <Button
                icon={Pencil}
                onClick={() => nav(`/studio?id=${selJob.contentId}`)}
              >
                Edit content
              </Button>
              {selJob.status !== 'PUBLISHED' && (
                <>
                  <Button
                    icon={CalendarX}
                    disabled={busyId === selJob.id}
                    onClick={() => void handleCancelLive(selJob)}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    icon={selJob.status === 'FAILED' ? RotateCcw : Rocket}
                    loading={busyId === selJob.id}
                    onClick={() => void handlePublishLive(selJob)}
                  >
                    {selJob.status === 'FAILED' ? 'Retry now' : 'Publish now'}
                  </Button>
                </>
              )}
            </>
          )
        }
      >
        {selJob && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <ContentPlatformIcon platform={selJob.platform} size={28} />
              <Badge className="bg-subtle text-ink">{selJob.status}</Badge>
              <Badge className="bg-brand-soft text-brand-strong">
                v{selJob.sourceVersion.versionNumber}
              </Badge>
            </div>
            <h4 className="font-display text-lg font-bold leading-snug">
              {extractJobTitle(selJob)}
            </h4>
            <p className="text-sm text-muted">
              {extractJobExcerpt(selJob) || 'No excerpt.'}
            </p>
            {selJob.errorMessage && (
              <p className="rounded-lg bg-danger/10 p-3 text-sm text-danger">
                {selJob.errorMessage}
              </p>
            )}
            <dl className="divide-y divide-line rounded-xl border border-line text-sm">
              <div className="flex justify-between p-3">
                <dt className="text-muted">Destination</dt>
                <dd className="font-medium">{extractJobTargetName(selJob)}</dd>
              </div>
              <div className="flex justify-between p-3">
                <dt className="text-muted">Platform</dt>
                <dd>{CONTENT_PLATFORM_META[selJob.platform].label}</dd>
              </div>
              {selJob.externalPostUrl && (
                <div className="flex justify-between gap-3 p-3">
                  <dt className="text-muted">URL</dt>
                  <dd className="truncate font-mono text-xs text-muted">
                    {selJob.externalPostUrl}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        )}
      </Drawer>

      {/* Mock Drawer */}
      <Drawer
        open={!!selMock}
        onClose={() => setSelMock(null)}
        title="Post details"
        description={selMock ? fmtDateTime(postDate(selMock)) : ''}
        footer={
          selMock && (
            <>
              <Button
                icon={Eye}
                onClick={() => {
                  setPreview(selMock)
                  setSelMock(null)
                }}
              >
                Preview
              </Button>
              <Button
                icon={Pencil}
                onClick={() => nav(`/studio?edit=${selMock.id}`)}
              >
                Edit content
              </Button>
              {selMock.status !== 'published' && (
                <Button
                  variant="primary"
                  icon={selMock.status === 'failed' ? RotateCcw : CalendarClock}
                  onClick={() => {
                    if (selMock.status === 'failed') {
                      updatePost(selMock.id, {
                        status: 'scheduled',
                        scheduledAt: new Date(
                          Date.now() + 600_000,
                        ).toISOString(),
                        error: undefined,
                      })
                      toast('Retry queued for 10 minutes from now.')
                      setSelMock(null)
                    } else {
                      openSchedule(selMock)
                      setSelMock(null)
                    }
                  }}
                >
                  {selMock.status === 'failed' ? 'Retry' : 'Reschedule'}
                </Button>
              )}
            </>
          )
        }
      >
        {selMock && (
          <div className="space-y-4">
            <Thumb
              id={selMock.id}
              label={selMock.category}
              className="h-40 w-full"
            />
            <div className="flex items-center gap-2">
              <StatusBadge status={selMock.status} />
              <span className="text-xs text-muted">{selMock.type}</span>
            </div>
            <h4 className="font-display text-lg font-bold leading-snug">
              {selMock.headline}
            </h4>
            <p className="text-sm text-muted">{selMock.summary}</p>
            {selMock.error && (
              <p className="rounded-lg bg-danger/10 p-3 text-sm text-danger">
                {selMock.error}
              </p>
            )}
            <dl className="divide-y divide-line rounded-xl border border-line text-sm">
              <div className="flex justify-between p-3">
                <dt className="text-muted">Status</dt>
                <dd>{statusMeta[selMock.status].label}</dd>
              </div>
              <div className="flex justify-between p-3">
                <dt className="text-muted">Platforms</dt>
                <dd className="flex gap-1">
                  {selMock.platforms.map((p) => (
                    <PlatformIcon key={p} platform={p} size={22} />
                  ))}
                </dd>
              </div>
              <div className="flex justify-between p-3">
                <dt className="text-muted">Category</dt>
                <dd>{selMock.category}</dd>
              </div>
              {selMock.metrics && (
                <div className="flex justify-between p-3">
                  <dt className="text-muted">Reach</dt>
                  <dd>{selMock.metrics.reach.toLocaleString()}</dd>
                </div>
              )}
            </dl>
          </div>
        )}
      </Drawer>
      <PostPreviewModal post={preview} onClose={() => setPreview(null)} />
    </div>
  )
}
