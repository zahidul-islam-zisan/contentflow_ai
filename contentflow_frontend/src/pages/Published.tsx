import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  Heart,
  MessageCircle,
  Share2,
  TrendingUp,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  PlatformIcon,
  Select,
  Skeleton,
  StatusBadge,
  Thumb,
} from '@/components/ui/primitives'
import { Modal } from '@/components/ui/overlays'
import { PostPreviewModal } from '@/components/shared/PostPreviewModal'
import { ContentPlatformIcon } from '@/features/content/components'
import { CONTENT_PLATFORM_META } from '@/features/content/lib/content-meta'
import { getApiErrorMessage } from '@/features/content/hooks/useContentList'
import type { ContentPlatform } from '@/features/content/types'
import {
  extractJobBodyText,
  extractJobTargetName,
  extractJobTitle,
} from '@/features/publishing/job-helpers'
import {
  PUBLISHING_UPDATED_EVENT,
  type PublishingJobRecord,
} from '@/features/publishing/types'
import { isMockMode } from '@/services/api-client'
import { publishingService } from '@/services/publishing.service'
import { useApp } from '@/store/AppContext'
import type { Platform, Post } from '@/types'
import { compact, fmtDateTime, platformMeta } from '@/lib/utils'

export default function Published() {
  const { posts, toast } = useApp()
  const [pf, setPf] = useState<'all' | ContentPlatform>('all')
  const [sort, setSort] = useState('recent')
  const [previewMock, setPreviewMock] = useState<Post | null>(null)

  // Live state
  const [liveJobs, setLiveJobs] = useState<PublishingJobRecord[]>([])
  const [loading, setLoading] = useState(!isMockMode)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [previewJob, setPreviewJob] = useState<PublishingJobRecord | null>(null)

  const loadLive = useCallback(async () => {
    if (isMockMode) return
    setLoading(true)
    setLoadError(null)
    try {
      const res = await publishingService.listJobs({
        status: 'PUBLISHED',
        platform: pf === 'all' ? undefined : pf,
        sortBy: sort === 'reach' ? 'latestReach' : 'publishedAt',
        limit: 100,
      })
      setLiveJobs(res.items)
    } catch (err) {
      setLoadError(
        getApiErrorMessage(err, 'Failed to load published posts.'),
      )
    } finally {
      setLoading(false)
    }
  }, [pf, sort])

  useEffect(() => {
    void loadLive()
  }, [loadLive])

  useEffect(() => {
    if (isMockMode) return
    const handler = () => void loadLive()
    window.addEventListener(PUBLISHING_UPDATED_EVENT, handler)
    return () => window.removeEventListener(PUBLISHING_UPDATED_EVENT, handler)
  }, [loadLive])

  const mockList = useMemo(
    () =>
      posts
        .filter(
          (p) =>
            p.status === 'published' &&
            (pf === 'all' ||
              p.platforms.includes(pf.toLowerCase() as Platform)),
        )
        .sort((a, b) =>
          sort === 'recent'
            ? +new Date(b.publishedAt!) - +new Date(a.publishedAt!)
            : (b.metrics?.reach ?? 0) - (a.metrics?.reach ?? 0),
        ),
    [posts, pf, sort],
  )

  if (!isMockMode) {
    if (loading) {
      return (
        <div className="space-y-4">
          <PageHeader
            title="Published Posts"
            text="Loading published history…"
          />
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
      )
    }

    if (loadError) {
      return (
        <div>
          <PageHeader
            title="Published Posts"
            text="Your live content across connected destinations."
          />
          <Card>
            <ErrorState
              title="Could not load published posts"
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
          title="Published Posts"
          text={`${liveJobs.length} post${liveJobs.length === 1 ? '' : 's'} published across your connected destinations.`}
          actions={
            <>
              <Select
                className="w-auto"
                value={pf}
                onChange={(e) => setPf(e.target.value as 'all' | ContentPlatform)}
                aria-label="Platform"
              >
                <option value="all">All platforms</option>
                <option value="FACEBOOK">Facebook</option>
                <option value="INSTAGRAM">Instagram</option>
                <option value="LINKEDIN">LinkedIn</option>
                <option value="WEBSITE">Website</option>
              </Select>
              <Select
                className="w-auto"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                aria-label="Sort"
              >
                <option value="recent">Most recent</option>
                <option value="reach">Highest reach</option>
              </Select>
            </>
          }
        />
        {liveJobs.length === 0 ? (
          <Card>
            <EmptyState
              icon={CheckCircle2}
              title="No published posts"
              text="Content published from Studio or Publishing Queue will show up here."
            />
          </Card>
        ) : (
          <div className="space-y-3">
            {liveJobs.map((job) => (
              <Card
                key={job.id}
                className="flex flex-col gap-4 p-4 transition-shadow hover:shadow-pop md:flex-row md:items-center"
              >
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-subtle">
                  <ContentPlatformIcon platform={job.platform} size={40} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    <Badge className="bg-success/10 text-success">
                      Published
                    </Badge>
                    <span className="text-xs text-muted">
                      {fmtDateTime(job.publishedAt ?? job.updatedAt)}
                    </span>
                    <Badge className="bg-subtle text-muted">
                      {CONTENT_PLATFORM_META[job.platform]?.label ?? job.platform}
                    </Badge>
                  </div>
                  <p className="line-clamp-2 text-[15px] font-semibold text-ink">
                    {extractJobTitle(job)}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {extractJobTargetName(job)} · v
                    {job.sourceVersion.versionNumber}
                    {job.externalPostUrl ? ` · ${job.externalPostUrl}` : ''}
                  </p>
                </div>
                <div className="grid grid-cols-4 gap-4 text-center md:w-[320px]">
                  {[
                    { i: TrendingUp, v: job.latestReach, l: 'Reach' },
                    { i: Heart, v: job.latestLikes, l: 'Likes' },
                    { i: MessageCircle, v: job.latestComments, l: 'Comments' },
                    { i: Share2, v: job.latestShares, l: 'Shares' },
                  ].map((m) => (
                    <div key={m.l}>
                      <m.i className="mx-auto h-4 w-4 text-muted" />
                      <p className="mt-1 font-display text-base font-bold">
                        {compact(m.v)}
                      </p>
                      <p className="text-[11px] text-muted">{m.l}</p>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2 md:flex-col">
                  <Button
                    size="sm"
                    icon={Eye}
                    onClick={() => setPreviewJob(job)}
                  >
                    Preview
                  </Button>
                  <Button
                    size="sm"
                    icon={ExternalLink}
                    onClick={() => {
                      if (job.externalPostUrl) {
                        navigator.clipboard
                          ?.writeText(job.externalPostUrl)
                          .catch(() => {})
                        toast(
                          `Copied link: ${job.externalPostUrl}`,
                          'info',
                        )
                      } else {
                        toast('No external post URL recorded yet.', 'info')
                      }
                    }}
                  >
                    Copy URL
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}

        <Modal
          open={!!previewJob}
          onClose={() => setPreviewJob(null)}
          title={previewJob ? extractJobTitle(previewJob) : 'Published Post'}
          description={
            previewJob
              ? `${extractJobTargetName(previewJob)} · ${fmtDateTime(previewJob.publishedAt ?? previewJob.updatedAt)}`
              : ''
          }
        >
          {previewJob && (
            <div className="space-y-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <ContentPlatformIcon platform={previewJob.platform} size={24} />
                <Badge className="bg-success/10 text-success">Published</Badge>
                <Badge className="bg-subtle text-muted">
                  v{previewJob.sourceVersion.versionNumber}
                </Badge>
              </div>
              {previewJob.externalPostUrl && (
                <p className="truncate rounded-lg bg-subtle px-3 py-2 font-mono text-xs text-muted">
                  {previewJob.externalPostUrl}
                </p>
              )}
              <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line bg-subtle/40 p-3.5 text-xs leading-relaxed text-ink">
                {extractJobBodyText(previewJob) || 'No body snapshot stored.'}
              </div>
            </div>
          )}
        </Modal>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Published Posts"
        text={`${mockList.length} posts live across your connected platforms.`}
        actions={
          <>
            <Select
              className="w-auto"
              value={pf}
              onChange={(e) => setPf(e.target.value as 'all' | ContentPlatform)}
              aria-label="Platform"
            >
              <option value="all">All platforms</option>
              {(Object.keys(platformMeta) as Platform[]).map((p) => (
                <option key={p} value={p.toUpperCase()}>
                  {platformMeta[p].label}
                </option>
              ))}
            </Select>
            <Select
              className="w-auto"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Sort"
            >
              <option value="recent">Most recent</option>
              <option value="reach">Highest reach</option>
            </Select>
          </>
        }
      />
      {mockList.length === 0 ? (
        <Card>
          <EmptyState
            icon={CheckCircle2}
            title="No published posts"
            text="Published content and its performance will show up here."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {mockList.map((p) => (
            <Card
              key={p.id}
              className="flex flex-col gap-4 p-4 transition-shadow hover:shadow-pop md:flex-row md:items-center"
            >
              <Thumb
                id={p.id}
                label={p.category}
                className="h-24 w-full md:w-36"
              />
              <div className="min-w-0 flex-1">
                <div className="mb-1.5 flex flex-wrap items-center gap-2">
                  <StatusBadge status="published" />
                  <span className="text-xs text-muted">
                    {fmtDateTime(p.publishedAt)}
                  </span>
                </div>
                <p className="line-clamp-2 text-[15px] font-semibold">
                  {p.headline}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {p.platforms.map((pl) => (
                    <span
                      key={pl}
                      className="flex items-center gap-1.5 rounded-lg bg-subtle py-0.5 pl-0.5 pr-2 text-xs"
                    >
                      <PlatformIcon platform={pl} size={20} />
                      {platformMeta[pl].label}
                    </span>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-4 gap-4 text-center md:w-[340px]">
                {[
                  { i: TrendingUp, v: p.metrics?.reach, l: 'Reach' },
                  { i: Heart, v: p.metrics?.likes, l: 'Likes' },
                  { i: MessageCircle, v: p.metrics?.comments, l: 'Comments' },
                  { i: Share2, v: p.metrics?.shares, l: 'Shares' },
                ].map((m) => (
                  <div key={m.l}>
                    <m.i className="mx-auto h-4 w-4 text-muted" />
                    <p className="mt-1 font-display text-base font-bold">
                      {m.v === undefined ? '—' : compact(m.v)}
                    </p>
                    <p className="text-[11px] text-muted">{m.l}</p>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 md:flex-col">
                <Button
                  size="sm"
                  icon={Eye}
                  onClick={() => setPreviewMock(p)}
                >
                  Preview
                </Button>
                <Button
                  size="sm"
                  icon={ExternalLink}
                  onClick={() =>
                    toast(
                      'Demo link: https://facebook.com/dailyhorizonnews/posts/… (real URL after API integration).',
                      'info',
                    )
                  }
                >
                  View post
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <PostPreviewModal
        post={previewMock}
        onClose={() => setPreviewMock(null)}
      />
    </div>
  )
}
