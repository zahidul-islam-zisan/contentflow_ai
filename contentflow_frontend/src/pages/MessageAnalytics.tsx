import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RTip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  AlertTriangle,
  Bot,
  Clock,
  Download,
  Hourglass,
  Inbox,
  Loader2,
  MessageSquare,
  RefreshCw,
  Target,
  UserRound,
} from 'lucide-react'
import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Select,
} from '@/components/ui/primitives'
import { ChartTooltip, COLORS, StatCard } from '@/components/analytics/charts'
import { isMockMode } from '@/services/api-client'
import {
  analyticsService,
  type MessagingAnalyticsOverviewDto,
} from '@/services/analytics.service'
import { useApp } from '@/store/AppContext'
import { compact } from '@/lib/utils'

const WA = '#25D366'
const MS = '#0A7CFF'

export default function MessageAnalytics() {
  return isMockMode ? <MockMessageAnalytics /> : <LiveMessageAnalytics />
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

function formatResponseMs(ms: number): string {
  if (!ms || ms <= 0) return '—'
  if (ms < 1000) return `${Math.round(ms)}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

function LiveMessageAnalytics() {
  const { toast } = useApp()
  const [range, setRange] = useState('30')
  const [data, setData] = useState<MessagingAnalyticsOverviewDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const { from, to } = formatRangeParams(range)
      const res = await analyticsService.getMessagingOverview({ from, to })
      setData(res)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load message analytics.',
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
      (data?.dailyActivityTrends ?? []).map((d) => ({
        day: formatShortDate(d.date),
        incoming: d.incomingMessages,
        ai: d.aiReplies,
        human: d.humanReplies,
        escalations: d.escalations,
      })),
    [data],
  )

  const waVolume =
    data?.channelBreakdown.find((c) => c.channel === 'WHATSAPP')
      ?.incomingMessages ?? 0
  const msVolume =
    data?.channelBreakdown.find((c) => c.channel === 'MESSENGER')
      ?.incomingMessages ?? 0
  const totalVol = waVolume + msVolume

  const outcomeData = useMemo(() => {
    if (!data) return []
    const b = data.logStatusBreakdown
    return [
      { label: 'Auto replied', count: b.autoReplied },
      { label: 'Pending', count: b.pendingApproval },
      { label: 'Human', count: b.humanReplied },
      { label: 'Escalated', count: b.escalated },
      { label: 'Failed', count: b.failed },
    ]
  }, [data])

  const exportCsv = () => {
    if (!data) return
    const rows = [
      ['Date', 'Incoming', 'AI replies', 'Human replies', 'Escalations'],
      ...data.dailyActivityTrends.map((d) => [
        d.date,
        d.incomingMessages,
        d.aiReplies,
        d.humanReplies,
        d.escalations,
      ]),
    ]
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' }),
    )
    a.download = 'message-analytics.csv'
    a.click()
    toast('Report downloaded.')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Message Analytics"
        text="Live WhatsApp & Messenger automation performance computed from PostgreSQL."
        actions={
          <>
            <Select
              className="w-auto"
              value={range}
              onChange={(e) => setRange(e.target.value)}
              aria-label="Date range"
            >
              <option value="7">Last 7 days</option>
              <option value="14">Last 14 days</option>
              <option value="30">Last 30 days</option>
              <option value="all">All time</option>
            </Select>
            <Button icon={RefreshCw} loading={loading} onClick={() => void load()}>
              Refresh
            </Button>
            <Button
              icon={Download}
              disabled={!data || data.dailyActivityTrends.length === 0}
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
          Loading message analytics…
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total incoming messages"
              value={compact(data.totalIncomingMessages)}
              icon={MessageSquare}
              hint={range === 'all' ? 'all time' : `last ${range} days`}
            />
            <StatCard
              label="Total AI replies"
              value={compact(data.totalAiReplies)}
              icon={Bot}
              tone="success"
              hint={range === 'all' ? 'all time' : `last ${range} days`}
            />
            <StatCard
              label="Human replies"
              value={compact(data.totalHumanReplies)}
              icon={UserRound}
              tone="warning"
              hint={range === 'all' ? 'all time' : `last ${range} days`}
            />
            <StatCard
              label="AI automation rate"
              value={`${data.aiAutomationRate.toFixed(1)}%`}
              icon={Target}
              tone="success"
              hint="replies handled by AI"
            />
            <StatCard
              label="Pending approvals"
              value={data.pendingApprovals}
              icon={Hourglass}
              tone="warning"
              hint="awaiting review"
            />
            <StatCard
              label="Escalated conversations"
              value={data.escalatedConversations}
              icon={AlertTriangle}
              tone="danger"
              hint="needs human takeover"
            />
            <StatCard
              label="Avg. response time"
              value={formatResponseMs(data.averageResponseTimeMs)}
              icon={Clock}
              tone="success"
              hint="RAG pipeline latency"
            />
            <Card className="flex flex-col items-start justify-between p-5">
              <p className="text-sm font-medium text-muted">Needs review</p>
              <p className="mt-1 text-xs text-muted">
                Approve AI drafts and take over escalated chats.
              </p>
              <Link to="/inbox" className="mt-3">
                <Button variant="primary" icon={Inbox}>
                  Open inbox
                </Button>
              </Link>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader
                title="Incoming messages over time"
                subtitle="Messages received per day"
              />
              {trendData.length === 0 ? (
                <EmptyState
                  icon={MessageSquare}
                  title="No message activity yet"
                  text="Simulate or receive messages in the Social Inbox to populate charts."
                />
              ) : (
                <div className="h-72 px-2 pb-4 pt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={trendData}
                      margin={{ left: -12, right: 12, top: 8 }}
                    >
                      <defs>
                        <linearGradient id="gi-live" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={COLORS.brand} stopOpacity={0.28} />
                          <stop offset="100%" stopColor={COLORS.brand} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} strokeDasharray="3 3" />
                      <XAxis dataKey="day" tickLine={false} axisLine={false} />
                      <YAxis tickLine={false} axisLine={false} allowDecimals={false} />
                      <RTip content={<ChartTooltip />} />
                      <Area
                        type="monotone"
                        dataKey="incoming"
                        name="Incoming"
                        stroke={COLORS.brand}
                        strokeWidth={2.5}
                        fill="url(#gi-live)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader
                title="WhatsApp vs Messenger"
                subtitle="Incoming volume by channel"
              />
              {totalVol === 0 ? (
                <EmptyState
                  icon={MessageSquare}
                  title="No channel volume yet"
                  text="Volume split appears after incoming messages are logged."
                />
              ) : (
                <div className="flex h-72 flex-col items-center justify-center px-4 pb-4">
                  <div className="h-48 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={[
                            { name: 'WhatsApp', value: waVolume },
                            { name: 'Messenger', value: msVolume },
                          ]}
                          dataKey="value"
                          innerRadius={55}
                          outerRadius={80}
                          paddingAngle={3}
                          stroke="none"
                        >
                          <Cell fill={WA} />
                          <Cell fill={MS} />
                        </Pie>
                        <RTip content={<ChartTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="mt-2 flex gap-6 text-sm">
                    {[
                      ['WhatsApp', waVolume, WA],
                      ['Messenger', msVolume, MS],
                    ].map(([n, v, c]) => (
                      <span
                        key={n as string}
                        className="flex items-center gap-2"
                      >
                        <i
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ background: c as string }}
                        />
                        <span className="text-muted">{n as string}</span>
                        <strong>{compact(v as number)}</strong>
                        <span className="text-xs text-muted">
                          (
                          {totalVol > 0
                            ? Math.round(((v as number) / totalVol) * 100)
                            : 0}
                          %)
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="AI vs human replies"
                subtitle="Who answered each day"
              />
              {trendData.length === 0 ? (
                <EmptyState
                  icon={Bot}
                  title="No replies yet"
                  text="Daily reply breakdowns appear after conversations begin."
                />
              ) : (
                <div className="h-64 px-2 pb-4 pt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={trendData}
                      margin={{ left: -12, right: 8, top: 8 }}
                    >
                      <CartesianGrid vertical={false} strokeDasharray="3 3" />
                      <XAxis dataKey="day" tickLine={false} axisLine={false} />
                      <YAxis tickLine={false} axisLine={false} allowDecimals={false} />
                      <RTip
                        content={<ChartTooltip />}
                        cursor={{ fill: 'rgb(var(--subtle))' }}
                      />
                      <Legend
                        iconType="circle"
                        iconSize={8}
                        formatter={(v) => (
                          <span className="text-xs text-muted">{v}</span>
                        )}
                      />
                      <Bar
                        dataKey="ai"
                        name="AI replies"
                        stackId="a"
                        fill={COLORS.brand}
                      />
                      <Bar
                        dataKey="human"
                        name="Human replies"
                        stackId="a"
                        fill={COLORS.accent}
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
            <Card>
              <CardHeader
                title="Automation outcome breakdown"
                subtitle="Total logs grouped by resolution status"
              />
              <div className="h-64 px-2 pb-4 pt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={outcomeData}
                    margin={{ left: -12, right: 8, top: 8 }}
                  >
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} />
                    <YAxis tickLine={false} axisLine={false} allowDecimals={false} />
                    <RTip
                      content={<ChartTooltip />}
                      cursor={{ fill: 'rgb(var(--subtle))' }}
                    />
                    <Bar
                      dataKey="count"
                      name="Logs"
                      fill={COLORS.success}
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  )
}

/* ========================================================================== */
/*                              MOCK DEMO MODE                                */
/* ========================================================================== */

const series = Array.from({ length: 30 }, (_, i) => {
  const d = new Date(Date.now() - (29 - i) * 86400_000)
  const wave = 1 + Math.sin(i / 2.3) * 0.18 + (i % 7 === 5 || i % 7 === 6 ? -0.12 : 0.05)
  const whatsapp = Math.round(46 * wave + i * 0.6); const messenger = Math.round(30 * wave + i * 0.35)
  const incoming = whatsapp + messenger
  const rate = Math.min(0.9, 0.7 + i * 0.006 + Math.sin(i / 3) * 0.03)
  const ai = Math.round(incoming * rate); const human = incoming - ai
  return { day: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), whatsapp, messenger, incoming, ai, human, rate: +(rate * 100).toFixed(1) }
})
const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: `${h % 12 || 12}${h < 12 ? 'a' : 'p'}`, conversations: Math.round(6 + 34 * Math.exp(-((h - 11) ** 2) / 20) + 26 * Math.exp(-((h - 20) ** 2) / 10)) }))

function MockMessageAnalytics() {
  const { conversations, toast } = useApp()
  const [range, setRange] = useState('14')
  const data = useMemo(() => series.slice(-Number(range)), [range])
  const t = useMemo(() => data.reduce((a, d) => ({ incoming: a.incoming + d.incoming, ai: a.ai + d.ai, human: a.human + d.human, wa: a.wa + d.whatsapp, ms: a.ms + d.messenger }), { incoming: 0, ai: 0, human: 0, wa: 0, ms: 0 }), [data])
  const pending = conversations.filter((c) => c.status === 'pending_approval').length
  const escalated = conversations.filter((c) => c.status === 'escalated').length
  const rate = t.incoming ? (t.ai / t.incoming) * 100 : 0
  const avg = Math.max(2, 14 - Number(range) / 10)
  const tick = Math.max(0, Math.floor(data.length / 7) - 1)

  const exportCsv = () => {
    const rows = [['Date', 'WhatsApp', 'Messenger', 'Incoming', 'AI replies', 'Human replies', 'Automation rate %'], ...data.map((d) => [d.day, d.whatsapp, d.messenger, d.incoming, d.ai, d.human, d.rate])]
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' })); a.download = 'message-analytics.csv'; a.click(); toast('Report downloaded.')
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Message Analytics" text="How well AI automation is handling customer conversations." actions={<>
        <Select className="w-auto" value={range} onChange={(e) => setRange(e.target.value)} aria-label="Date range"><option value="7">Last 7 days</option><option value="14">Last 14 days</option><option value="30">Last 30 days</option></Select>
        <Button icon={Download} onClick={exportCsv}>Export CSV</Button></>} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total incoming messages" value={compact(t.incoming)} delta={11.3} icon={MessageSquare} hint={`last ${range} days`} />
        <StatCard label="Total AI replies" value={compact(t.ai)} delta={18.6} icon={Bot} tone="success" hint={`last ${range} days`} />
        <StatCard label="Human replies" value={compact(t.human)} delta={-8.4} icon={UserRound} tone="warning" hint={`last ${range} days`} />
        <StatCard label="AI automation rate" value={`${rate.toFixed(1)}%`} delta={3.1} icon={Target} tone="success" hint="replies handled by AI" />
        <StatCard label="Pending approvals" value={pending} icon={Hourglass} tone="warning" hint="right now" />
        <StatCard label="Escalated conversations" value={escalated} icon={AlertTriangle} tone="danger" hint="right now" />
        <StatCard label="Avg. response time" value={`${avg.toFixed(0)}s`} delta={-12} icon={Clock} tone="success" hint="AI replies" />
        <Card className="flex flex-col items-start justify-between p-5"><p className="text-sm font-medium text-muted">Needs review</p><p className="mt-1 text-xs text-muted">Approve drafts and take over escalated chats.</p><Link to="/inbox" className="mt-3"><Button variant="primary" icon={Inbox}>Open inbox</Button></Link></Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Incoming messages over time" subtitle="Messages received per day" />
          <div className="h-72 px-2 pb-4 pt-4"><ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ left: -12, right: 12, top: 8 }}>
              <defs><linearGradient id="gi" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={COLORS.brand} stopOpacity={0.28} /><stop offset="100%" stopColor={COLORS.brand} stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" /><XAxis dataKey="day" tickLine={false} axisLine={false} interval={tick} /><YAxis tickLine={false} axisLine={false} />
              <RTip content={<ChartTooltip />} /><Area type="monotone" dataKey="incoming" name="Incoming" stroke={COLORS.brand} strokeWidth={2.5} fill="url(#gi)" />
            </AreaChart></ResponsiveContainer></div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="WhatsApp vs Messenger" subtitle="Message volume by channel" />
          <div className="flex h-72 flex-col items-center justify-center px-4 pb-4">
            <div className="h-48 w-full"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={[{ name: 'WhatsApp', value: t.wa }, { name: 'Messenger', value: t.ms }]} dataKey="value" innerRadius={55} outerRadius={80} paddingAngle={3} stroke="none"><Cell fill={WA} /><Cell fill={MS} /></Pie><RTip content={<ChartTooltip />} /></PieChart></ResponsiveContainer></div>
            <div className="mt-2 flex gap-6 text-sm">{[['WhatsApp', t.wa, WA], ['Messenger', t.ms, MS]].map(([n, v, c]) => <span key={n as string} className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ background: c as string }} /><span className="text-muted">{n as string}</span><strong>{compact(v as number)}</strong> <span className="text-xs text-muted">({Math.round(((v as number) / t.incoming) * 100)}%)</span></span>)}</div>
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="AI vs human replies" subtitle="Who answered each day" />
          <div className="h-64 px-2 pb-4 pt-4"><ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ left: -12, right: 8, top: 8 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" /><XAxis dataKey="day" tickLine={false} axisLine={false} interval={tick} /><YAxis tickLine={false} axisLine={false} />
              <RTip content={<ChartTooltip />} cursor={{ fill: 'rgb(var(--subtle))' }} /><Legend iconType="circle" iconSize={8} formatter={(v) => <span className="text-xs text-muted">{v}</span>} />
              <Bar dataKey="ai" name="AI replies" stackId="a" fill={COLORS.brand} /><Bar dataKey="human" name="Human replies" stackId="a" fill={COLORS.accent} radius={[4, 4, 0, 0]} />
            </BarChart></ResponsiveContainer></div>
        </Card>
        <Card>
          <CardHeader title="Automation success rate" subtitle="Share of messages resolved by AI" />
          <div className="h-64 px-2 pb-4 pt-4"><ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ left: -4, right: 12, top: 8 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" /><XAxis dataKey="day" tickLine={false} axisLine={false} interval={tick} /><YAxis tickLine={false} axisLine={false} unit="%" domain={[50, 100]} />
              <RTip content={<ChartTooltip />} /><Line type="monotone" dataKey="rate" name="Success rate %" stroke={COLORS.success} strokeWidth={2.5} dot={false} />
            </LineChart></ResponsiveContainer></div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Daily conversation activity" subtitle="Average conversations started by hour of day (GMT+6)" />
        <div className="h-60 px-2 pb-4 pt-4"><ResponsiveContainer width="100%" height="100%">
          <BarChart data={hourly} margin={{ left: -12, right: 8, top: 8 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" /><XAxis dataKey="hour" tickLine={false} axisLine={false} interval={1} /><YAxis tickLine={false} axisLine={false} />
            <RTip content={<ChartTooltip />} cursor={{ fill: 'rgb(var(--subtle))' }} /><Bar dataKey="conversations" name="Conversations" fill={COLORS.brand} radius={[4, 4, 0, 0]} />
          </BarChart></ResponsiveContainer></div>
      </Card>
    </div>
  )
}
