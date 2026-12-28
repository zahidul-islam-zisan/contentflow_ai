import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as RTip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Eye,
  FileEdit,
  FileText,
  Globe,
  History,
  Layers,
  Link2,
  MoreHorizontal,
  Pencil,
  Plus,
  TrendingUp,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  PlatformIcon,
  PlatformStack,
  Skeleton,
  Thumb,
} from '@/components/ui/primitives'
import { ConfirmDialog, Dropdown } from '@/components/ui/overlays'
import { ChartTooltip, COLORS, StatCard } from '@/components/analytics/charts'
import {
  ContentPreviewModal,
  ContentStatusBadge,
  ContentTypeBadge,
} from '@/features/content/components'
import { getApiErrorMessage } from '@/features/content/hooks/useContentList'
import type { Content } from '@/features/content/types'
import {
  engagementSeries,
  platformPerformance,
  publishingActivity,
} from '@/data/mock'
import { isMockMode } from '@/services/api-client'
import {
  analyticsService,
  type PublishingAnalyticsOverviewDto,
} from '@/services/analytics.service'
import { contentService } from '@/services/content.service'
import { publishingService } from '@/services/publishing.service'
import { socialAccountsService } from '@/services/social-accounts.service'
import {
  PUBLISHING_UPDATED_EVENT,
  type PublishingJobRecord,
  type SocialAccountPlatform,
  type SocialAccountRecord,
} from '@/features/publishing/types'
import { useApp } from '@/store/AppContext'
import { useAuth } from '@/store/AuthContext'
import { compact, fmtDateTime, platformMeta, timeAgo } from '@/lib/utils'

interface ContentOverviewState {
  recent: Content[]
  total: number
  drafts: number
  ready: number
  archived: number
}

function formatShortDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return isoDate
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export default function Overview() {
  const { posts, accounts, settings, toast } = useApp()
  const { user } = useAuth()
  const nav = useNavigate()

  const [overview, setOverview] = useState<ContentOverviewState>({
    recent: [],
    total: 0,
    drafts: 0,
    ready: 0,
    archived: 0,
  })
  const [liveAnalytics, setLiveAnalytics] =
    useState<PublishingAnalyticsOverviewDto | null>(null)
  const [liveUpcoming, setLiveUpcoming] = useState<PublishingJobRecord[]>([])
  const [liveAccounts, setLiveAccounts] = useState<SocialAccountRecord[]>([])
  const [loadingContent, setLoadingContent] = useState(true)
  const [contentError, setContentError] = useState<string | null>(null)
  const [preview, setPreview] = useState<Content | null>(null)
  const [lifecycleTarget, setLifecycleTarget] = useState<{
    mode: 'archive' | 'restore'
    item: Content
  } | null>(null)

  const loadContentSummary = useCallback(async () => {
    setLoadingContent(true)
    setContentError(null)
    try {
      const [allRes, draftRes, readyRes, archivedRes] = await Promise.all([
        contentService.list({ page: 1, limit: 5 }),
        contentService.list({ page: 1, limit: 1, status: 'DRAFT' }),
        contentService.list({ page: 1, limit: 1, status: 'READY' }),
        contentService.list({ page: 1, limit: 1, status: 'ARCHIVED' }),
      ])
      setOverview({
        recent: allRes.items,
        total: allRes.meta.total,
        drafts: draftRes.meta.total,
        ready: readyRes.meta.total,
        archived: archivedRes.meta.total,
      })
    } catch (err) {
      setContentError(getApiErrorMessage(err, 'Failed to load content summary.'))
    } finally {
      setLoadingContent(false)
    }
  }, [])

  const loadLiveWidgets = useCallback(async () => {
    if (isMockMode) return
    const to = new Date()
    const from = new Date(to.getTime() - 30 * 86_400_000)
    const [analyticsRes, jobsRes, accRes] = await Promise.all([
      analyticsService
        .getPublishingOverview({
          from: from.toISOString(),
          to: to.toISOString(),
          topLimit: 5,
        })
        .catch(() => null),
      publishingService
        .listJobs({ status: 'SCHEDULED', page: 1, limit: 4 })
        .catch(() => null),
      socialAccountsService.list().catch(() => null),
    ])
    if (analyticsRes) setLiveAnalytics(analyticsRes)
    if (jobsRes) setLiveUpcoming(jobsRes.items)
    if (accRes) setLiveAccounts(accRes)
  }, [])

  useEffect(() => {
    void loadContentSummary()
    void loadLiveWidgets()
    if (isMockMode) return
    const onPublishingUpdated = () => {
      void loadLiveWidgets()
    }
    window.addEventListener(PUBLISHING_UPDATED_EVENT, onPublishingUpdated)
    return () => {
      window.removeEventListener(PUBLISHING_UPDATED_EVENT, onPublishingUpdated)
    }
  }, [loadContentSummary, loadLiveWidgets])

  const handleConfirmLifecycle = async () => {
    if (!lifecycleTarget) return
    try {
      if (lifecycleTarget.mode === 'archive') {
        await contentService.archive(lifecycleTarget.item.id)
        toast('Content archived.')
      } else {
        await contentService.restore(lifecycleTarget.item.id)
        toast('Content restored to Draft.')
      }
      await loadContentSummary()
      await loadLiveWidgets()
    } catch (err) {
      toast(
        getApiErrorMessage(err, `Could not ${lifecycleTarget.mode} content.`),
        'error',
      )
    }
  }

  const mockUpcoming = useMemo(
    () =>
      posts
        .filter((p) => p.status === 'scheduled' && p.scheduledAt)
        .sort((a, b) => +new Date(a.scheduledAt!) - +new Date(b.scheduledAt!))
        .slice(0, 4),
    [posts],
  )

  const liveTrendData = useMemo(
    () =>
      (liveAnalytics?.activityTrends ?? []).map((p) => ({
        day: formatShortDate(p.date),
        reach: p.reach,
        engagement: p.engagement,
        published: p.publishedCount,
        scheduled: p.scheduledCount,
        failed: p.failedCount,
      })),
    [liveAnalytics],
  )

  const livePlatformData = useMemo(
    () =>
      (liveAnalytics?.platformBreakdown ?? []).map((p) => ({
        key: p.platform,
        platform: p.platform.charAt(0) + p.platform.slice(1).toLowerCase(),
        reach: p.reach,
        engagement: p.engagement,
        publishedPosts: p.publishedPosts,
      })),
    [liveAnalytics],
  )

  const socialPlatforms: SocialAccountPlatform[] = [
    'FACEBOOK',
    'INSTAGRAM',
    'LINKEDIN',
  ]

  const failed = isMockMode
    ? posts.filter((p) => p.status === 'failed').length
    : liveAnalytics?.jobSummary.failed ?? 0
  const hour = new Date().getHours()
  const greet =
    hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const firstName = (user?.name || settings.name).split(' ')[0]

  const totalCount = isMockMode
    ? overview.total
    : liveAnalytics?.contentSummary.total ?? overview.total
  const draftCount = isMockMode
    ? overview.drafts
    : liveAnalytics?.contentSummary.draft ?? overview.drafts
  const readyCount = isMockMode
    ? overview.ready
    : liveAnalytics?.contentSummary.ready ?? overview.ready
  const variantCount = liveAnalytics?.contentSummary.totalVariants ?? 0
  const outdatedVariantCount =
    liveAnalytics?.contentSummary.outdatedVariants ?? 0

  return (
    <div className="space-y-6">
      {/* Welcome */}
      <Card className="relative overflow-hidden p-6">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-brand/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-extrabold tracking-tight sm:text-[28px]">
              {greet}, {firstName}
            </h2>
            <p className="mt-1.5 max-w-xl text-sm text-muted">
              You have{' '}
              <strong className="text-ink">{readyCount} ready</strong> and{' '}
              <strong className="text-ink">{draftCount} draft</strong> Original
              Content items
              {failed > 0 && (
                <>
                  {' '}
                  ·{' '}
                  <button
                    onClick={() => nav('/queue')}
                    className="font-semibold text-danger hover:underline"
                  >
                    {failed} publishing job{failed === 1 ? '' : 's'} need attention
                  </button>
                </>
              )}
              .
            </p>
          </div>
          <Button
            variant="primary"
            size="lg"
            icon={Plus}
            onClick={() => nav('/studio')}
          >
            New Original Content
          </Button>
        </div>
      </Card>

      {/* Core Content Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total content"
          value={loadingContent ? '—' : totalCount}
          icon={Layers}
          hint="original records"
        />
        <StatCard
          label="Draft content"
          value={loadingContent ? '—' : draftCount}
          icon={FileEdit}
          tone="warning"
          hint="in progress"
        />
        <StatCard
          label="Ready content"
          value={loadingContent ? '—' : readyCount}
          icon={CheckCircle2}
          tone="success"
          hint="approved for variants"
        />
        {isMockMode ? (
          <StatCard
            label="Archived content"
            value={loadingContent ? '—' : overview.archived}
            icon={Archive}
            hint="slugs & history kept"
          />
        ) : (
          <StatCard
            label="Platform variants"
            value={loadingContent ? '—' : variantCount}
            icon={Archive}
            hint={`${outdatedVariantCount} outdated · ${overview.archived} archived`}
          />
        )}
      </div>

      {/* Recent Content + Upcoming Schedule & Accounts */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Recent content"
            subtitle="Latest Original Content updates and versions"
            action={
              <Link to="/content">
                <Button size="sm" variant="ghost">
                  View all
                </Button>
              </Link>
            }
          />
          {loadingContent ? (
            <div className="space-y-3 p-5" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton className="h-12 w-16 rounded-lg" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : contentError ? (
            <ErrorState
              title="Could not load recent content"
              text={contentError}
              onRetry={() => void loadContentSummary()}
            />
          ) : overview.recent.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No content yet"
              text="Create your first Original Content item manually in the Studio."
              action={
                <Button
                  variant="primary"
                  icon={Plus}
                  onClick={() => nav('/studio')}
                >
                  Create content
                </Button>
              }
            />
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {overview.recent.map((item) => {
                const ver = item.currentVersion?.versionNumber ?? 1
                const isArchived = item.status === 'ARCHIVED'
                return (
                  <li
                    key={item.id}
                    className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-subtle/60"
                  >
                    <Thumb
                      id={item.id}
                      label={item.category ?? undefined}
                      className="hidden h-12 w-16 sm:flex"
                    />
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => nav(`/content/${item.id}`)}
                        className="block w-full truncate text-left text-sm font-semibold text-ink hover:text-brand"
                      >
                        {item.title}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                        <ContentTypeBadge contentType={item.contentType} />
                        <span>v{ver}</span>
                        <span>·</span>
                        <span>Updated {timeAgo(item.updatedAt)}</span>
                      </div>
                    </div>
                    <span className="hidden sm:block">
                      <ContentStatusBadge status={item.status} />
                    </span>
                    <Dropdown
                      items={[
                        {
                          label: 'Details & Version History',
                          icon: History,
                          onClick: () => nav(`/content/${item.id}`),
                        },
                        {
                          label: 'Open in Studio',
                          icon: Pencil,
                          onClick: () => nav(`/studio?id=${item.id}`),
                        },
                        {
                          label: 'Preview',
                          icon: Eye,
                          onClick: () => setPreview(item),
                        },
                        isArchived
                          ? {
                              label: 'Restore to Draft',
                              icon: ArchiveRestore,
                              divider: true,
                              onClick: () =>
                                setLifecycleTarget({ mode: 'restore', item }),
                            }
                          : {
                              label: 'Archive',
                              icon: Archive,
                              danger: true,
                              divider: true,
                              onClick: () =>
                                setLifecycleTarget({ mode: 'archive', item }),
                            },
                      ]}
                      trigger={({ toggle }) => (
                        <button
                          onClick={toggle}
                          aria-label="Content actions"
                          className="rounded-lg p-1.5 text-muted hover:bg-subtle hover:text-ink"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      )}
                    />
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Upcoming posts"
              subtitle={
                isMockMode
                  ? 'Sample schedule queue'
                  : 'Scheduled publishing jobs'
              }
              action={
                <Link to="/queue">
                  <Button size="sm" variant="ghost">
                    Queue
                  </Button>
                </Link>
              }
            />
            {isMockMode ? (
              mockUpcoming.length === 0 ? (
                <EmptyState
                  icon={CalendarClock}
                  title="Nothing scheduled"
                  text="Schedule a post to see it here."
                />
              ) : (
                <ul className="mt-2 divide-y divide-line">
                  {mockUpcoming.map((p) => (
                    <li key={p.id} className="px-5 py-3">
                      <p className="line-clamp-2 text-sm font-medium">
                        {p.headline}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted">
                        <span className="flex items-center gap-1.5">
                          <CalendarClock className="h-3.5 w-3.5" />
                          {fmtDateTime(p.scheduledAt)}
                        </span>
                        <PlatformStack platforms={p.platforms} size={20} />
                      </div>
                    </li>
                  ))}
                </ul>
              )
            ) : liveUpcoming.length === 0 ? (
              <EmptyState
                icon={CalendarClock}
                title="Nothing scheduled"
                text="Schedule a content item from Studio or the Queue."
              />
            ) : (
              <ul className="mt-2 divide-y divide-line">
                {liveUpcoming.map((job) => (
                  <li key={job.id} className="px-5 py-3">
                    <Link
                      to={`/content/${job.contentId}`}
                      className="line-clamp-2 text-sm font-medium hover:text-brand"
                    >
                      {job.contentVariant?.title ?? job.content.title}
                    </Link>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted">
                      <span className="flex items-center gap-1.5">
                        <CalendarClock className="h-3.5 w-3.5" />
                        {job.scheduledAt ? fmtDateTime(job.scheduledAt) : '—'}
                      </span>
                      <Badge className="bg-subtle text-muted">
                        {job.platform}
                      </Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Connected accounts"
              subtitle={
                isMockMode ? 'Sample social connections' : 'Live social accounts'
              }
            />
            <ul className="mt-2 divide-y divide-line pb-1">
              {isMockMode
                ? accounts.map((a) => (
                    <li
                      key={a.platform}
                      className="flex items-center gap-3 px-5 py-3"
                    >
                      <PlatformIcon platform={a.platform} size={34} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">
                          {platformMeta[a.platform].label}
                        </p>
                        <p className="truncate text-xs text-muted">
                          {a.status === 'connected'
                            ? `${a.name} · ${compact(a.followers ?? 0)} followers`
                            : a.status === 'expired'
                              ? 'Authorization expired'
                              : 'Not connected'}
                        </p>
                      </div>
                      {a.status === 'connected' ? (
                        <Badge className="bg-success/10 text-success">
                          Connected
                        </Badge>
                      ) : (
                        <Link to="/accounts">
                          <Button
                            size="sm"
                            variant={
                              a.status === 'expired' ? 'danger' : 'secondary'
                            }
                            icon={a.status === 'expired' ? AlertCircle : Link2}
                          >
                            {a.status === 'expired' ? 'Fix' : 'Connect'}
                          </Button>
                        </Link>
                      )}
                    </li>
                  ))
                : socialPlatforms.map((platform) => {
                    const uiKey =
                      platform.toLowerCase() as 'facebook' | 'instagram' | 'linkedin'
                    const acc = liveAccounts.find(
                      (a) => a.platform === platform,
                    )
                    const isConnected = acc?.status === 'CONNECTED'
                    const isExpired = acc?.status === 'EXPIRED'
                    return (
                      <li
                        key={platform}
                        className="flex items-center gap-3 px-5 py-3"
                      >
                        <PlatformIcon platform={uiKey} size={34} />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold">
                            {platformMeta[uiKey].label}
                          </p>
                          <p className="truncate text-xs text-muted">
                            {isConnected && acc
                              ? `${acc.displayName}${acc.handle ? ` · ${acc.handle}` : ''}`
                              : isExpired
                                ? 'Authorization expired'
                                : 'Not connected'}
                          </p>
                        </div>
                        {isConnected ? (
                          <Badge className="bg-success/10 text-success">
                            Connected
                          </Badge>
                        ) : (
                          <Link to="/accounts">
                            <Button
                              size="sm"
                              variant={isExpired ? 'danger' : 'secondary'}
                              icon={isExpired ? AlertCircle : Link2}
                            >
                              {isExpired ? 'Fix' : 'Connect'}
                            </Button>
                          </Link>
                        )}
                      </li>
                    )
                  })}
            </ul>
          </Card>
        </div>
      </div>

      {/* Publishing Analytics Charts */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Engagement over time"
            subtitle={
              isMockMode
                ? 'Sample publishing telemetry'
                : 'Last 30 days from PostgreSQL'
            }
          />
          {isMockMode ? (
            <div className="h-72 px-2 pb-4 pt-4">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={engagementSeries}
                  margin={{ left: -8, right: 12, top: 8 }}
                >
                  <defs>
                    {(['facebook', 'instagram', 'linkedin'] as const).map((k) => (
                      <linearGradient
                        key={k}
                        id={`g-${k}`}
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor={COLORS[k]}
                          stopOpacity={0.25}
                        />
                        <stop
                          offset="100%"
                          stopColor={COLORS[k]}
                          stopOpacity={0}
                        />
                      </linearGradient>
                    ))}
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={compact}
                  />
                  <RTip content={<ChartTooltip />} />
                  <Legend
                    iconType="circle"
                    iconSize={8}
                    formatter={(v) => (
                      <span className="text-xs capitalize text-muted">{v}</span>
                    )}
                  />
                  {(['facebook', 'instagram', 'linkedin'] as const).map((k) => (
                    <Area
                      key={k}
                      type="monotone"
                      dataKey={k}
                      stroke={COLORS[k]}
                      strokeWidth={2}
                      fill={`url(#g-${k})`}
                    />
                  ))}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : liveTrendData.length === 0 ? (
            <EmptyState
              icon={TrendingUp}
              title="No engagement data yet"
              text="Publish posts and record metric snapshots in Analytics to view trends."
              action={
                <Link to="/analytics">
                  <Button size="sm">Open Analytics</Button>
                </Link>
              }
            />
          ) : (
            <div className="h-72 px-2 pb-4 pt-4">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={liveTrendData}
                  margin={{ left: -8, right: 12, top: 8 }}
                >
                  <defs>
                    <linearGradient id="g-reach" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor={COLORS.brand}
                        stopOpacity={0.25}
                      />
                      <stop
                        offset="100%"
                        stopColor={COLORS.brand}
                        stopOpacity={0}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={compact}
                  />
                  <RTip content={<ChartTooltip />} />
                  <Legend
                    iconType="circle"
                    iconSize={8}
                    formatter={(v) => (
                      <span className="text-xs capitalize text-muted">{v}</span>
                    )}
                  />
                  <Area
                    type="monotone"
                    dataKey="reach"
                    stroke={COLORS.brand}
                    strokeWidth={2}
                    fill="url(#g-reach)"
                  />
                  <Area
                    type="monotone"
                    dataKey="engagement"
                    stroke={COLORS.accent}
                    strokeWidth={2}
                    fill="none"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
        <Card>
          <CardHeader
            title="Publishing activity"
            subtitle={
              isMockMode
                ? 'Sample published vs scheduled'
                : 'Published vs scheduled'
            }
          />
          {isMockMode ? (
            <div className="h-72 px-2 pb-4 pt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={publishingActivity}
                  margin={{ left: -24, right: 8, top: 8 }}
                >
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                  />
                  <RTip
                    content={<ChartTooltip />}
                    cursor={{ fill: 'rgb(var(--subtle))' }}
                  />
                  <Bar
                    dataKey="published"
                    stackId="a"
                    fill={COLORS.brand}
                    radius={[0, 0, 0, 0]}
                  />
                  <Bar
                    dataKey="scheduled"
                    stackId="a"
                    fill={COLORS.accent}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : liveTrendData.length === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="No publishing activity yet"
              text="Scheduled and published jobs appear here automatically."
            />
          ) : (
            <div className="h-72 px-2 pb-4 pt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={liveTrendData}
                  margin={{ left: -24, right: 8, top: 8 }}
                >
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                  />
                  <RTip
                    content={<ChartTooltip />}
                    cursor={{ fill: 'rgb(var(--subtle))' }}
                  />
                  <Bar
                    dataKey="published"
                    stackId="a"
                    fill={COLORS.brand}
                    radius={[0, 0, 0, 0]}
                  />
                  <Bar
                    dataKey="scheduled"
                    stackId="a"
                    fill={COLORS.accent}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Platform performance"
          subtitle={
            isMockMode
              ? 'Sample monthly engagement snapshot'
              : 'Live breakdown by publishing platform'
          }
        />
        {isMockMode ? (
          <div className="grid items-center gap-6 p-5 md:grid-cols-2">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={platformPerformance}
                  layout="vertical"
                  margin={{ left: 8, right: 16 }}
                >
                  <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                  <XAxis
                    type="number"
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={compact}
                  />
                  <YAxis
                    type="category"
                    dataKey="platform"
                    tickLine={false}
                    axisLine={false}
                    width={80}
                  />
                  <RTip
                    content={<ChartTooltip />}
                    cursor={{ fill: 'rgb(var(--subtle))' }}
                  />
                  <Bar
                    dataKey="engagement"
                    radius={[0, 6, 6, 0]}
                    barSize={22}
                    fill={COLORS.brand}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-3">
              {platformPerformance.map((r, i) => {
                const k = (['facebook', 'instagram', 'linkedin'] as const)[i]
                return (
                  <div
                    key={r.platform}
                    className="flex items-center gap-3 rounded-xl border border-line p-3"
                  >
                    <PlatformIcon platform={k} size={34} />
                    <div className="flex-1">
                      <p className="text-sm font-semibold">{r.platform}</p>
                      <p className="text-xs text-muted">
                        {compact(r.reach)} reach
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-display text-lg font-bold">
                        {compact(r.engagement)}
                      </p>
                      <p className="text-xs text-muted">engagements</p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : livePlatformData.length === 0 ? (
          <EmptyState
            icon={Globe}
            title="No platform metrics yet"
            text="Connect accounts and publish content to compare reach and engagement."
            action={
              <Link to="/analytics">
                <Button size="sm">View Analytics</Button>
              </Link>
            }
          />
        ) : (
          <div className="grid items-center gap-6 p-5 md:grid-cols-2">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={livePlatformData}
                  layout="vertical"
                  margin={{ left: 8, right: 16 }}
                >
                  <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                  <XAxis
                    type="number"
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={compact}
                  />
                  <YAxis
                    type="category"
                    dataKey="platform"
                    tickLine={false}
                    axisLine={false}
                    width={80}
                  />
                  <RTip
                    content={<ChartTooltip />}
                    cursor={{ fill: 'rgb(var(--subtle))' }}
                  />
                  <Bar
                    dataKey="engagement"
                    radius={[0, 6, 6, 0]}
                    barSize={22}
                    fill={COLORS.brand}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-3">
              {livePlatformData.map((r) => (
                <div
                  key={r.key}
                  className="flex items-center gap-3 rounded-xl border border-line p-3"
                >
                  {r.key === 'FACEBOOK' ||
                  r.key === 'INSTAGRAM' ||
                  r.key === 'LINKEDIN' ? (
                    <PlatformIcon
                      platform={
                        r.key.toLowerCase() as
                          | 'facebook'
                          | 'instagram'
                          | 'linkedin'
                      }
                      size={34}
                    />
                  ) : (
                    <span className="flex h-[34px] w-[34px] items-center justify-center rounded-lg bg-brand-soft text-brand">
                      <Globe className="h-4 w-4" />
                    </span>
                  )}
                  <div className="flex-1">
                    <p className="text-sm font-semibold">{r.platform}</p>
                    <p className="text-xs text-muted">
                      {compact(r.reach)} reach · {r.publishedPosts} published
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-lg font-bold">
                      {compact(r.engagement)}
                    </p>
                    <p className="text-xs text-muted">engagements</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      <ContentPreviewModal content={preview} onClose={() => setPreview(null)} />

      <ConfirmDialog
        open={!!lifecycleTarget}
        onClose={() => setLifecycleTarget(null)}
        danger={lifecycleTarget?.mode === 'archive'}
        title={
          lifecycleTarget?.mode === 'archive'
            ? 'Archive this content?'
            : 'Restore content to Draft?'
        }
        confirmLabel={lifecycleTarget?.mode === 'archive' ? 'Archive' : 'Restore'}
        text={
          lifecycleTarget?.mode === 'archive'
            ? `“${lifecycleTarget.item.title}” will be marked Archived. Its slug reservation and version history are preserved.`
            : `“${lifecycleTarget?.item.title}” will return to Draft status.`
        }
        onConfirm={() => void handleConfirmLifecycle()}
      />
    </div>
  )
}
