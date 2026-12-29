import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Hand,
  Inbox,
  Info,
  Link2,
  Loader2,
  RefreshCw,
  Save,
  Settings2,
  ShieldCheck,
  Trash2,
  Unlink,
  UserCheck,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  PageHeader,
  Select,
  Textarea,
  Toggle,
} from '@/components/ui/primitives'
import { ConfirmDialog, Drawer, Modal } from '@/components/ui/overlays'
import {
  ChannelIcon,
  InfoTip,
  channelMeta,
} from '@/components/shared/widgets'
import { ConnectChannelModal } from '@/components/automation/ConnectChannelModal'
import { useApp } from '@/store/AppContext'
import { isMockMode } from '@/services/api-client'
import { messagingService } from '@/services/messaging.service'
import {
  isPendingWebhookVerification,
  notifyAutomationUpdated,
  type AiReplyMode,
  type MessagingChannelDto,
  type MessagingPlatform,
  type OutOfScopePolicy,
} from '@/features/automation/types'
import type { AutoMode, Channel, ChannelConfig } from '@/types'
import { cn, compact, fmtDate } from '@/lib/utils'

const TIMEZONES = [
  'Asia/Dhaka',
  'UTC',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Dubai',
  'Europe/London',
  'America/New_York',
  'America/Los_Angeles',
]

export default function ChannelAutomation({ channel }: { channel: Channel }) {
  return isMockMode ? (
    <MockInner key={channel} channel={channel} />
  ) : (
    <LiveInner key={channel} channel={channel} />
  )
}

/* ========================================================================== */
/*                              LIVE API MODE                                 */
/* ========================================================================== */

interface LiveDraft {
  welcomeMessage: string
  fallbackMessage: string
  handoverEnabled: boolean
  handoverKeywords: string
  thresholdPct: number
  businessHoursEnabled: boolean
  businessHoursTimezone: string
  businessHoursStart: string
  businessHoursEnd: string
  outOfHoursMessage: string
  outOfScopePolicy: OutOfScopePolicy
}

function dtoToDraft(ch: MessagingChannelDto): LiveDraft {
  return {
    welcomeMessage: ch.welcomeMessage ?? '',
    fallbackMessage: ch.fallbackMessage ?? '',
    handoverEnabled: ch.handoverEnabled,
    handoverKeywords: ch.handoverKeywords.join(', '),
    thresholdPct: Math.round(ch.confidenceThreshold * 100),
    businessHoursEnabled: ch.businessHoursEnabled,
    businessHoursTimezone: ch.businessHoursTimezone || 'Asia/Dhaka',
    businessHoursStart: ch.businessHoursStart ?? '09:00',
    businessHoursEnd: ch.businessHoursEnd ?? '18:00',
    outOfHoursMessage: ch.outOfHoursMessage ?? '',
    outOfScopePolicy: ch.outOfScopePolicy,
  }
}

function LiveInner({ channel }: { channel: Channel }) {
  const { toast } = useApp()
  const meta = channelMeta[channel]
  const isWA = channel === 'whatsapp'
  const platformEnum: MessagingPlatform = isWA ? 'WHATSAPP' : 'MESSENGER'

  const [record, setRecord] = useState<MessagingChannelDto | null>(null)
  const [draft, setDraft] = useState<LiveDraft | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [pendingCount, setPendingCount] = useState(0)

  const [connectModal, setConnectModal] = useState<
    null | 'connect' | 'reconnect' | 'webhook'
  >(null)
  const [disc, setDisc] = useState(false)
  const [delConfirm, setDelConfirm] = useState(false)
  const [manage, setManage] = useState(false)
  const [confirmAuto, setConfirmAuto] = useState<null | 'automatic' | 'enable'>(null)
  const [ack, setAck] = useState(false)

  const load = useCallback(async () => {
    setError(null)
    try {
      const [channels, pendingConvs] = await Promise.all([
        messagingService.listChannels({ channel: platformEnum }),
        messagingService
          .listConversations({
            channel: platformEnum,
            status: 'PENDING_APPROVAL',
            limit: 1,
          })
          .catch(() => null),
      ])
      const ch = channels[0] ?? null
      setRecord(ch)
      setDraft(ch ? dtoToDraft(ch) : null)
      setPendingCount(pendingConvs?.meta.total ?? 0)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load channel automation settings.',
      )
    } finally {
      setLoading(false)
    }
  }, [platformEnum])

  useEffect(() => {
    void load()
  }, [load])

  const connected = record?.status === 'CONNECTED'
  const pendingWebhook = isPendingWebhookVerification(record)
  const dirty =
    record && draft
      ? JSON.stringify(dtoToDraft(record)) !== JSON.stringify(draft)
      : false

  const set = <K extends keyof LiveDraft>(k: K, v: LiveDraft[K]) => {
    setDraft((prev) => (prev ? { ...prev, [k]: v } : prev))
  }

  const patchChannel = async (
    payload: Parameters<typeof messagingService.updateChannel>[1],
    successMsg: string,
  ) => {
    if (!record) return
    setSaving(true)
    try {
      const updated = await messagingService.updateChannel(record.id, payload)
      setRecord(updated)
      setDraft(dtoToDraft(updated))
      notifyAutomationUpdated()
      toast(successMsg)
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to update channel.',
        'error',
      )
    } finally {
      setSaving(false)
    }
  }

  const handleSetMode = (mode: AiReplyMode) => {
    if (!record || mode === record.replyMode) return
    if (mode === 'AUTOMATIC') {
      setAck(false)
      setConfirmAuto('automatic')
    } else {
      void patchChannel(
        { replyMode: 'MANUAL' },
        'Manual approval mode on. AI drafts wait for your approval.',
      )
    }
  }

  const handleToggleEnabled = (enabled: boolean) => {
    if (!record) return
    if (enabled && record.replyMode === 'AUTOMATIC') {
      setAck(false)
      setConfirmAuto('enable')
    } else {
      void patchChannel(
        { isAutomationEnabled: enabled },
        enabled
          ? 'AI automation enabled.'
          : 'AI automation disabled. Incoming messages wait in your inbox.',
      )
    }
  }

  const handleSaveSettings = () => {
    if (!record || !draft) return
    const keywords = draft.handoverKeywords
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const tz = draft.businessHoursTimezone.trim() || 'Asia/Dhaka'
    const start = draft.businessHoursEnabled
      ? draft.businessHoursStart || '09:00'
      : null
    const end = draft.businessHoursEnabled
      ? draft.businessHoursEnd || '18:00'
      : null

    void patchChannel(
      {
        welcomeMessage: draft.welcomeMessage.trim() || null,
        fallbackMessage: draft.fallbackMessage.trim() || null,
        handoverEnabled: draft.handoverEnabled,
        handoverKeywords: keywords,
        confidenceThreshold: Number((draft.thresholdPct / 100).toFixed(2)),
        businessHoursEnabled: draft.businessHoursEnabled,
        businessHoursTimezone: tz,
        businessHoursStart: start,
        businessHoursEnd: end,
        outOfHoursMessage: draft.outOfHoursMessage.trim() || null,
        outOfScopePolicy: draft.outOfScopePolicy,
      },
      'Automation settings saved.',
    )
  }

  const handleDisconnect = async () => {
    if (!record) return
    try {
      const updated = await messagingService.disconnectChannel(record.id)
      setRecord(updated)
      setDraft(dtoToDraft(updated))
      setDisc(false)
      notifyAutomationUpdated()
      toast(`${meta.label} disconnected.`, 'info')
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to disconnect channel.',
        'error',
      )
    }
  }

  const handleDelete = async () => {
    if (!record) return
    try {
      await messagingService.deleteChannel(record.id)
      setRecord(null)
      setDraft(null)
      setDelConfirm(false)
      notifyAutomationUpdated()
      toast(`${meta.label} channel removed.`, 'info')
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to delete channel.',
        'error',
      )
    }
  }

  const tzOptions =
    draft && !TIMEZONES.includes(draft.businessHoursTimezone)
      ? [draft.businessHoursTimezone, ...TIMEZONES]
      : TIMEZONES

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted">
        <Loader2 className="h-5 w-5 animate-spin text-brand" />
        Loading {meta.label} automation…
      </div>
    )
  }

  const controlsDisabledClass = !connected ? 'pointer-events-none opacity-55' : ''

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${meta.label} Automation`}
        text={`Connect ${isWA ? 'WhatsApp Business' : 'a Facebook Page'} and automate customer replies using your Knowledge Base.`}
        actions={
          <div className="flex items-center gap-2">
            <Button icon={RefreshCw} onClick={() => void load()}>
              Refresh
            </Button>
            <Link to="/inbox">
              <Button icon={Inbox}>
                Open inbox
                {pendingCount > 0 && (
                  <span className="rounded-full bg-danger px-1.5 text-[10px] font-bold text-white">
                    {pendingCount}
                  </span>
                )}
              </Button>
            </Link>
          </div>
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

      {pendingWebhook && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/35 bg-accent/15 p-4 text-sm"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
            <div>
              <p className="font-semibold text-ink">
                Pending Meta Webhook Handshake
              </p>
              <p className="mt-0.5 text-xs text-muted">
                Your Meta access token and ID are verified, but this channel will{' '}
                <strong className="text-ink">not</strong> show Connected until
                Meta completes the webhook verification handshake.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="primary"
            onClick={() => setConnectModal('webhook')}
          >
            Complete Webhook Setup
          </Button>
        </div>
      )}

      {record?.status === 'EXPIRED' && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
          <p>
            <strong className="text-danger">Authorization expired.</strong>{' '}
            Reconnect to resume receiving and answering messages.
          </p>
        </div>
      )}

      {/* Connection card */}
      <Card>
        <CardHeader
          title="Connection"
          subtitle={
            isWA ? 'Meta WhatsApp Business Platform' : 'Facebook Page messaging'
          }
        />
        <div className="grid gap-5 p-5 lg:grid-cols-[1fr_auto]">
          <div className="flex items-start gap-4">
            <ChannelIcon channel={channel} size={52} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-lg font-bold">
                  {record
                    ? record.displayName
                    : isWA
                      ? 'WhatsApp Business not connected'
                      : 'Facebook Page not connected'}
                </h3>
                {record?.status === 'CONNECTED' ? (
                  <Badge className="bg-success/10 text-success">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Connected
                  </Badge>
                ) : pendingWebhook ? (
                  <Badge className="bg-accent/15 text-warning">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Pending Webhook Verification
                  </Badge>
                ) : record?.status === 'EXPIRED' ? (
                  <Badge className="bg-danger/10 text-danger">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Reconnect needed
                  </Badge>
                ) : record?.status === 'DISCONNECTED' ? (
                  <Badge className="bg-subtle text-muted">Disconnected</Badge>
                ) : (
                  <Badge className="bg-subtle text-muted">Not connected</Badge>
                )}
              </div>
              {!record ? (
                <p className="mt-1 max-w-lg text-sm text-muted">
                  {isWA
                    ? 'Register your WhatsApp Business Account to configure reply rules and simulate or receive incoming messages.'
                    : 'Register your Facebook Page to automate Messenger conversations using your Knowledge Base.'}
                </p>
              ) : (
                <dl className="mt-3 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-muted">
                      {isWA ? 'Business name' : 'Facebook Page'}
                    </dt>
                    <dd className="font-medium">{record.displayName}</dd>
                  </div>
                  {isWA && record.phoneNumber && (
                    <div>
                      <dt className="text-xs text-muted">Phone number</dt>
                      <dd className="font-medium">{record.phoneNumber}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-xs text-muted">
                      {isWA ? 'External Account / Phone ID' : 'Page ID'}
                    </dt>
                    <dd className="font-mono text-xs font-medium">
                      {record.externalAccountId}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Credentials</dt>
                    <dd className="font-medium">
                      {record.hasAccessToken ? 'Access token stored' : 'No token (simulation ready)'}
                    </dd>
                  </div>
                  {record.connectedAt && (
                    <div>
                      <dt className="text-xs text-muted">Connected on</dt>
                      <dd className="font-medium">
                        {fmtDate(record.connectedAt, {
                          month: 'long',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </dd>
                    </div>
                  )}
                </dl>
              )}
            </div>
          </div>
          <div className="flex flex-wrap content-start gap-2 lg:w-52 lg:flex-col">
            {!record && (
              <Button
                variant="primary"
                icon={Link2}
                onClick={() => setConnectModal('connect')}
              >
                {isWA ? 'Connect WhatsApp Business' : 'Connect Facebook Page'}
              </Button>
            )}
            {record && (
              <>
                {pendingWebhook && (
                  <Button
                    variant="primary"
                    icon={ShieldCheck}
                    onClick={() => setConnectModal('webhook')}
                  >
                    Complete Webhook
                  </Button>
                )}
                <Button
                  variant={
                    !pendingWebhook && record.status !== 'CONNECTED'
                      ? 'primary'
                      : 'secondary'
                  }
                  icon={RefreshCw}
                  onClick={() => setConnectModal('reconnect')}
                >
                  Reconnect
                </Button>
                {record.status === 'CONNECTED' && (
                  <>
                    <Button icon={Settings2} onClick={() => setManage(true)}>
                      Manage connection
                    </Button>
                    <Button icon={Unlink} onClick={() => setDisc(true)}>
                      Disconnect
                    </Button>
                  </>
                )}
                {record.status === 'DISCONNECTED' && (
                  <Button
                    icon={Trash2}
                    className="text-danger hover:bg-danger/10"
                    onClick={() => setDelConfirm(true)}
                  >
                    Remove channel
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
        {record && (
          <div className="grid grid-cols-3 divide-x divide-line border-t border-line text-center">
            {[
              ['Received', record.receivedCount],
              ['AI replies', record.aiRepliesCount],
              ['Human replies', record.humanRepliesCount],
            ].map(([l, v]) => (
              <div key={l as string} className="py-3">
                <p className="font-display text-xl font-bold">
                  {compact(v as number)}
                </p>
                <p className="text-xs text-muted">{l}</p>
              </div>
            ))}
          </div>
        )}
      </Card>

      {!connected && (
        <p className="-mt-2 flex items-center gap-2 text-sm text-muted">
          <Info className="h-4 w-4" />
          Automation settings below unlock once a{' '}
          {isWA ? 'WhatsApp Business channel' : 'Facebook Page'} is connected.
        </p>
      )}

      {record && draft && (
        <div
          className={cn('space-y-6 transition-opacity', controlsDisabledClass)}
          aria-disabled={!connected}
        >
          {/* Mode */}
          <Card>
            <CardHeader
              title="Automation mode"
              subtitle="Decide how much control you keep over AI replies."
              action={
                <div className="flex items-center gap-2 text-sm">
                  <span
                    className={cn(
                      'font-medium',
                      record.isAutomationEnabled ? 'text-success' : 'text-muted',
                    )}
                  >
                    {record.isAutomationEnabled
                      ? 'AI automation on'
                      : 'AI automation off'}
                  </span>
                  <Toggle
                    label="Enable AI automation"
                    checked={record.isAutomationEnabled}
                    onChange={handleToggleEnabled}
                  />
                </div>
              }
            />
            <div
              role="radiogroup"
              aria-label="Automation mode"
              className="grid gap-3 p-5 md:grid-cols-2"
            >
              {(
                [
                  [
                    'AUTOMATIC',
                    Bot,
                    'Automatic reply mode',
                    'Generates a KB-grounded reply and sends it immediately. Best for FAQs with high confidence.',
                    'AI sends automatically',
                  ],
                  [
                    'MANUAL',
                    UserCheck,
                    'Manual approval mode',
                    'Drafts a suggested reply in your inbox. A human reviews, edits and approves before sending.',
                    'Human approves each reply',
                  ],
                ] as const
              ).map(([id, I, t, desc, tag]) => (
                <button
                  key={id}
                  role="radio"
                  aria-checked={record.replyMode === id}
                  disabled={saving}
                  onClick={() => handleSetMode(id)}
                  className={cn(
                    'relative rounded-xl border p-4 text-left transition-all',
                    record.replyMode === id
                      ? 'border-brand bg-brand-soft ring-1 ring-brand'
                      : 'border-line hover:bg-subtle',
                  )}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        'flex h-9 w-9 items-center justify-center rounded-lg',
                        record.replyMode === id
                          ? 'bg-brand text-[rgb(var(--on-brand))]'
                          : 'bg-subtle text-muted',
                      )}
                    >
                      <I className="h-[18px] w-[18px]" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold">{t}</p>
                      <p className="text-xs font-medium text-brand-strong">
                        {tag}
                      </p>
                    </div>
                    {record.replyMode === id && (
                      <CheckCircle2 className="ml-auto h-5 w-5 text-brand" />
                    )}
                  </div>
                  <p className="mt-2 text-xs text-muted">{desc}</p>
                </button>
              ))}
            </div>
            {record.replyMode === 'AUTOMATIC' && record.isAutomationEnabled && (
              <p className="mx-5 mb-5 flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-sm text-success">
                <Bot className="h-4 w-4" />
                Replies are being sent automatically to customers above{' '}
                {Math.round(record.confidenceThreshold * 100)}% confidence.
              </p>
            )}
          </Card>

          {/* Settings */}
          <Card>
            <CardHeader
              title="Reply behaviour"
              subtitle="Messages, handover rules and business hours."
              action={
                <Button
                  variant="primary"
                  size="sm"
                  icon={Save}
                  loading={saving}
                  disabled={!dirty}
                  onClick={handleSaveSettings}
                >
                  {dirty ? 'Save changes' : 'Saved'}
                </Button>
              }
            />
            <div className="grid gap-5 p-5 lg:grid-cols-2">
              <Field
                label="Welcome message"
                hint="Prepended when a customer starts a new conversation."
              >
                <Textarea
                  rows={3}
                  value={draft.welcomeMessage}
                  onChange={(e) => set('welcomeMessage', e.target.value)}
                  placeholder="Hi! Thanks for contacting us."
                />
              </Field>
              <Field
                label="Fallback response"
                hint="Used when the AI can’t answer confidently from your Knowledge Base."
              >
                <Textarea
                  rows={3}
                  value={draft.fallbackMessage}
                  onChange={(e) => set('fallbackMessage', e.target.value)}
                  placeholder="Thanks for reaching out. An editor will reply shortly."
                />
              </Field>

              <div className="rounded-xl border border-line p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">
                      Human handover
                      <InfoTip text="Transfers the conversation to your team and pauses AI replies for that customer." />
                    </p>
                    <p className="text-xs text-muted">
                      Escalate to a person when needed.
                    </p>
                  </div>
                  <Toggle
                    label="Human handover"
                    checked={draft.handoverEnabled}
                    onChange={(v) => set('handoverEnabled', v)}
                  />
                </div>
                {draft.handoverEnabled && (
                  <Field
                    className="mt-3"
                    label="Handover keywords"
                    hint="Comma-separated (e.g. complaint, refund, urgent)."
                  >
                    <Input
                      value={draft.handoverKeywords}
                      onChange={(e) => set('handoverKeywords', e.target.value)}
                      placeholder="complaint, refund, urgent"
                    />
                  </Field>
                )}
              </div>

              <div className="rounded-xl border border-line p-4">
                <p className="text-sm font-semibold">
                  Confidence threshold
                  <InfoTip text="Minimum RAG match score required before sending an automatic reply. Higher = safer, more handovers." />
                </p>
                <div className="mt-3 flex items-center gap-3">
                  <input
                    aria-label="Confidence threshold"
                    type="range"
                    min={30}
                    max={95}
                    step={5}
                    value={draft.thresholdPct}
                    onChange={(e) => set('thresholdPct', +e.target.value)}
                    className="flex-1 accent-[rgb(var(--brand))]"
                  />
                  <span className="w-12 text-right font-display text-lg font-bold">
                    {draft.thresholdPct}%
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  {draft.thresholdPct < 55
                    ? 'Lenient: answers most questions, higher mistake risk.'
                    : draft.thresholdPct < 80
                      ? 'Balanced: good mix of automation and safety.'
                      : 'Strict: only answers when KB match is very strong.'}
                </p>
              </div>

              <div className="rounded-xl border border-line p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">
                      Business operating hours
                    </p>
                    <p className="text-xs text-muted">
                      Send an away message outside these hours.
                    </p>
                  </div>
                  <Toggle
                    label="Operating hours"
                    checked={draft.businessHoursEnabled}
                    onChange={(v) => set('businessHoursEnabled', v)}
                  />
                </div>
                {draft.businessHoursEnabled && (
                  <div className="mt-3 space-y-3">
                    <Field label="Timezone (IANA)">
                      <Select
                        value={draft.businessHoursTimezone}
                        onChange={(e) =>
                          set('businessHoursTimezone', e.target.value)
                        }
                      >
                        {tzOptions.map((tz) => (
                          <option key={tz} value={tz}>
                            {tz}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Opens">
                        <Input
                          type="time"
                          value={draft.businessHoursStart}
                          onChange={(e) =>
                            set('businessHoursStart', e.target.value)
                          }
                        />
                      </Field>
                      <Field label="Closes">
                        <Input
                          type="time"
                          value={draft.businessHoursEnd}
                          onChange={(e) =>
                            set('businessHoursEnd', e.target.value)
                          }
                        />
                      </Field>
                    </div>
                    <Field label="Outside-hours message">
                      <Textarea
                        rows={2}
                        value={draft.outOfHoursMessage}
                        onChange={(e) =>
                          set('outOfHoursMessage', e.target.value)
                        }
                        placeholder="Our newsroom is currently closed. We’ll respond during business hours."
                      />
                    </Field>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-line p-4">
                <Field
                  label="Out-of-scope questions"
                  hint="What to do when a question isn’t covered by your Knowledge Base."
                >
                  <Select
                    value={draft.outOfScopePolicy}
                    onChange={(e) =>
                      set(
                        'outOfScopePolicy',
                        e.target.value as OutOfScopePolicy,
                      )
                    }
                  >
                    <option value="FALLBACK">Send the fallback response</option>
                    <option value="HANDOVER">Hand over to a human</option>
                    <option value="IGNORE">
                      Don’t reply (leave in inbox)
                    </option>
                  </Select>
                </Field>
              </div>
            </div>
          </Card>
        </div>
      )}

      <Card className="flex items-start gap-3 p-5">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
        <div className="text-sm">
          <p className="font-semibold">
            {isWA ? 'WhatsApp messaging windows' : 'Messenger messaging window'}
          </p>
          <p className="mt-0.5 text-muted">
            {isWA
              ? 'You can reply freely within 24 hours of a customer’s last message. After that window, WhatsApp requires an approved message template.'
              : 'Messenger allows standard replies within 24 hours of the customer’s last message. Replies after that require an approved message tag or human-agent flow.'}
          </p>
        </div>
      </Card>

      <ConnectChannelModal
        channel={channel}
        open={!!connectModal}
        reconnect={connectModal === 'reconnect'}
        initialStep={connectModal === 'webhook' ? 'webhook' : 'credentials'}
        existingChannel={record}
        onClose={() => setConnectModal(null)}
        onConnected={(saved) => {
          setRecord(saved)
          setDraft(dtoToDraft(saved))
          setConnectModal(null)
          notifyAutomationUpdated()
          if (saved.status === 'CONNECTED') {
            toast(`${meta.label} webhook verified & connected.`)
          } else {
            toast(
              `${meta.label} credentials verified — complete the Meta webhook handshake to activate.`,
              'info',
            )
          }
        }}
      />

      <ConfirmDialog
        open={disc}
        onClose={() => setDisc(false)}
        danger
        title={`Disconnect ${meta.label}?`}
        confirmLabel="Disconnect"
        text="AI replies stop immediately and automation pauses. Existing conversation history is preserved."
        onConfirm={() => void handleDisconnect()}
      />

      <ConfirmDialog
        open={delConfirm}
        onClose={() => setDelConfirm(false)}
        danger
        title={`Remove ${meta.label} channel?`}
        confirmLabel="Remove"
        text="Removes this disconnected channel configuration. Only allowed when no active conversations prevent removal."
        onConfirm={() => void handleDelete()}
      />

      {record && draft && (
        <Modal
          open={!!confirmAuto}
          onClose={() => setConfirmAuto(null)}
          title="Turn on automatic replies?"
          description={`${meta.label} · Replies above ${draft.thresholdPct}% confidence will send without human review.`}
          footer={
            <>
              <Button onClick={() => setConfirmAuto(null)}>Cancel</Button>
              <Button
                variant="primary"
                icon={Bot}
                disabled={!ack}
                loading={saving}
                onClick={() => {
                  const payload =
                    confirmAuto === 'enable'
                      ? { isAutomationEnabled: true }
                      : {
                          replyMode: 'AUTOMATIC' as AiReplyMode,
                          isAutomationEnabled: true,
                        }
                  setConfirmAuto(null)
                  void patchChannel(
                    payload,
                    'Automatic replies are now active.',
                  )
                }}
              >
                Activate
              </Button>
            </>
          }
        >
          <ul className="mb-4 list-disc space-y-1.5 pl-5 text-sm text-muted">
            <li>
              Customers will receive KB-grounded replies immediately in the
              inbox pipeline.
            </li>
            <li>
              Replies below the {draft.thresholdPct}% confidence threshold{' '}
              {draft.handoverEnabled
                ? 'are escalated to a human'
                : 'use your fallback response'}
              .
            </li>
            <li>
              You can pause automation per conversation, or switch back any
              time.
            </li>
          </ul>
          <label className="flex items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={ack}
              onChange={(e) => setAck(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[rgb(var(--brand))]"
            />
            I understand that AI replies will be sent automatically.
          </label>
        </Modal>
      )}

      {record && (
        <Drawer
          open={manage}
          onClose={() => setManage(false)}
          title="Manage connection"
          description={record.displayName}
          footer={
            <Button
              icon={RefreshCw}
              onClick={() => {
                setManage(false)
                setConnectModal('reconnect')
              }}
            >
              Rotate tokens
            </Button>
          }
        >
          <dl className="divide-y divide-line rounded-xl border border-line text-sm">
            {[
              ['External Account ID', record.externalAccountId],
              ['Status', record.status],
              [
                'Access Token',
                record.hasAccessToken ? 'Encrypted (stored)' : 'Not configured',
              ],
              [
                'Verify Token',
                record.hasVerifyToken ? 'Encrypted (stored)' : 'Not configured',
              ],
              ['Timezone', record.businessHoursTimezone],
              [
                'Last Updated',
                fmtDate(record.updatedAt, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                }),
              ],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 p-3">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 flex items-start gap-2 rounded-lg bg-subtle p-3 text-xs text-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
            Tokens are sealed using AES-256-GCM in PostgreSQL and never exposed
            in plain text. Live Meta Graph webhooks arrive in Step 3.
          </p>
        </Drawer>
      )}
    </div>
  )
}

/* ========================================================================== */
/*                              MOCK DEMO MODE                                */
/* ========================================================================== */

const pick = (c: ChannelConfig) => ({
  welcome: c.welcome,
  fallback: c.fallback,
  handover: c.handover,
  handoverKeywords: c.handoverKeywords,
  threshold: c.threshold,
  hoursEnabled: c.hoursEnabled,
  hoursFrom: c.hoursFrom,
  hoursTo: c.hoursTo,
  outOfHours: c.outOfHours,
  outOfScope: c.outOfScope,
})

function MockInner({ channel }: { channel: Channel }) {
  const { channels, setChannels, conversations, toast } = useApp()
  const cfg = channels.find((c) => c.channel === channel)!
  const meta = channelMeta[channel]
  const isWA = channel === 'whatsapp'
  const [d, setD] = useState(pick(cfg))
  const [connect, setConnect] = useState<null | 'connect' | 'reconnect'>(null)
  const [disc, setDisc] = useState(false)
  const [manage, setManage] = useState(false)
  const [confirm, setConfirm] = useState<null | 'automatic' | 'enable'>(null)
  const [ack, setAck] = useState(false)
  const [saving, setSaving] = useState(false)

  const update = (p: Partial<ChannelConfig>) =>
    setChannels((s) =>
      s.map((c) => (c.channel === channel ? { ...c, ...p } : c)),
    )
  const connected = cfg.status === 'connected'
  const dirty = JSON.stringify(pick(cfg)) !== JSON.stringify(d)
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) =>
    setD((s) => ({ ...s, [k]: v }))
  const pending = conversations.filter(
    (c) => c.channel === channel && c.status === 'pending_approval',
  ).length

  const setMode = (m: AutoMode) => {
    if (m === cfg.mode) return
    if (m === 'automatic') {
      setAck(false)
      setConfirm('automatic')
    } else {
      update({ mode: 'manual' })
      toast('Manual approval mode on. Replies wait for your approval.', 'info')
    }
  }
  const toggleEnabled = (v: boolean) => {
    if (v && cfg.mode === 'automatic') {
      setAck(false)
      setConfirm('enable')
    } else {
      update({ enabled: v })
      toast(
        v
          ? 'AI automation enabled.'
          : 'AI automation disabled. Incoming messages go to your inbox.',
        'info',
      )
    }
  }
  const save = () => {
    if (!d.fallback.trim())
      return toast('Fallback response can’t be empty.', 'error')
    setSaving(true)
    setTimeout(() => {
      update(d)
      setSaving(false)
      toast('Automation settings saved.')
    }, 700)
  }
  const field = !connected ? 'pointer-events-none opacity-55' : ''

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${meta.label} Automation`}
        text={`Connect ${isWA ? 'WhatsApp Business' : 'a Facebook Page'} and let Gemini AI answer customers using your knowledge base.`}
        actions={
          <Link to="/inbox">
            <Button icon={Inbox}>
              Open inbox
              {pending > 0 && (
                <span className="rounded-full bg-danger px-1.5 text-[10px] font-bold text-white">
                  {pending}
                </span>
              )}
            </Button>
          </Link>
        }
      />

      {cfg.status === 'expired' && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
          <p>
            <strong className="text-danger">Authorization expired.</strong>{' '}
            Reconnect to resume receiving and answering messages.
          </p>
        </div>
      )}

      <Card>
        <CardHeader
          title="Connection"
          subtitle={
            isWA ? 'Meta WhatsApp Business Platform' : 'Facebook Page messaging'
          }
        />
        <div className="grid gap-5 p-5 lg:grid-cols-[1fr_auto]">
          <div className="flex items-start gap-4">
            <ChannelIcon channel={channel} size={52} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-lg font-bold">
                  {connected || cfg.status === 'expired'
                    ? cfg.displayName
                    : isWA
                      ? 'WhatsApp Business not connected'
                      : 'Facebook Page not connected'}
                </h3>
                {connected ? (
                  <Badge className="bg-success/10 text-success">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Connected
                  </Badge>
                ) : cfg.status === 'expired' ? (
                  <Badge className="bg-danger/10 text-danger">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Reconnect needed
                  </Badge>
                ) : (
                  <Badge className="bg-subtle text-muted">Not connected</Badge>
                )}
              </div>
              {cfg.status === 'disconnected' ? (
                <p className="mt-1 max-w-lg text-sm text-muted">
                  {isWA
                    ? 'Link your WhatsApp Business Account through Meta’s Embedded Signup to start automating customer chats.'
                    : 'Link a Facebook Page to answer Messenger conversations automatically.'}
                </p>
              ) : (
                <dl className="mt-3 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-muted">
                      {isWA ? 'Business name' : 'Facebook Page'}
                    </dt>
                    <dd className="font-medium">{cfg.displayName}</dd>
                  </div>
                  {isWA && (
                    <div>
                      <dt className="text-xs text-muted">Phone number</dt>
                      <dd className="font-medium">{cfg.phone}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-xs text-muted">
                      {isWA ? 'WhatsApp Business Account' : 'Page ID'}
                    </dt>
                    <dd className="font-mono text-xs font-medium">
                      {cfg.accountId}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">
                      {isWA ? 'Business portfolio' : 'Page URL'}
                    </dt>
                    <dd className="font-medium">{cfg.accountRef}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Connected on</dt>
                    <dd className="font-medium">
                      {fmtDate(cfg.connectedAt, {
                        month: 'long',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          </div>
          <div className="flex flex-wrap content-start gap-2 lg:w-52 lg:flex-col">
            {cfg.status === 'disconnected' && (
              <Button
                variant="primary"
                icon={Link2}
                onClick={() => setConnect('connect')}
              >
                {isWA ? 'Connect WhatsApp Business' : 'Connect Facebook Page'}
              </Button>
            )}
            {cfg.status !== 'disconnected' && (
              <>
                <Button
                  variant={cfg.status === 'expired' ? 'primary' : 'secondary'}
                  icon={RefreshCw}
                  onClick={() => setConnect('reconnect')}
                >
                  Reconnect
                </Button>
                {connected && (
                  <Button icon={Settings2} onClick={() => setManage(true)}>
                    Manage connection
                  </Button>
                )}
                <Button icon={Unlink} onClick={() => setDisc(true)}>
                  Disconnect
                </Button>
              </>
            )}
          </div>
        </div>
        {cfg.status !== 'disconnected' && (
          <div className="grid grid-cols-3 divide-x divide-line border-t border-line text-center">
            {[
              ['Received', cfg.received],
              ['AI replies', cfg.aiReplies],
              ['Human replies', cfg.humanReplies],
            ].map(([l, v]) => (
              <div key={l as string} className="py-3">
                <p className="font-display text-xl font-bold">
                  {compact(v as number)}
                </p>
                <p className="text-xs text-muted">{l}</p>
              </div>
            ))}
          </div>
        )}
      </Card>

      {!connected && cfg.status === 'disconnected' && (
        <p className="-mt-2 flex items-center gap-2 text-sm text-muted">
          <Info className="h-4 w-4" />
          Automation settings below unlock once a{' '}
          {isWA ? 'WhatsApp number' : 'Page'} is connected.
        </p>
      )}

      <div
        className={cn('space-y-6 transition-opacity', field)}
        aria-disabled={!connected}
      >
        <Card>
          <CardHeader
            title="Automation mode"
            subtitle="Decide how much control you keep over AI replies."
            action={
              <div className="flex items-center gap-2 text-sm">
                <span
                  className={cn(
                    'font-medium',
                    cfg.enabled ? 'text-success' : 'text-muted',
                  )}
                >
                  {cfg.enabled ? 'AI automation on' : 'AI automation off'}
                </span>
                <Toggle
                  label="Enable AI automation"
                  checked={cfg.enabled}
                  onChange={toggleEnabled}
                />
              </div>
            }
          />
          <div
            role="radiogroup"
            aria-label="Automation mode"
            className="grid gap-3 p-5 md:grid-cols-2"
          >
            {(
              [
                [
                  'automatic',
                  Bot,
                  'Automatic reply mode',
                  'Gemini AI writes a reply and sends it instantly. Best for common questions with clear answers.',
                  'AI sends automatically',
                ],
                [
                  'manual',
                  UserCheck,
                  'Manual approval mode',
                  'Gemini drafts a suggested reply. A teammate reviews, edits and approves it before it’s sent.',
                  'Human approves each reply',
                ],
              ] as const
            ).map(([id, I, t, desc, tag]) => (
              <button
                key={id}
                role="radio"
                aria-checked={cfg.mode === id}
                onClick={() => setMode(id)}
                className={cn(
                  'relative rounded-xl border p-4 text-left transition-all',
                  cfg.mode === id
                    ? 'border-brand bg-brand-soft ring-1 ring-brand'
                    : 'border-line hover:bg-subtle',
                )}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      'flex h-9 w-9 items-center justify-center rounded-lg',
                      cfg.mode === id
                        ? 'bg-brand text-[rgb(var(--on-brand))]'
                        : 'bg-subtle text-muted',
                    )}
                  >
                    <I className="h-[18px] w-[18px]" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{t}</p>
                    <p className="text-xs font-medium text-brand-strong">
                      {tag}
                    </p>
                  </div>
                  {cfg.mode === id && (
                    <CheckCircle2 className="ml-auto h-5 w-5 text-brand" />
                  )}
                </div>
                <p className="mt-2 text-xs text-muted">{desc}</p>
              </button>
            ))}
          </div>
          {cfg.mode === 'automatic' && cfg.enabled && (
            <p className="mx-5 mb-5 flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-sm text-success">
              <Bot className="h-4 w-4" />
              Replies are being sent automatically to customers.
            </p>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Reply behaviour"
            subtitle="Messages, handover rules and business hours."
            action={
              <Button
                variant="primary"
                size="sm"
                icon={Save}
                loading={saving}
                disabled={!dirty}
                onClick={save}
              >
                {dirty ? 'Save changes' : 'Saved'}
              </Button>
            }
          />
          <div className="grid gap-5 p-5 lg:grid-cols-2">
            <Field
              label="Welcome message"
              hint="Sent when a customer starts a new conversation."
            >
              <Textarea
                rows={3}
                value={d.welcome}
                onChange={(e) => set('welcome', e.target.value)}
              />
            </Field>
            <Field
              label="Fallback response"
              hint="Used when the AI can’t answer confidently."
            >
              <Textarea
                rows={3}
                value={d.fallback}
                onChange={(e) => set('fallback', e.target.value)}
              />
            </Field>

            <div className="rounded-xl border border-line p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">
                    Human handover
                    <InfoTip text="Transfers the conversation to your team and pauses AI replies for that customer." />
                  </p>
                  <p className="text-xs text-muted">
                    Escalate to a person when needed.
                  </p>
                </div>
                <Toggle
                  label="Human handover"
                  checked={d.handover}
                  onChange={(v) => set('handover', v)}
                />
              </div>
              {d.handover && (
                <Field
                  className="mt-3"
                  label="Handover keywords"
                  hint="Comma-separated. Customers using these words are escalated."
                >
                  <Input
                    value={d.handoverKeywords}
                    onChange={(e) => set('handoverKeywords', e.target.value)}
                  />
                </Field>
              )}
            </div>

            <div className="rounded-xl border border-line p-4">
              <p className="text-sm font-semibold">
                Confidence threshold
                <InfoTip text="How sure Gemini must be, based on your knowledge base, before a reply is used. Higher = safer, but more handovers." />
              </p>
              <div className="mt-3 flex items-center gap-3">
                <input
                  aria-label="Confidence threshold"
                  type="range"
                  min={30}
                  max={95}
                  step={5}
                  value={d.threshold}
                  onChange={(e) => set('threshold', +e.target.value)}
                  className="flex-1 accent-[rgb(var(--brand))]"
                />
                <span className="w-12 text-right font-display text-lg font-bold">
                  {d.threshold}%
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">
                {d.threshold < 55
                  ? 'Lenient: AI answers most questions, with a higher risk of mistakes.'
                  : d.threshold < 80
                    ? 'Balanced: good mix of automation and safety.'
                    : 'Strict: AI only answers when it’s very sure.'}
              </p>
            </div>

            <div className="rounded-xl border border-line p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">
                    Business operating hours
                  </p>
                  <p className="text-xs text-muted">
                    Send an away message outside these hours.
                  </p>
                </div>
                <Toggle
                  label="Operating hours"
                  checked={d.hoursEnabled}
                  onChange={(v) => set('hoursEnabled', v)}
                />
              </div>
              {d.hoursEnabled && (
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Opens">
                      <Input
                        type="time"
                        value={d.hoursFrom}
                        onChange={(e) => set('hoursFrom', e.target.value)}
                      />
                    </Field>
                    <Field label="Closes">
                      <Input
                        type="time"
                        value={d.hoursTo}
                        onChange={(e) => set('hoursTo', e.target.value)}
                      />
                    </Field>
                  </div>
                  <Field label="Outside-hours message">
                    <Textarea
                      rows={2}
                      value={d.outOfHours}
                      onChange={(e) => set('outOfHours', e.target.value)}
                    />
                  </Field>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-line p-4">
              <Field
                label="Out-of-scope questions"
                hint="What to do when a question isn’t covered by your knowledge base."
              >
                <Select
                  value={d.outOfScope}
                  onChange={(e) =>
                    set('outOfScope', e.target.value as typeof d.outOfScope)
                  }
                >
                  <option value="fallback">Send the fallback response</option>
                  <option value="handover">Hand over to a human</option>
                  <option value="ignore">Don’t reply (leave in inbox)</option>
                </Select>
              </Field>
            </div>
          </div>
        </Card>
      </div>

      <Card className="flex items-start gap-3 p-5">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
        <div className="text-sm">
          <p className="font-semibold">
            {isWA ? 'WhatsApp messaging windows' : 'Messenger messaging window'}
          </p>
          <p className="mt-0.5 text-muted">
            {isWA
              ? 'You can reply freely within 24 hours of a customer’s last message. After that window, WhatsApp requires an approved message template. ContentFlow will block free-form AI replies outside the window and hold them for template handling.'
              : 'Messenger allows standard replies within 24 hours of the customer’s last message. Replies after that need an approved message tag or a human-agent flow. ContentFlow will hold out-of-window replies for review.'}
          </p>
        </div>
      </Card>

      <ConnectChannelModal
        channel={channel}
        open={!!connect}
        reconnect={connect === 'reconnect'}
        onClose={() => setConnect(null)}
        onDone={(r) => {
          update({
            status: 'connected',
            ...r,
            connectedAt: new Date().toISOString(),
          })
          setConnect(null)
          toast(
            `${meta.label} ${connect === 'reconnect' ? 'reconnected' : 'connected'}.`,
          )
        }}
      />
      <ConfirmDialog
        open={disc}
        onClose={() => setDisc(false)}
        danger
        title={`Disconnect ${meta.label}?`}
        confirmLabel="Disconnect"
        text="AI replies stop immediately and new messages will no longer arrive in your inbox. Conversation history is kept."
        onConfirm={() => {
          update({
            status: 'disconnected',
            enabled: false,
            displayName: undefined,
            phone: undefined,
            accountId: undefined,
            accountRef: undefined,
            connectedAt: undefined,
          })
          toast(`${meta.label} disconnected.`, 'info')
        }}
      />

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title="Turn on automatic replies?"
        description={`${meta.label} · Gemini will respond without human review.`}
        footer={
          <>
            <Button onClick={() => setConfirm(null)}>Cancel</Button>
            <Button
              variant="primary"
              icon={Bot}
              disabled={!ack}
              onClick={() => {
                update(
                  confirm === 'enable'
                    ? { enabled: true }
                    : { mode: 'automatic', enabled: true },
                )
                setConfirm(null)
                toast('Automatic replies are now active.')
              }}
            >
              Activate
            </Button>
          </>
        }
      >
        <ul className="mb-4 list-disc space-y-1.5 pl-5 text-sm text-muted">
          <li>Customers will receive AI-written replies immediately.</li>
          <li>
            Replies below the {d.threshold}% confidence threshold{' '}
            {d.handover ? 'are handed to a human' : 'use your fallback response'}
            .
          </li>
          <li>
            You can pause automation per conversation, or switch back any time.
          </li>
        </ul>
        <label className="flex items-start gap-2.5 text-sm">
          <input
            type="checkbox"
            checked={ack}
            onChange={(e) => setAck(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[rgb(var(--brand))]"
          />
          I understand that AI replies will be sent automatically.
        </label>
      </Modal>

      <Drawer
        open={manage}
        onClose={() => setManage(false)}
        title="Manage connection"
        description={cfg.displayName}
        footer={
          <Button
            icon={RefreshCw}
            onClick={() => {
              toast('Access token refreshed (demo).')
              setManage(false)
            }}
          >
            Refresh token
          </Button>
        }
      >
        <dl className="divide-y divide-line rounded-xl border border-line text-sm">
          {[
            ['Webhook', 'Active · last event 2 min ago'],
            ['Access token', 'Valid · expires in 58 days'],
            [
              'Subscribed events',
              isWA ? 'messages, message_status' : 'messages, messaging_postbacks',
            ],
            ['API version', 'v21.0 (demo)'],
            [isWA ? 'Display name status' : 'Page role', isWA ? 'Approved' : 'Admin'],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 p-3">
              <dt className="text-muted">{k}</dt>
              <dd className="text-right font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 flex items-start gap-2 rounded-lg bg-subtle p-3 text-xs text-muted">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
          These are sample values. Real status will come from the Meta API in
          the backend phase.
        </p>
      </Drawer>
    </div>
  )
}
