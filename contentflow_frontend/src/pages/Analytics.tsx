import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RTip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  BarChart3,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Heart,
  Loader2,
  MessageCircle,
  RefreshCw,
  Share2,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  PageHeader,
  PlatformIcon,
  PlatformStack,
  Select,
} from '@/components/ui/primitives'
import { Modal } from '@/components/ui/overlays'
import { ChartTooltip, COLORS, StatCard } from '@/components/analytics/charts'
import { platformPerformance, trend30 } from '@/data/mock'
import { isMockMode } from '@/services/api-client'
import {
  analyticsService,
  type PublishingAnalyticsOverviewDto,
  type TopPublishedPostDto,
} from '@/services/analytics.service'
import { useApp } from '@/store/AppContext'
import type { ContentPlatform } from '@/features/content/types'
import { compact, fmtDateTime } from '@/lib/utils'

export default function Analytics() {
  return isMockMode ? <MockAnalytics /> : <LiveAnalytics />
}

/* ========================================================================== */
/*                              LIVE API MODE                                 */
/* ========================================================================== */

function formatRangeParams(range: string): { from?: string; to?: string } {
  if (range === 'all') return {}
  const days = Number(range)
  const to = new Date()
  const from = new Date(to.getTime() - days * 86_400_000)
  return { from: from.toISOString(), to: to.toISOString() }
}

function formatShortDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return isoDate
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function PlatformBadgeIcon({ platform }: { platform: ContentPlatform }) {
  if (platform === 'FACEBOOK') return <PlatformIcon platform="facebook" size={20} />
  if (platform === 'INSTAGRAM') return <PlatformIcon platform="instagram" size={20} />
  if (platform === 'LINKEDIN') return <PlatformIcon platform="linkedin" size={20} />
  return (
    <span className="flex h-5 w-5 items-center justify-center rounded-md bg-brand-soft text-brand">
      <Globe className="h-3 w-3" />
    </span>
  )
}

function LiveAnalytics() {
  const { toast } = useApp()
  const [range, setRange] = useState('30')
  const [data, setData] = useState<PublishingAnalyticsOverviewDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [snapshotTarget, setSnapshotTarget] = useState<TopPublishedPostDto | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const { from, to } = formatRangeParams(range)
      const res = await analyticsService.getPublishingOverview({
        from,
        to,
        topLimit: 10,
      })
      setData(res)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load publishing analytics.',
      )
    } finally {
      setLoading(false)
    }
  }, [range])

  useEffect(() => {
    setLoading(true)
    void load()
  }, [load])

  const trendData = useMemo(
    () =>
      (data?.activityTrends ?? []).map((p) => ({
        day: formatShortDate(p.date),
        reach: p.reach,
        engagement: p.engagement,
        published: p.publishedCount,
      })),
    [data],
  )

  const platformData = useMemo(
    () =>
      (data?.platformBreakdown ?? []).map((p) => ({
        platform: p.platform.charAt(0) + p.platform.slice(1).toLowerCase(),
        reach: p.reach,
        engagement: p.engagement,
        publishedPosts: p.publishedPosts,
      })),
    [data],
  )

  const exportCsv = () => {
    if (!data) return
    const rows = [
      ['Title', 'Platform', 'Channel', 'Published', 'Reach', 'Likes', 'Comments', 'Shares', 'Engagement'],
      ...data.topPosts.map((p) => [
        `"${p.title.replace(/"/g, '""')}"`,
        p.platform,
        `"${p.channelName.replace(/"/g, '""')}"`,
        p.publishedAt ?? '',
        p.reach,
        p.likes,
        p.comments,
        p.shares,
        p.engagement,
      ]),
    ]
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' }),
    )
    a.download = 'contentflow-publishing-analytics.csv'
    a.click()
    toast('Analytics report downloaded.')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Publishing Analytics"
        text="Live content and publishing metrics computed from PostgreSQL."
        actions={
          <>
            <Select
              className="w-auto"
              value={range}
              onChange={(e) => setRange(e.target.value)}
              aria-label="Date range"
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="all">All time</option>
            </Select>
            <Button icon={RefreshCw} loading={loading} onClick={() => void load()}>
              Refresh
            </Button>
            <Button
              icon={Download}
              disabled={!data || data.topPosts.length === 0}
              onClick={exportCsv}
            >
              Export CSV
            </Button>
          </>
        }
      />

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger"
        >
          <span>{error}</span>
          <Button size="sm" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      )}

      {loading && !data ? (
        <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted">
          <Loader2 className="h-5 w-5 animate-spin text-brand" />
          Loading publishing analytics…
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              label="Published posts"
              value={data.engagementSummary.publishedPosts}
              icon={FileText}
              hint={`${data.jobSummary.total} total jobs (${data.jobSummary.scheduled} scheduled)`}
            />
            <StatCard
              label="Total reach"
              value={compact(data.engagementSummary.totalReach)}
              icon={Users}
              hint={range === 'all' ? 'all time' : `last ${range} days`}
            />
            <StatCard
              label="Engagement rate"
              value={`${data.engagementSummary.engagementRate.toFixed(1)}%`}
              icon={TrendingUp}
              tone="success"
              hint="engagement / reach"
            />
            <StatCard
              label="Likes"
              value={compact(data.engagementSummary.totalLikes)}
              icon={Heart}
              tone="danger"
              hint="recorded snapshots"
            />
            <StatCard
              label="Comments"
              value={compact(data.engagementSummary.totalComments)}
              icon={MessageCircle}
              tone="warning"
              hint="recorded snapshots"
            />
            <StatCard
              label="Shares"
              value={compact(data.engagementSummary.totalShares)}
              icon={Share2}
              tone="success"
              hint="recorded snapshots"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader
                title="Engagement & reach trend"
                subtitle="Daily reach and total engagement"
              />
              {trendData.length === 0 ? (
                <EmptyState
                  icon={TrendingUp}
                  title="No trend data yet"
                  text="Publish posts and record metric snapshots to populate daily charts."
                />
              ) : (
                <div className="h-72 px-2 pb-4 pt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={trendData}
                      margin={{ left: -4, right: 8, top: 8 }}
                    >
                      <CartesianGrid vertical={false} strokeDasharray="3 3" />
                      <XAxis
                        dataKey="day"
                        tickLine={false}
                        axisLine={false}
                        interval="preserveStartEnd"
                      />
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
                          <span className="text-xs capitalize text-muted">
                            {v}
                          </span>
                        )}
                      />
                      <Line
                        type="monotone"
                        dataKey="reach"
                        stroke={COLORS.brand}
                        strokeWidth={2.5}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="engagement"
                        stroke={COLORS.accent}
                        strokeWidth={2.5}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader
                title="Platform comparison"
                subtitle="Reach vs engagement"
              />
              {platformData.length === 0 ? (
                <EmptyState
                  icon={BarChart3}
                  title="No platform data yet"
                  text="Metrics appear here after publishing jobs run."
                />
              ) : (
                <div className="h-72 px-2 pb-4 pt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={platformData}
                      margin={{ left: -4, right: 8, top: 8 }}
                    >
                      <CartesianGrid vertical={false} strokeDasharray="3 3" />
                      <XAxis dataKey="platform" tickLine={false} axisLine={false} />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        tickFormatter={compact}
                      />
                      <RTip
                        content={<ChartTooltip />}
                        cursor={{ fill: 'rgb(var(--subtle))' }}
                      />
                      <Legend
                        iconType="circle"
                        iconSize={8}
                        formatter={(v) => (
                          <span className="text-xs capitalize text-muted">
                            {v}
                          </span>
                        )}
                      />
                      <Bar
                        dataKey="reach"
                        fill={COLORS.brand}
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="engagement"
                        fill={COLORS.accent}
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader
                title="Top-performing posts"
                subtitle="Ranked by total engagement"
              />
              {data.topPosts.length === 0 ? (
                <EmptyState
                  icon={Trophy}
                  title="No published posts in this range"
                  text="Mark a publishing job as published or widen the date range."
                />
              ) : (
                <ul className="mt-3 divide-y divide-line">
                  {data.topPosts.map((p, i) => {
                    const rate = p.reach > 0 ? (p.engagement / p.reach) * 100 : 0
                    return (
                      <li
                        key={p.jobId}
                        className="flex items-center gap-3 px-5 py-3"
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-subtle text-xs font-bold">
                          {i === 0 ? (
                            <Trophy className="h-4 w-4 text-accent" />
                          ) : (
                            i + 1
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <Link
                            to={`/content/${p.contentId}`}
                            className="block truncate text-sm font-semibold hover:text-brand"
                          >
                            {p.title}
                          </Link>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                            <PlatformBadgeIcon platform={p.platform} />
                            <span>{p.channelName}</span>
                            {p.publishedAt && (
                              <span>· {fmtDateTime(p.publishedAt)}</span>
                            )}
                            {p.externalPostUrl && (
                              <a
                                href={p.externalPostUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 text-brand hover:underline"
                              >
                                View <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        </div>
                        <div className="hidden gap-3 text-right text-xs text-muted sm:flex">
                          <span>
                            <Eye className="mx-auto h-3.5 w-3.5" />
                            {compact(p.reach)}
                          </span>
                          <span>
                            <Heart className="mx-auto h-3.5 w-3.5" />
                            {compact(p.likes)}
                          </span>
                          <span>
                            <MessageCircle className="mx-auto h-3.5 w-3.5" />
                            {compact(p.comments)}
                          </span>
                          <span>
                            <Share2 className="mx-auto h-3.5 w-3.5" />
                            {compact(p.shares)}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge className="bg-success/10 text-success">
                            {rate.toFixed(1)}%
                          </Badge>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setSnapshotTarget(p)}
                          >
                            Update
                          </Button>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader
                title="Content & job summary"
                subtitle="Workspace totals across PostgreSQL"
              />
              <dl className="divide-y divide-line px-5 pb-3 pt-1 text-sm">
                {[
                  ['Original content', data.contentSummary.total],
                  ['Draft / Ready', `${data.contentSummary.draft} / ${data.contentSummary.ready}`],
                  ['Platform variants', `${data.contentSummary.totalVariants} (${data.contentSummary.outdatedVariants} outdated)`],
                  ['Scheduled jobs', data.jobSummary.scheduled],
                  ['Queued / Publishing', `${data.jobSummary.queued} / ${data.jobSummary.publishing}`],
                  ['Published jobs', data.jobSummary.published],
                  ['Failed jobs', data.jobSummary.failed],
                  ['Cancelled jobs', data.jobSummary.cancelled],
                ].map(([label, value]) => (
                  <div
                    key={label as string}
                    className="flex items-center justify-between py-2.5"
                  >
                    <dt className="text-muted">{label}</dt>
                    <dd className="font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>
        </>
      ) : null}

      <RecordSnapshotModal
        target={snapshotTarget}
        onClose={() => setSnapshotTarget(null)}
        onSaved={async () => {
          setSnapshotTarget(null)
          toast('Metric snapshot recorded.')
          await load()
        }}
      />
    </div>
  )
}

function RecordSnapshotModal({
  target,
  onClose,
  onSaved,
}: {
  target: TopPublishedPostDto | null
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const { toast } = useApp()
  const [reach, setReach] = useState('0')
  const [likes, setLikes] = useState('0')
  const [comments, setComments] = useState('0')
  const [shares, setShares] = useState('0')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!target) return
    setReach(String(target.reach))
    setLikes(String(target.likes))
    setComments(String(target.comments))
    setShares(String(target.shares))
  }, [target])

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!target) return
    setSaving(true)
    try {
      await analyticsService.recordJobSnapshot(target.jobId, {
        reach: Math.max(0, Math.floor(Number(reach) || 0)),
        likes: Math.max(0, Math.floor(Number(likes) || 0)),
        comments: Math.max(0, Math.floor(Number(comments) || 0)),
        shares: Math.max(0, Math.floor(Number(shares) || 0)),
      })
      await onSaved()
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to save metric snapshot.',
        'error',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={!!target}
      onClose={() => {
        if (!saving) onClose()
      }}
      title="Record metric snapshot"
      description={target ? `${target.title} · ${target.channelName}` : ''}
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={saving}
            onClick={() => void submit()}
          >
            Save snapshot
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void submit(e)} className="grid grid-cols-2 gap-4">
        <Field label="Reach">
          <Input
            type="number"
            min={0}
            value={reach}
            onChange={(e) => setReach(e.target.value)}
          />
        </Field>
        <Field label="Likes">
          <Input
            type="number"
            min={0}
            value={likes}
            onChange={(e) => setLikes(e.target.value)}
          />
        </Field>
        <Field label="Comments">
          <Input
            type="number"
            min={0}
            value={comments}
            onChange={(e) => setComments(e.target.value)}
          />
        </Field>
        <Field label="Shares">
          <Input
            type="number"
            min={0}
            value={shares}
            onChange={(e) => setShares(e.target.value)}
          />
        </Field>
      </form>
    </Modal>
  )
}

/* ========================================================================== */
/*                              MOCK DEMO MODE                                */
/* ========================================================================== */

function MockAnalytics() {
  const { posts, toast } = useApp()
  const [range, setRange] = useState('30')
  const published = useMemo(() => posts.filter((p) => p.status === 'published' && p.metrics), [posts])
  const k = range === '7' ? 0.28 : range === '90' ? 2.7 : 1
  const totals = useMemo(() => {
    const t = published.reduce((a, p) => ({ reach: a.reach + p.metrics!.reach, likes: a.likes + p.metrics!.likes, comments: a.comments + p.metrics!.comments, shares: a.shares + p.metrics!.shares }), { reach: 0, likes: 0, comments: 0, shares: 0 })
    return { ...t, rate: t.reach ? ((t.likes + t.comments + t.shares) / t.reach) * 100 : 0 }
  }, [published])
  const top = useMemo(() => [...published].sort((a, b) => (b.metrics!.likes + b.metrics!.comments + b.metrics!.shares) - (a.metrics!.likes + a.metrics!.comments + a.metrics!.shares)).slice(0, 5), [published])
  const recent = useMemo(() => [...published].sort((a, b) => +new Date(b.publishedAt!) - +new Date(a.publishedAt!)).slice(0, 5), [published])
  const trend = useMemo(() => (range === '7' ? trend30.slice(-7) : range === '90' ? [...trend30, ...trend30, ...trend30].map((x, i) => ({ ...x, day: `${i + 1}` })).filter((_, i) => i % 3 === 0) : trend30), [range])
  const scale = (n: number) => Math.round(n * k)

  const exportCsv = () => {
    const rows = [['Headline', 'Published', 'Reach', 'Likes', 'Comments', 'Shares'], ...published.map((p) => [`"${p.headline.replace(/"/g, '""')}"`, p.publishedAt!, p.metrics!.reach, p.metrics!.likes, p.metrics!.comments, p.metrics!.shares])]
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' })); a.download = 'contentflow-analytics.csv'; a.click()
    toast('Analytics report downloaded.')
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" text="Understand what resonates with your audience." actions={<>
        <Select className="w-auto" value={range} onChange={(e) => setRange(e.target.value)} aria-label="Date range"><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></Select>
        <Button icon={Download} onClick={exportCsv}>Export CSV</Button></>} />

      {published.length === 0 ? <Card><EmptyState icon={TrendingUp} title="No analytics yet" text="Publish your first post to start seeing performance data." /></Card> : <>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard label="Total posts" value={scale(posts.length * 2)} delta={8.2} icon={FileText} hint={`last ${range} days`} />
          <StatCard label="Total reach" value={compact(scale(totals.reach))} delta={14.2} icon={Users} hint={`last ${range} days`} />
          <StatCard label="Engagement rate" value={`${totals.rate.toFixed(1)}%`} delta={0.6} icon={TrendingUp} tone="success" hint="avg. per post" />
          <StatCard label="Likes" value={compact(scale(totals.likes))} delta={9.8} icon={Heart} tone="danger" hint={`last ${range} days`} />
          <StatCard label="Comments" value={compact(scale(totals.comments))} delta={-2.1} icon={MessageCircle} tone="warning" hint={`last ${range} days`} />
          <StatCard label="Shares" value={compact(scale(totals.shares))} delta={21.4} icon={Share2} tone="success" hint={`last ${range} days`} />
        </div>

        <div className="grid gap-4 lg:grid-cols-5">
          <Card className="lg:col-span-3">
            <CardHeader title="Engagement trend" subtitle="Daily reach and engagement rate" />
            <div className="h-72 px-2 pb-4 pt-4">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trend} margin={{ left: -4, right: 8, top: 8 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} interval="preserveStartEnd" />
                  <YAxis yAxisId="l" tickLine={false} axisLine={false} tickFormatter={compact} />
                  <YAxis yAxisId="r" orientation="right" tickLine={false} axisLine={false} unit="%" domain={[0, 'auto']} />
                  <RTip content={<ChartTooltip />} />
                  <Legend iconType="circle" iconSize={8} formatter={(v) => <span className="text-xs text-muted">{v === 'reach' ? 'Reach' : 'Engagement rate (%)'}</span>} />
                  <Line yAxisId="l" type="monotone" dataKey="reach" stroke={COLORS.brand} strokeWidth={2.5} dot={false} />
                  <Line yAxisId="r" type="monotone" dataKey="rate" stroke={COLORS.accent} strokeWidth={2.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader title="Platform comparison" subtitle="Reach vs engagement" />
            <div className="h-72 px-2 pb-4 pt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={platformPerformance.map((p) => ({ ...p, reach: scale(p.reach), engagement: scale(p.engagement) }))} margin={{ left: -4, right: 8, top: 8 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="platform" tickLine={false} axisLine={false} /><YAxis tickLine={false} axisLine={false} tickFormatter={compact} />
                  <RTip content={<ChartTooltip />} cursor={{ fill: 'rgb(var(--subtle))' }} />
                  <Legend iconType="circle" iconSize={8} formatter={(v) => <span className="text-xs capitalize text-muted">{v}</span>} />
                  <Bar dataKey="reach" fill={COLORS.brand} radius={[4, 4, 0, 0]} /><Bar dataKey="engagement" fill={COLORS.accent} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-5">
          <Card className="lg:col-span-3">
            <CardHeader title="Top-performing posts" subtitle="Ranked by total engagement" />
            <ul className="mt-3 divide-y divide-line">
              {top.map((p, i) => (
                <li key={p.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-subtle text-xs font-bold">{i === 0 ? <Trophy className="h-4 w-4 text-accent" /> : i + 1}</span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{p.headline}</p><div className="mt-1"><PlatformStack platforms={p.platforms} size={18} /></div></div>
                  <div className="hidden gap-4 text-right text-xs text-muted sm:flex">
                    <span><Eye className="mx-auto h-3.5 w-3.5" />{compact(p.metrics!.reach)}</span><span><Heart className="mx-auto h-3.5 w-3.5" />{compact(p.metrics!.likes)}</span>
                    <span><MessageCircle className="mx-auto h-3.5 w-3.5" />{compact(p.metrics!.comments)}</span><span><Share2 className="mx-auto h-3.5 w-3.5" />{compact(p.metrics!.shares)}</span>
                  </div>
                  <span className="shrink-0 rounded-full bg-success/10 px-2 py-0.5 text-xs font-semibold text-success">{(((p.metrics!.likes + p.metrics!.comments + p.metrics!.shares) / p.metrics!.reach) * 100).toFixed(1)}%</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader title="Recent publishing activity" />
            <ol className="relative mt-4 space-y-4 px-5 pb-5">
              {recent.map((p) => (
                <li key={p.id} className="relative flex gap-3">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-success ring-4 ring-success/15" />
                  <div className="min-w-0"><p className="line-clamp-2 text-sm font-medium">{p.headline}</p><p className="mt-0.5 text-xs text-muted">Published {fmtDateTime(p.publishedAt)}</p></div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </>}
    </div>
  )
}
