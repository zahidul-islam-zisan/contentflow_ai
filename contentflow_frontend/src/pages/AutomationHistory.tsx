import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bot,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  History,
  Inbox,
  Loader2,
  RefreshCw,
  Search,
  UserRound,
  X,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  IconButton,
  Input,
  PageHeader,
  Select,
} from '@/components/ui/primitives'
import { Drawer } from '@/components/ui/overlays'
import {
  ChannelBadge,
  ChannelIcon,
  Pagination,
  usePagination,
} from '@/components/shared/widgets'
import { useApp } from '@/store/AppContext'
import { buildLogs, logMeta } from '@/lib/ai'
import { isMockMode } from '@/services/api-client'
import { messagingService } from '@/services/messaging.service'
import {
  AUTOMATION_LOG_STATUS_META,
  parseRetrievedSources,
  type AiReplyMode,
  type AutomationLogDto,
  type AutomationLogStatus,
  type MessagingPlatform,
  type PaginationMeta,
} from '@/features/automation/types'
import type { AutoLog, AutoMode, Channel, LogStatus } from '@/types'
import { fmtDateTime, timeAgo } from '@/lib/utils'

export default function AutomationHistory() {
  return isMockMode ? <MockAutomationHistory /> : <LiveAutomationHistory />
}

/* ========================================================================== */
/*                              LIVE API MODE                                 */
/* ========================================================================== */

function platformToUi(p: MessagingPlatform): Channel {
  return p === 'WHATSAPP' ? 'whatsapp' : 'messenger'
}

function LiveAutomationHistory() {
  const [logs, setLogs] = useState<AutomationLogDto[]>([])
  const [meta, setMeta] = useState<PaginationMeta>({
    total: 0,
    page: 1,
    limit: 15,
    totalPages: 1,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [q, setQ] = useState('')
  const [ch, setCh] = useState<'ALL' | MessagingPlatform>('ALL')
  const [st, setSt] = useState<'ALL' | AutomationLogStatus>('ALL')
  const [mode, setMode] = useState<'ALL' | AiReplyMode>('ALL')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<AutomationLogDto | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await messagingService.listAutomationLogs({
        page,
        limit: 15,
        channel: ch === 'ALL' ? undefined : ch,
        status: st === 'ALL' ? undefined : st,
        modeUsed: mode === 'ALL' ? undefined : mode,
        search: q.trim() || undefined,
      })
      setLogs(res.items)
      setMeta(res.meta)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load automation history.',
      )
    } finally {
      setLoading(false)
    }
  }, [page, ch, st, mode, q])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = Boolean(q || ch !== 'ALL' || st !== 'ALL' || mode !== 'ALL')
  const clear = () => {
    setQ('')
    setCh('ALL')
    setSt('ALL')
    setMode('ALL')
    setPage(1)
  }

  const selectedSources = selected
    ? parseRetrievedSources(selected.retrievedSources)
    : []

  return (
    <div>
      <PageHeader
        title="Automation History"
        text="Every incoming customer message, AI reply, retrieved knowledge source, and human intervention."
        actions={
          <div className="flex items-center gap-2">
            <Button
              icon={RefreshCw}
              loading={loading}
              onClick={() => void load()}
            >
              Refresh
            </Button>
            <Link to="/inbox">
              <Button icon={Inbox}>Open inbox</Button>
            </Link>
          </div>
        }
      />

      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input
            className="!pl-9"
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setPage(1)
            }}
            placeholder="Search customer or message…"
            aria-label="Search history"
          />
        </div>
        <Select
          className="w-auto"
          value={ch}
          onChange={(e) => {
            setCh(e.target.value as 'ALL' | MessagingPlatform)
            setPage(1)
          }}
          aria-label="Channel"
        >
          <option value="ALL">All channels</option>
          <option value="WHATSAPP">WhatsApp</option>
          <option value="MESSENGER">Messenger</option>
        </Select>
        <Select
          className="w-auto"
          value={st}
          onChange={(e) => {
            setSt(e.target.value as 'ALL' | AutomationLogStatus)
            setPage(1)
          }}
          aria-label="Status"
        >
          <option value="ALL">All statuses</option>
          {(Object.keys(AUTOMATION_LOG_STATUS_META) as AutomationLogStatus[]).map(
            (s) => (
              <option key={s} value={s}>
                {AUTOMATION_LOG_STATUS_META[s].label}
              </option>
            ),
          )}
        </Select>
        <Select
          className="w-auto"
          value={mode}
          onChange={(e) => {
            setMode(e.target.value as 'ALL' | AiReplyMode)
            setPage(1)
          }}
          aria-label="Automation mode"
        >
          <option value="ALL">All modes</option>
          <option value="AUTOMATIC">Automatic</option>
          <option value="MANUAL">Manual approval</option>
        </Select>
        {filtered && (
          <Button variant="ghost" size="sm" icon={X} onClick={clear}>
            Clear
          </Button>
        )}
      </Card>

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger"
        >
          <span>{error}</span>
          <Button size="sm" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      )}

      <Card className="overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted">
            <Loader2 className="h-5 w-5 animate-spin text-brand" />
            Loading automation history…
          </div>
        ) : logs.length === 0 ? (
          <EmptyState
            icon={History}
            title="No activity found"
            text={
              filtered
                ? 'No automation events match these filters.'
                : 'Simulate or receive customer messages in the Social Inbox to populate automation logs.'
            }
            action={
              filtered ? (
                <Button onClick={clear}>Clear filters</Button>
              ) : (
                <Link to="/inbox">
                  <Button variant="primary" icon={Inbox}>
                    Open Social Inbox
                  </Button>
                </Link>
              )
            }
          />
        ) : (
          <>
            <div className="hidden grid-cols-[170px_1fr_1fr_115px_150px_100px_48px] gap-4 border-b border-line bg-subtle/50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted 2xl:grid">
              <span>Customer</span>
              <span>Incoming message</span>
              <span>Reply</span>
              <span>Mode</span>
              <span>Status</span>
              <span>Time</span>
              <span />
            </div>
            <ul className="divide-y divide-line">
              {logs.map((l) => (
                <li
                  key={l.id}
                  className="grid items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-subtle/50 2xl:grid-cols-[170px_1fr_1fr_115px_150px_100px_48px]"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <ChannelIcon channel={platformToUi(l.channel)} size={28} />
                    <span className="truncate text-sm font-semibold">
                      {l.customerName}
                    </span>
                  </span>
                  <p className="line-clamp-2 text-sm">{l.incomingText}</p>
                  <p className="line-clamp-2 flex items-start gap-1.5 text-sm text-muted">
                    {l.status === 'HUMAN_REPLIED' ? (
                      <UserRound className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <Bot className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>{l.generatedReplyText ?? '—'}</span>
                  </p>
                  <span className="text-sm text-muted">
                    {l.modeUsed === 'AUTOMATIC'
                      ? 'Automatic'
                      : 'Manual approval'}
                  </span>
                  <span>
                    <Badge
                      className={AUTOMATION_LOG_STATUS_META[l.status].cls}
                    >
                      {AUTOMATION_LOG_STATUS_META[l.status].label}
                    </Badge>
                  </span>
                  <span className="text-xs text-muted">
                    {timeAgo(l.createdAt)}
                  </span>
                  <span className="2xl:text-right">
                    <IconButton
                      icon={Eye}
                      label="Inspect"
                      onClick={() => setSelected(l)}
                    />
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-muted">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} total log
                {meta.total === 1 ? '' : 's'})
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  icon={ChevronLeft}
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  icon={ChevronRight}
                  disabled={meta.page >= meta.totalPages}
                  onClick={() =>
                    setPage((p) => Math.min(meta.totalPages, p + 1))
                  }
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      <Drawer
        open={!!selected}
        onClose={() => setSelected(null)}
        title="Automation event"
        description={
          selected
            ? `${selected.customerName} · ${fmtDateTime(selected.createdAt)}`
            : ''
        }
        footer={
          selected && (
            <Link to={`/inbox?c=${selected.conversationId}`}>
              <Button variant="primary" icon={Inbox}>
                Open in Social Inbox
              </Button>
            </Link>
          )
        }
      >
        {selected && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <ChannelBadge channel={platformToUi(selected.channel)} />
              <Badge
                className={AUTOMATION_LOG_STATUS_META[selected.status].cls}
              >
                {AUTOMATION_LOG_STATUS_META[selected.status].label}
              </Badge>
              <Badge className="bg-subtle text-muted">
                {selected.modeUsed === 'AUTOMATIC'
                  ? 'Automatic mode'
                  : 'Manual approval'}
              </Badge>
              {selected.responseTimeMs !== null && (
                <Badge className="bg-subtle text-muted">
                  <Clock className="h-3 w-3" />
                  {selected.responseTimeMs} ms
                </Badge>
              )}
            </div>

            {selected.errorMessage && (
              <p
                role="alert"
                className="rounded-lg bg-danger/10 p-3 text-sm text-danger"
              >
                {selected.errorMessage}
              </p>
            )}

            <div className="space-y-3">
              <div className="max-w-[90%] rounded-2xl rounded-bl-md bg-subtle px-3.5 py-2.5 text-sm">
                <p className="mb-0.5 text-[11px] font-medium text-muted">
                  {selected.customerName}
                </p>
                {selected.incomingText}
              </div>
              <div className="ml-auto max-w-[90%] rounded-2xl rounded-br-md bg-brand-soft px-3.5 py-2.5 text-sm">
                <p className="mb-0.5 flex items-center gap-1 text-[11px] font-medium text-muted">
                  {selected.status === 'HUMAN_REPLIED' ? (
                    <UserRound className="h-3 w-3" />
                  ) : (
                    <Bot className="h-3 w-3 text-brand" />
                  )}
                  {selected.status === 'HUMAN_REPLIED'
                    ? 'Human reply'
                    : 'AI reply'}
                </p>
                {selected.generatedReplyText ?? 'No reply recorded.'}
              </div>
            </div>

            <div>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                <BookOpen className="h-3.5 w-3.5" />
                Knowledge sources retrieved
              </p>
              {selectedSources.length > 0 ? (
                <ul className="space-y-2">
                  {selectedSources.map((s, idx) => (
                    <li
                      key={`${s.sourceId ?? s.sourceTitle}-${idx}`}
                      className="rounded-lg border border-line p-3 text-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-medium">{s.sourceTitle}</p>
                        {typeof s.score === 'number' && (
                          <Badge className="bg-success/10 text-success">
                            {Math.round(s.score * 100)}% match
                          </Badge>
                        )}
                      </div>
                      {s.excerpt && (
                        <p className="mt-1 line-clamp-3 text-xs text-muted">
                          {s.excerpt}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-lg bg-subtle p-3 text-sm text-muted">
                  No knowledge sources were matched for this message.
                </p>
              )}
            </div>

            {selected.confidenceScore !== null && (
              <div>
                <div className="mb-1 flex justify-between text-xs text-muted">
                  <span>Confidence</span>
                  <span>{Math.round(selected.confidenceScore * 100)}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-subtle">
                  <div
                    className="h-full rounded-full bg-brand"
                    style={{
                      width: `${Math.min(100, Math.round(selected.confidenceScore * 100))}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  )
}

/* ========================================================================== */
/*                              MOCK DEMO MODE                                */
/* ========================================================================== */

function MockAutomationHistory() {
  const { conversations, knowledge } = useApp()
  const logs = useMemo(() => buildLogs(conversations), [conversations])
  const [q, setQ] = useState('')
  const [ch, setCh] = useState<Channel | 'all'>('all')
  const [st, setSt] = useState<LogStatus | 'all'>('all')
  const [mode, setMode] = useState<AutoMode | 'all'>('all')
  const [range, setRange] = useState('all')
  const [view, setView] = useState<AutoLog | null>(null)

  const rows = useMemo(() => {
    const cutoff = range === 'all' ? 0 : Date.now() - (range === 'today' ? 1 : +range) * 86400_000
    return logs.filter((l) => (ch === 'all' || l.channel === ch) && (st === 'all' || l.status === st) && (mode === 'all' || l.mode === mode) && +new Date(l.at) >= cutoff
      && (!q || `${l.customer} ${l.incoming} ${l.reply}`.toLowerCase().includes(q.toLowerCase())))
  }, [logs, q, ch, st, mode, range])
  const pg = usePagination(rows, 8, `${q}|${ch}|${st}|${mode}|${range}`)
  const filtered = q || ch !== 'all' || st !== 'all' || mode !== 'all' || range !== 'all'
  const clear = () => { setQ(''); setCh('all'); setSt('all'); setMode('all'); setRange('all') }
  const conv = view?.conversationId ? conversations.find((c) => c.id === view.conversationId) : undefined

  return (
    <div>
      <PageHeader title="Automation History" text="Every customer message, AI reply and human intervention across your channels." actions={<Link to="/inbox"><Button icon={Inbox}>Open inbox</Button></Link>} />
      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-[200px] flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" /><Input className="!pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search customer or message…" aria-label="Search history" /></div>
        <Select className="w-auto" value={ch} onChange={(e) => setCh(e.target.value as Channel | 'all')} aria-label="Channel"><option value="all">All channels</option><option value="whatsapp">WhatsApp</option><option value="messenger">Messenger</option></Select>
        <Select className="w-auto" value={range} onChange={(e) => setRange(e.target.value)} aria-label="Date range"><option value="all">All time</option><option value="today">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></Select>
        <Select className="w-auto" value={st} onChange={(e) => setSt(e.target.value as LogStatus | 'all')} aria-label="Status"><option value="all">All statuses</option>{(Object.keys(logMeta) as LogStatus[]).map((s) => <option key={s} value={s}>{logMeta[s].label}</option>)}</Select>
        <Select className="w-auto" value={mode} onChange={(e) => setMode(e.target.value as AutoMode | 'all')} aria-label="Automation mode"><option value="all">All modes</option><option value="automatic">Automatic</option><option value="manual">Manual approval</option></Select>
        {filtered && <Button variant="ghost" size="sm" icon={X} onClick={clear}>Clear</Button>}
      </Card>
      <Card className="overflow-hidden">
        {rows.length === 0 ? <EmptyState icon={History} title="No activity found" text="No automation events match these filters." action={<Button onClick={clear}>Clear filters</Button>} /> : (<>
          <div className="hidden grid-cols-[170px_1fr_1fr_110px_150px_100px_48px] gap-4 border-b border-line bg-subtle/50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted 2xl:grid"><span>Customer</span><span>Incoming message</span><span>Reply</span><span>Mode</span><span>Status</span><span>Time</span><span /></div>
          <ul className="divide-y divide-line">
            {pg.slice.map((l) => (
              <li key={l.id} className="grid items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-subtle/50 2xl:grid-cols-[170px_1fr_1fr_110px_150px_100px_48px]">
                <span className="flex min-w-0 items-center gap-2.5"><ChannelIcon channel={l.channel} size={28} /><span className="truncate text-sm font-semibold">{l.customer}</span></span>
                <p className="line-clamp-2 text-sm">{l.incoming}</p>
                <p className="line-clamp-2 flex items-start gap-1.5 text-sm text-muted">{l.status === 'human' ? <UserRound className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <Bot className="mt-0.5 h-3.5 w-3.5 shrink-0" />}<span>{l.reply}</span></p>
                <span className="text-sm text-muted">{l.mode === 'automatic' ? 'Automatic' : 'Manual approval'}</span>
                <span><Badge className={logMeta[l.status].cls}>{logMeta[l.status].label}</Badge></span>
                <span className="text-xs text-muted">{timeAgo(l.at)}</span>
                <span className="2xl:text-right"><IconButton icon={Eye} label="Inspect" onClick={() => setView(l)} /></span>
              </li>))}
          </ul>
          <Pagination {...pg} onChange={pg.setPage} />
        </>)}
      </Card>

      <Drawer open={!!view} onClose={() => setView(null)} title="Automation event" description={view ? `${view.customer} · ${fmtDateTime(view.at)}` : ''}
        footer={conv && <Link to={`/inbox?c=${conv.id}`}><Button variant="primary" icon={Inbox}>Open in inbox</Button></Link>}>
        {view && <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2"><ChannelBadge channel={view.channel} /><Badge className={logMeta[view.status].cls}>{logMeta[view.status].label}</Badge><Badge className="bg-subtle text-muted">{view.mode === 'automatic' ? 'Automatic mode' : 'Manual approval'}</Badge></div>
          <div className="space-y-3">
            <div className="max-w-[90%] rounded-2xl rounded-bl-md bg-subtle px-3.5 py-2.5 text-sm"><p className="mb-0.5 text-[11px] font-medium text-muted">{view.customer}</p>{view.incoming}</div>
            <div className="ml-auto max-w-[90%] rounded-2xl rounded-br-md bg-brand-soft px-3.5 py-2.5 text-sm"><p className="mb-0.5 flex items-center gap-1 text-[11px] font-medium text-muted">{view.status === 'human' ? <UserRound className="h-3 w-3" /> : <Bot className="h-3 w-3 text-brand" />}{view.status === 'human' ? 'Human reply' : 'AI reply'}</p>{view.reply}</div>
          </div>
          <div><p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted"><BookOpen className="h-3.5 w-3.5" />Knowledge sources used</p>
            {view.sources.length ? <ul className="space-y-2">{view.sources.map((s) => { const k = knowledge.find((x) => x.title === s); return <li key={s} className="rounded-lg border border-line p-3 text-sm"><p className="font-medium">{s}</p>{k && <p className="mt-0.5 line-clamp-2 text-xs text-muted">{k.content}</p>}</li> })}</ul> : <p className="rounded-lg bg-subtle p-3 text-sm text-muted">No sources were retrieved, so the fallback or a human handled this message.</p>}</div>
          <div><div className="mb-1 flex justify-between text-xs text-muted"><span>Confidence</span><span>{Math.round(view.confidence * 100)}%</span></div><div className="h-1.5 rounded-full bg-subtle"><div className="h-full rounded-full bg-brand" style={{ width: `${view.confidence * 100}%` }} /></div></div>
          {!conv && <p className="text-xs text-muted">The full conversation thread isn’t available for archived events.</p>}
        </div>}
      </Drawer>
    </div>
  )
}
