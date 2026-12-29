import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Inbox,
  Link2,
  Loader2,
  MessageSquare,
  Radio,
  RefreshCw,
  Settings2,
  Target,
  UserRound,
  Users,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
} from '@/components/ui/primitives'
import { StatCard } from '@/components/analytics/charts'
import { ChannelIcon, channelMeta } from '@/components/shared/widgets'
import { useApp } from '@/store/AppContext'
import { buildLogs, logMeta } from '@/lib/ai'
import { isMockMode } from '@/services/api-client'
import { messagingService } from '@/services/messaging.service'
import {
  AUTOMATION_LOG_STATUS_META,
  AUTOMATION_UPDATED_EVENT,
  isPendingWebhookVerification,
  type AutomationOverviewDto,
  type MessagingPlatform,
} from '@/features/automation/types'
import { compact, timeAgo } from '@/lib/utils'
import type { Channel, ChannelConfig } from '@/types'

export default function AutomationOverview() {
  return isMockMode ? <MockAutomationOverview /> : <LiveAutomationOverview />
}

/* ========================================================================== */
/*                              LIVE API MODE                                 */
/* ========================================================================== */

function platformToUi(p: MessagingPlatform): Channel {
  return p === 'WHATSAPP' ? 'whatsapp' : 'messenger'
}

function LiveAutomationOverview() {
  const nav = useNavigate()
  const [data, setData] = useState<AutomationOverviewDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const res = await messagingService.getAutomationOverview()
      setData(res)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load automation overview.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
    const onUpdated = () => void load()
    window.addEventListener(AUTOMATION_UPDATED_EVENT, onUpdated)
    return () => window.removeEventListener(AUTOMATION_UPDATED_EVENT, onUpdated)
  }, [load])

  const platforms: MessagingPlatform[] = ['WHATSAPP', 'MESSENGER']
  const hasExpired =
    data?.channels.some((c) => c.status === 'EXPIRED') ?? false

  return (
    <div className="space-y-6">
      <PageHeader
        title="Automation Overview"
        text="AI-powered replies for WhatsApp Business and Facebook Messenger, grounded in your Knowledge Base."
        actions={
          <Button icon={RefreshCw} loading={loading} onClick={() => void load()}>
            Refresh
          </Button>
        }
      />

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger"
        >
          <span>{error}</span>
          <Button size="sm" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      )}

      {loading && !data ? (
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted">
          <Loader2 className="h-5 w-5 animate-spin text-brand" />
          Loading automation overview…
        </div>
      ) : data ? (
        <>
          {(data.pendingApprovalsCount > 0 ||
            data.escalatedCount > 0 ||
            hasExpired) && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-accent/40 bg-accent/10 p-4 text-sm">
              <AlertTriangle className="h-5 w-5 shrink-0 text-warning" />
              <p className="flex-1">
                <strong>Needs your attention:</strong>{' '}
                {[
                  data.pendingApprovalsCount > 0 &&
                    `${data.pendingApprovalsCount} repl${data.pendingApprovalsCount === 1 ? 'y' : 'ies'} awaiting approval`,
                  data.escalatedCount > 0 &&
                    `${data.escalatedCount} escalated conversation${data.escalatedCount === 1 ? '' : 's'}`,
                  hasExpired && 'a channel needs reconnecting',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <Button
                size="sm"
                variant="primary"
                icon={Inbox}
                onClick={() => nav('/inbox')}
              >
                Review in inbox
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard
              label="Connected channels"
              value={`${data.connectedChannels}/2`}
              icon={Radio}
              tone={data.connectedChannels === 2 ? 'success' : 'warning'}
              hint="WhatsApp & Messenger"
            />
            <StatCard
              label="Incoming messages"
              value={compact(data.totalIncomingMessages)}
              icon={MessageSquare}
              hint="all-time ingested"
            />
            <StatCard
              label="AI replies"
              value={compact(data.aiRepliesCount)}
              icon={Bot}
              tone="success"
              hint={`${data.pendingApprovalsCount} pending approval`}
            />
            <StatCard
              label="Human-handled"
              value={compact(data.humanRepliesCount)}
              icon={Users}
              tone="warning"
              hint={`${data.escalatedCount} escalated`}
            />
            <StatCard
              label="Automation rate"
              value={`${data.automationSuccessRate.toFixed(1)}%`}
              icon={Target}
              tone="success"
              hint="replies resolved by AI"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {platforms.map((platform) => {
              const uiCh = platformToUi(platform)
              const m = channelMeta[uiCh]
              const ch = data.channels.find((c) => c.channel === platform) ?? null
              const ok = ch?.status === 'CONNECTED'
              const routePath =
                platform === 'WHATSAPP'
                  ? '/automation/whatsapp'
                  : '/automation/messenger'

              return (
                <Card key={platform} className="flex flex-col">
                  <div className="flex items-start gap-3 p-5">
                    <ChannelIcon channel={uiCh} size={44} />
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-base font-bold">
                        {platform === 'WHATSAPP'
                          ? 'WhatsApp Business'
                          : 'Facebook Messenger'}
                      </h3>
                      <p className="truncate text-sm text-muted">
                        {ch
                          ? platform === 'WHATSAPP'
                            ? `${ch.displayName}${ch.phoneNumber ? ` · ${ch.phoneNumber}` : ''}`
                            : `Page: ${ch.displayName}`
                          : 'Not connected'}
                      </p>
                    </div>
                    {ok ? (
                      <Badge className="bg-success/10 text-success">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Connected
                      </Badge>
                    ) : isPendingWebhookVerification(ch) ? (
                      <Badge className="bg-accent/15 text-warning">
                        Pending Webhook
                      </Badge>
                    ) : ch?.status === 'EXPIRED' ? (
                      <Badge className="bg-danger/10 text-danger">
                        Reconnect
                      </Badge>
                    ) : (
                      <Badge className="bg-subtle text-muted">
                        {ch ? 'Disconnected' : 'Not connected'}
                      </Badge>
                    )}
                  </div>
                  <dl className="grid grid-cols-3 gap-3 border-t border-line px-5 py-4 text-sm">
                    <div>
                      <dt className="text-xs text-muted">Automation mode</dt>
                      <dd className="mt-0.5 font-medium">
                        {!ok || !ch
                          ? '—'
                          : !ch.isAutomationEnabled
                            ? 'Off'
                            : ch.replyMode === 'AUTOMATIC'
                              ? 'Automatic'
                              : 'Manual approval'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Messages received</dt>
                      <dd className="mt-0.5 font-display text-lg font-bold">
                        {ch ? compact(ch.receivedCount) : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">AI replies sent</dt>
                      <dd className="mt-0.5 font-display text-lg font-bold">
                        {ch ? compact(ch.aiRepliesCount) : '—'}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-auto flex flex-wrap gap-2 border-t border-line px-5 py-3">
                    {!ch || ch.status !== 'CONNECTED' ? (
                      <Link to={routePath}>
                        <Button variant="primary" icon={Link2}>
                          {platform === 'WHATSAPP'
                            ? 'Connect WhatsApp'
                            : 'Connect Facebook Page'}
                        </Button>
                      </Link>
                    ) : (
                      <>
                        <Link to={routePath}>
                          <Button variant="primary" icon={Settings2}>
                            Manage automation
                          </Button>
                        </Link>
                        <Link to="/inbox">
                          <Button icon={Inbox}>Open inbox</Button>
                        </Link>
                      </>
                    )}
                  </div>
                  <span className="sr-only">{m.label}</span>
                </Card>
              )
            })}
          </div>

          <Card>
            <CardHeader
              title="Recent activity"
              subtitle="Incoming messages, AI replies and human interventions"
              action={
                <Link to="/automation/history">
                  <Button size="sm" variant="ghost" icon={ArrowRight}>
                    View history
                  </Button>
                </Link>
              }
            />
            {data.recentActivity.length === 0 ? (
              <EmptyState
                icon={MessageSquare}
                title="No automation activity yet"
                text="Connect a messaging channel and simulate an incoming message in the Social Inbox to see live events here."
                action={
                  <Link to="/inbox">
                    <Button variant="primary" size="sm" icon={Inbox}>
                      Open Social Inbox
                    </Button>
                  </Link>
                }
              />
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {data.recentActivity.map((l) => (
                  <li key={l.id}>
                    <Link
                      to={`/inbox?c=${l.conversationId}`}
                      className="flex items-start gap-3 px-5 py-3 transition-colors hover:bg-subtle/50"
                    >
                      <ChannelIcon channel={platformToUi(l.channel)} size={32} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm">
                          <strong>{l.customerName}</strong>{' '}
                          <span className="text-muted">asked:</span> “
                          {l.incomingText.length > 90
                            ? l.incomingText.slice(0, 90) + '…'
                            : l.incomingText}
                          ”
                        </p>
                        <p className="mt-0.5 flex items-start gap-1.5 text-xs text-muted">
                          {l.status === 'HUMAN_REPLIED' ? (
                            <UserRound className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <Bot className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          )}
                          <span className="line-clamp-1">
                            {l.generatedReplyText ?? 'No reply generated'}
                          </span>
                          {l.confidenceScore !== null && (
                            <span className="shrink-0 font-medium">
                              · {Math.round(l.confidenceScore * 100)}%
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <Badge
                          className={AUTOMATION_LOG_STATUS_META[l.status].cls}
                        >
                          {AUTOMATION_LOG_STATUS_META[l.status].label}
                        </Badge>
                        <span className="text-[11px] text-muted">
                          {timeAgo(l.createdAt)}
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      ) : null}
    </div>
  )
}

/* ========================================================================== */
/*                              MOCK DEMO MODE                                */
/* ========================================================================== */

function MockAutomationOverview() {
  const { channels, conversations } = useApp()
  const nav = useNavigate()
  const logs = useMemo(() => buildLogs(conversations).slice(0, 8), [conversations])
  const connected = channels.filter((c) => c.status === 'connected').length
  const received = channels.reduce((s, c) => s + c.received, 0)
  const ai = channels.reduce((s, c) => s + c.aiReplies, 0)
  const human = channels.reduce((s, c) => s + c.humanReplies, 0)
  const rate = received ? (ai / received) * 100 : 0
  const pending = conversations.filter((c) => c.status === 'pending_approval').length
  const escalated = conversations.filter((c) => c.status === 'escalated').length
  const expired = channels.some((c) => c.status === 'expired')

  const path = (c: ChannelConfig) => (c.channel === 'whatsapp' ? '/automation/whatsapp' : '/automation/messenger')

  return (
    <div className="space-y-6">
      <PageHeader title="Automation Overview" text="AI-powered replies for WhatsApp Business and Facebook Messenger, powered by your knowledge base." />

      {(pending > 0 || escalated > 0 || expired) && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-accent/40 bg-accent/10 p-4 text-sm">
          <AlertTriangle className="h-5 w-5 shrink-0 text-warning" />
          <p className="flex-1"><strong>Needs your attention:</strong> {[pending > 0 && `${pending} replies awaiting approval`, escalated > 0 && `${escalated} escalated conversation${escalated > 1 ? 's' : ''}`, expired && 'a channel needs reconnecting'].filter(Boolean).join(' · ')}</p>
          <Button size="sm" variant="primary" icon={Inbox} onClick={() => nav('/inbox')}>Review in inbox</Button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Connected channels" value={`${connected}/2`} icon={Radio} tone={connected === 2 ? 'success' : 'warning'} hint="WhatsApp & Messenger" />
        <StatCard label="Incoming messages" value={compact(received)} delta={11.3} icon={MessageSquare} hint="last 30 days" />
        <StatCard label="AI replies" value={compact(ai)} delta={18.6} icon={Bot} tone="success" hint="last 30 days" />
        <StatCard label="Human-handled" value={compact(human)} delta={-6.2} icon={Users} tone="warning" hint="last 30 days" />
        <StatCard label="Automation success" value={`${rate.toFixed(1)}%`} delta={2.4} icon={Target} tone="success" hint="replies resolved by AI" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {channels.map((c) => {
          const m = channelMeta[c.channel]; const ok = c.status === 'connected'
          return (
            <Card key={c.channel} className="flex flex-col">
              <div className="flex items-start gap-3 p-5">
                <ChannelIcon channel={c.channel} size={44} />
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-base font-bold">{c.channel === 'whatsapp' ? 'WhatsApp Business' : 'Facebook Messenger'}</h3>
                  <p className="truncate text-sm text-muted">{ok || c.status === 'expired' ? (c.channel === 'whatsapp' ? `${c.displayName} · ${c.phone}` : `Page: ${c.displayName}`) : 'Not connected'}</p>
                </div>
                {ok ? <Badge className="bg-success/10 text-success"><CheckCircle2 className="h-3.5 w-3.5" />Connected</Badge> : c.status === 'expired' ? <Badge className="bg-danger/10 text-danger">Reconnect</Badge> : <Badge className="bg-subtle text-muted">Not connected</Badge>}
              </div>
              <dl className="grid grid-cols-3 gap-3 border-t border-line px-5 py-4 text-sm">
                <div><dt className="text-xs text-muted">Automation mode</dt><dd className="mt-0.5 font-medium">{!ok ? '—' : !c.enabled ? 'Off' : c.mode === 'automatic' ? 'Automatic' : 'Manual approval'}</dd></div>
                <div><dt className="text-xs text-muted">Messages received</dt><dd className="mt-0.5 font-display text-lg font-bold">{ok ? compact(c.received) : '—'}</dd></div>
                <div><dt className="text-xs text-muted">AI replies sent</dt><dd className="mt-0.5 font-display text-lg font-bold">{ok ? compact(c.aiReplies) : '—'}</dd></div>
              </dl>
              <div className="mt-auto flex flex-wrap gap-2 border-t border-line px-5 py-3">
                {c.status === 'disconnected'
                  ? <Link to={path(c)}><Button variant="primary" icon={Link2}>{c.channel === 'whatsapp' ? 'Connect WhatsApp' : 'Connect Facebook Page'}</Button></Link>
                  : <><Link to={path(c)}><Button variant="primary" icon={Settings2}>Manage automation</Button></Link><Link to="/inbox"><Button icon={Inbox}>Open inbox</Button></Link></>}
              </div>
              <span className="sr-only">{m.label}</span>
            </Card>
          )
        })}
      </div>

      <Card>
        <CardHeader title="Recent activity" subtitle="Incoming messages, AI replies and human interventions" action={<Link to="/automation/history"><Button size="sm" variant="ghost" icon={ArrowRight}>View history</Button></Link>} />
        <ul className="mt-3 divide-y divide-line">
          {logs.map((l) => (
            <li key={l.id} className="flex items-start gap-3 px-5 py-3">
              <ChannelIcon channel={l.channel} size={32} />
              <div className="min-w-0 flex-1">
                <p className="text-sm"><strong>{l.customer}</strong> <span className="text-muted">asked:</span> “{l.incoming.length > 90 ? l.incoming.slice(0, 90) + '…' : l.incoming}”</p>
                <p className="mt-0.5 flex items-start gap-1.5 text-xs text-muted">{l.status === 'human' ? <UserRound className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <Bot className="mt-0.5 h-3.5 w-3.5 shrink-0" />}<span className="line-clamp-1">{l.reply}</span></p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1"><Badge className={logMeta[l.status].cls}>{logMeta[l.status].label}</Badge><span className="text-[11px] text-muted">{timeAgo(l.at)}</span></div>
            </li>))}
        </ul>
      </Card>
    </div>
  )
}
