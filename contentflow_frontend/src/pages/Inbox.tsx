import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  CheckCheck,
  Hand,
  Inbox as InboxIcon,
  Info,
  Loader2,
  MessageSquarePlus,
  PanelRight,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Save,
  Search,
  Send,
  Sparkles,
  UserRound,
} from 'lucide-react'
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Select,
  Textarea,
  Tooltip,
} from '@/components/ui/primitives'
import { Drawer, Modal } from '@/components/ui/overlays'
import { ChannelBadge, ChannelIcon, channelMeta } from '@/components/shared/widgets'
import { useApp } from '@/store/AppContext'
import { suggestReply } from '@/lib/ai'
import { isMockMode } from '@/services/api-client'
import { messagingService } from '@/services/messaging.service'
import {
  AUTOMATION_LOG_STATUS_META,
  CONVERSATION_STATUS_META,
  notifyAutomationUpdated,
  parseRetrievedSources,
  type ConversationDetailDto,
  type ConversationSummaryDto,
  type MessageDto,
  type MessagingChannelDto,
  type MessagingPlatform,
} from '@/features/automation/types'
import type { ChatMessage, Channel, ConvStatus, Conversation } from '@/types'
import { cn, fmtDate, fmtTime, thumbGradient, timeAgo, uid } from '@/lib/utils'

export default function InboxPage() {
  return isMockMode ? <MockInboxPage /> : <LiveInboxPage />
}

/* ========================================================================== */
/*                              LIVE API MODE                                 */
/* ========================================================================== */

type LiveFilter = 'all' | 'unread' | 'ai' | 'human' | 'pending'
const liveFilters: { id: LiveFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'pending', label: 'Pending' },
  { id: 'ai', label: 'AI' },
  { id: 'human', label: 'Human' },
]

const simSamples = [
  {
    label: 'Pricing inquiry',
    name: 'Farhana Rahman',
    customerId: 'sim_farhana_01',
    location: 'Dhaka, BD',
    text: 'How much is the monthly digital subscription?',
  },
  {
    label: 'Handover trigger',
    name: 'Kamrul Hasan',
    customerId: 'sim_kamrul_02',
    location: 'Chattogram, BD',
    text: 'I want a refund for my last billing complaint.',
  },
  {
    label: 'Out-of-scope',
    name: 'Nadia Islam',
    customerId: 'sim_nadia_03',
    location: 'Sylhet, BD',
    text: 'Can you predict tomorrow’s lottery numbers?',
  },
]

function platformToUi(p: MessagingPlatform): Channel {
  return p === 'WHATSAPP' ? 'whatsapp' : 'messenger'
}

function LiveInboxPage() {
  const { toast } = useApp()
  const [params] = useSearchParams()

  const [channels, setChannels] = useState<MessagingChannelDto[]>([])
  const [conversations, setConversations] = useState<ConversationSummaryDto[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(params.get('c'))
  const [detail, setDetail] = useState<ConversationDetailDto | null>(null)
  const [loadingList, setLoadingList] = useState(true)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [q, setQ] = useState('')
  const [chan, setChan] = useState<'all' | MessagingPlatform>('all')
  const [filter, setFilter] = useState<LiveFilter>('all')
  const [mobile, setMobile] = useState<'list' | 'chat'>(
    params.get('c') ? 'chat' : 'list',
  )
  const [assist, setAssist] = useState(false)

  const [composerText, setComposerText] = useState('')
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null)
  const [editingDraftText, setEditingDraftText] = useState('')
  const [busyAction, setBusyAction] = useState<string | null>(null)

  // Customer context note & tags editor
  const [noteInput, setNoteInput] = useState('')
  const [tagsInput, setTagsInput] = useState('')
  const [savingMeta, setSavingMeta] = useState(false)

  // Simulate incoming message modal
  const [simOpen, setSimOpen] = useState(false)

  const endRef = useRef<HTMLDivElement>(null)
  const composerRef = useRef<HTMLTextAreaElement>(null)

  const loadList = useCallback(async () => {
    setError(null)
    try {
      const [chRows, convRes] = await Promise.all([
        messagingService.listChannels(),
        messagingService.listConversations({
          page: 1,
          limit: 50,
          channel: chan === 'all' ? undefined : chan,
          status:
            filter === 'ai'
              ? 'AI_HANDLED'
              : filter === 'human'
                ? 'HUMAN_HANDLED'
                : filter === 'pending'
                  ? 'PENDING_APPROVAL'
                  : undefined,
          unreadOnly: filter === 'unread' ? true : undefined,
          search: q.trim() || undefined,
        }),
      ])
      setChannels(chRows)
      setConversations(convRes.items)
      setSelectedId((prev) => {
        if (prev && convRes.items.some((c) => c.id === prev)) return prev
        const fromParam = params.get('c')
        if (fromParam && convRes.items.some((c) => c.id === fromParam))
          return fromParam
        return convRes.items[0]?.id ?? null
      })
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load conversations.',
      )
    } finally {
      setLoadingList(false)
    }
  }, [chan, filter, q, params])

  useEffect(() => {
    void loadList()
  }, [loadList])

  const loadDetail = useCallback(async (id: string) => {
    setLoadingDetail(true)
    try {
      const data = await messagingService.getConversation(id)
      setDetail(data)
      setNoteInput(data.internalNote ?? '')
      setTagsInput(data.tags.join(', '))
      if (data.unreadCount > 0) {
        const read = await messagingService.markRead(id)
        setDetail(read)
        setConversations((prev) =>
          prev.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)),
        )
        notifyAutomationUpdated()
      }
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to load conversation.',
        'error',
      )
    } finally {
      setLoadingDetail(false)
    }
  }, [toast])

  useEffect(() => {
    if (!selectedId) {
      setDetail(null)
      return
    }
    setEditingDraftId(null)
    setEditingDraftText('')
    void loadDetail(selectedId)
  }, [selectedId, loadDetail])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [detail?.id, detail?.messages.length])

  const openConv = (id: string) => {
    setSelectedId(id)
    setMobile('chat')
    setComposerText('')
  }

  const activeChannel = detail
    ? channels.find((c) => c.id === detail.channelId) ?? null
    : null
  const connectedChannels = channels.filter((c) => c.status === 'CONNECTED')
  const pendingMsg = detail?.messages.find(
    (m) => m.sender === 'AI' && m.deliveryStatus === 'DRAFT_PENDING',
  )
  const lastAiMsg = detail
    ? [...detail.messages].reverse().find((m) => m.sender === 'AI')
    : undefined
  const srcMsg = pendingMsg ?? lastAiMsg
  const srcRefs = srcMsg ? parseRetrievedSources(srcMsg.retrievedSources) : []
  const lastMsg = detail?.messages[detail.messages.length - 1]
  const thresholdPct = activeChannel
    ? Math.round(activeChannel.confidenceThreshold * 100)
    : 75

  const syncSummary = (updated: ConversationDetailDto) => {
    setDetail(updated)
    setNoteInput(updated.internalNote ?? '')
    setTagsInput(updated.tags.join(', '))
    setConversations((prev) => {
      const exists = prev.some((c) => c.id === updated.id)
      const summary: ConversationSummaryDto = {
        ...updated,
        lastMessage:
          updated.messages[updated.messages.length - 1] ?? updated.lastMessage,
      }
      if (!exists) return [summary, ...prev]
      return prev
        .map((c) => (c.id === updated.id ? summary : c))
        .sort(
          (a, b) =>
            +new Date(b.lastMessageAt ?? b.firstContactAt) -
            +new Date(a.lastMessageAt ?? a.firstContactAt),
        )
    })
  }

  const handleApprove = async (msgId: string, editedText?: string) => {
    if (!detail) return
    setBusyAction('approve')
    try {
      await messagingService.approveDraft(
        detail.id,
        msgId,
        editedText !== undefined ? { bodyText: editedText } : {},
      )
      setEditingDraftId(null)
      setEditingDraftText('')
      const updated = await messagingService.getConversation(detail.id)
      syncSummary(updated)
      notifyAutomationUpdated()
      toast(`Reply approved and sent to ${detail.customerName}.`)
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to approve draft.',
        'error',
      )
    } finally {
      setBusyAction(null)
    }
  }

  const handleRegenerate = async (msgId: string) => {
    if (!detail) return
    setBusyAction('regen')
    try {
      await messagingService.regenerateDraft(detail.id, msgId)
      const updated = await messagingService.getConversation(detail.id)
      syncSummary(updated)
      toast('AI draft regenerated from Knowledge Base.', 'info')
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to regenerate draft.',
        'error',
      )
    } finally {
      setBusyAction(null)
    }
  }

  const handleSendHuman = async () => {
    if (!detail || !composerText.trim()) return
    setBusyAction('send')
    try {
      await messagingService.sendHumanReply(detail.id, {
        bodyText: composerText.trim(),
        pauseAutomation: false,
      })
      setComposerText('')
      const updated = await messagingService.getConversation(detail.id)
      syncSummary(updated)
      notifyAutomationUpdated()
      toast(`Message sent to ${detail.customerName}.`)
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to send reply.',
        'error',
      )
    } finally {
      setBusyAction(null)
    }
  }

  const handleTakeover = async () => {
    if (!detail) return
    setBusyAction('takeover')
    try {
      const updated = await messagingService.takeoverConversation(detail.id)
      syncSummary(updated)
      notifyAutomationUpdated()
      toast('You’ve taken over. AI is paused for this conversation.', 'info')
      setTimeout(() => composerRef.current?.focus(), 50)
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to take over.',
        'error',
      )
    } finally {
      setBusyAction(null)
    }
  }

  const handleTogglePause = async () => {
    if (!detail) return
    setBusyAction('pause')
    try {
      const updated = detail.isAutomationPaused
        ? await messagingService.resumeAutomation(detail.id)
        : await messagingService.updateConversation(detail.id, {
            isAutomationPaused: true,
          })
      syncSummary(updated)
      notifyAutomationUpdated()
      toast(
        updated.isAutomationPaused
          ? 'Automation paused for this conversation.'
          : 'Automation resumed for this conversation.',
        'info',
      )
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to update automation.',
        'error',
      )
    } finally {
      setBusyAction(null)
    }
  }

  const handleSaveCustomerMeta = async () => {
    if (!detail) return
    setSavingMeta(true)
    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
      const updated = await messagingService.updateConversation(detail.id, {
        tags,
        internalNote: noteInput.trim() || null,
      })
      syncSummary(updated)
      toast('Customer context saved.')
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to save notes.',
        'error',
      )
    } finally {
      setSavingMeta(false)
    }
  }

  const renderMessageBubble = (m: MessageDto) => {
    const isCustomer = m.sender === 'CUSTOMER'
    const isPending =
      m.sender === 'AI' && m.deliveryStatus === 'DRAFT_PENDING'
    const label =
      m.sender === 'HUMAN'
        ? 'You'
        : isPending
          ? 'AI draft · waiting for approval'
          : m.isEdited
            ? 'AI draft · edited & approved'
            : m.isApproved
              ? 'AI · approved & sent'
              : 'AI · sent automatically'
    const refs = m.sender === 'AI' ? parseRetrievedSources(m.retrievedSources) : []
    return (
      <div
        key={m.id}
        className={cn('flex flex-col', isCustomer ? 'items-start' : 'items-end')}
      >
        {!isCustomer && (
          <span className="mb-1 flex items-center gap-1 text-[11px] font-medium text-muted">
            {m.sender === 'AI' ? (
              <Bot className="h-3 w-3 text-brand" />
            ) : (
              <UserRound className="h-3 w-3" />
            )}
            {label}
          </span>
        )}
        <div
          className={cn(
            'max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed sm:max-w-[75%]',
            isCustomer
              ? 'rounded-bl-md bg-subtle'
              : isPending
                ? 'rounded-br-md border-2 border-dashed border-brand/50 bg-brand-soft/40'
                : m.sender === 'AI'
                  ? 'rounded-br-md bg-brand-soft text-ink'
                  : 'rounded-br-md bg-brand text-[rgb(var(--on-brand))]',
          )}
        >
          {m.bodyText}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
          <span>
            {fmtTime(m.sentAt ?? m.createdAt)}
            {m.deliveryStatus === 'FAILED' && ' · failed'}
          </span>
          {m.sender === 'AI' && m.confidenceScore !== null && (
            <span>· {Math.round(m.confidenceScore * 100)}% match</span>
          )}
          {refs.length > 0 && (
            <span className="inline-flex items-center gap-1 text-brand-strong">
              <BookOpen className="h-3 w-3" />
              {refs.map((r) => r.sourceTitle).join(', ')}
            </span>
          )}
        </div>
      </div>
    )
  }

  const panel = detail && (
    <div className="space-y-4">
      <div className="rounded-xl border border-line p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Automation
          </p>
          <Badge className={CONVERSATION_STATUS_META[detail.status].cls}>
            {CONVERSATION_STATUS_META[detail.status].label}
          </Badge>
        </div>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between gap-2">
            <dt className="text-muted">Channel mode</dt>
            <dd className="font-medium">
              {!activeChannel
                ? '—'
                : !activeChannel.isAutomationEnabled
                  ? 'Automation off'
                  : activeChannel.replyMode === 'AUTOMATIC'
                    ? 'Automatic reply'
                    : 'Manual approval'}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted">This conversation</dt>
            <dd
              className={cn(
                'font-medium',
                detail.isAutomationPaused && 'text-warning',
              )}
            >
              {detail.isAutomationPaused ? 'Paused' : 'Active'}
            </dd>
          </div>
        </dl>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            loading={busyAction === 'pause'}
            icon={detail.isAutomationPaused ? Play : Pause}
            onClick={() => void handleTogglePause()}
          >
            {detail.isAutomationPaused
              ? 'Resume automation'
              : 'Pause automation'}
          </Button>
          {detail.status !== 'HUMAN_HANDLED' && (
            <Button
              size="sm"
              loading={busyAction === 'takeover'}
              icon={Hand}
              onClick={() => void handleTakeover()}
            >
              Take over
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-line p-4">
        <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
          <Sparkles className="h-3.5 w-3.5 text-brand" />
          AI reply suggestion
        </p>
        {pendingMsg ? (
          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <Badge className="bg-accent/15 text-warning">
                Pending approval
              </Badge>
              {pendingMsg.confidenceScore !== null && (
                <span className="text-muted">
                  Confidence {Math.round(pendingMsg.confidenceScore * 100)}%
                </span>
              )}
            </div>
            {editingDraftId === pendingMsg.id ? (
              <Textarea
                rows={5}
                value={editingDraftText}
                onChange={(e) => setEditingDraftText(e.target.value)}
                aria-label="Edit AI reply"
                autoFocus
              />
            ) : (
              <p className="whitespace-pre-wrap rounded-lg bg-brand-soft/60 p-3 text-sm leading-relaxed">
                {pendingMsg.bodyText}
              </p>
            )}
            {editingDraftId === pendingMsg.id ? (
              <div className="mt-3 flex gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  icon={Send}
                  loading={busyAction === 'approve'}
                  onClick={() =>
                    void handleApprove(
                      pendingMsg.id,
                      editingDraftText.trim() || pendingMsg.bodyText,
                    )
                  }
                >
                  Save & send
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingDraftId(null)
                    setEditingDraftText('')
                  }}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  icon={Check}
                  loading={busyAction === 'approve'}
                  className="col-span-2"
                  onClick={() => void handleApprove(pendingMsg.id)}
                >
                  Approve & send
                </Button>
                <Button
                  size="sm"
                  icon={Pencil}
                  onClick={() => {
                    setEditingDraftId(pendingMsg.id)
                    setEditingDraftText(pendingMsg.bodyText)
                  }}
                >
                  Edit reply
                </Button>
                <Button
                  size="sm"
                  icon={RefreshCw}
                  loading={busyAction === 'regen'}
                  onClick={() => void handleRegenerate(pendingMsg.id)}
                >
                  Regenerate
                </Button>
                <Button
                  size="sm"
                  icon={Send}
                  className="col-span-2"
                  onClick={() => {
                    setComposerText(pendingMsg.bodyText)
                    toast(
                      'Suggestion copied to message box. Edit and send manually.',
                      'info',
                    )
                    setTimeout(() => composerRef.current?.focus(), 50)
                  }}
                >
                  Send manually instead
                </Button>
              </div>
            )}
          </div>
        ) : lastAiMsg && lastMsg?.sender === 'AI' ? (
          <div>
            <p className="flex items-center gap-1.5 text-sm font-medium text-success">
              <CheckCheck className="h-4 w-4" />
              {lastAiMsg.replyModeUsed === 'AUTOMATIC' && !lastAiMsg.isApproved
                ? 'Sent automatically by AI'
                : 'Approved & sent'}
            </p>
            <p className="mt-2 line-clamp-4 rounded-lg bg-subtle p-3 text-sm text-muted">
              {lastAiMsg.bodyText}
            </p>
          </div>
        ) : lastMsg?.sender === 'CUSTOMER' ? (
          <p className="text-sm text-muted">
            {detail.status === 'ESCALATED'
              ? 'Escalated to human because confidence was below threshold or a handover keyword matched.'
              : detail.isAutomationPaused || detail.status === 'HUMAN_HANDLED'
                ? 'Automation is paused for this conversation. Reply manually below or resume automation.'
                : 'No pending AI draft for this message.'}
          </p>
        ) : (
          <p className="text-sm text-muted">
            A human replied last. AI will evaluate again when the customer
            writes back.
          </p>
        )}
      </div>

      <div className="rounded-xl border border-line p-4">
        <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
          <BookOpen className="h-3.5 w-3.5" />
          Knowledge sources
        </p>
        {srcRefs.length > 0 ? (
          <ul className="space-y-2.5">
            {srcRefs.map((s, idx) => (
              <li
                key={`${s.sourceId ?? s.sourceTitle}-${idx}`}
                className="rounded-lg bg-subtle p-2.5 text-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-medium">{s.sourceTitle}</p>
                  {typeof s.score === 'number' && (
                    <Badge className="bg-success/10 px-1.5 py-0 text-[10px] text-success">
                      {Math.round(s.score * 100)}%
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
          <p className="text-sm text-muted">
            No knowledge sources were matched for this reply.
          </p>
        )}
        {srcMsg?.confidenceScore !== null &&
          srcMsg?.confidenceScore !== undefined && (
            <div className="mt-3">
              <div className="mb-1 flex justify-between text-xs text-muted">
                <span>Retrieval confidence</span>
                <span>
                  {Math.round(srcMsg.confidenceScore * 100)}% (threshold{' '}
                  {thresholdPct}%)
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-subtle">
                <div
                  className={cn(
                    'h-full rounded-full',
                    srcMsg.confidenceScore * 100 >= thresholdPct
                      ? 'bg-success'
                      : 'bg-warning',
                  )}
                  style={{
                    width: `${Math.min(100, Math.round(srcMsg.confidenceScore * 100))}%`,
                  }}
                />
              </div>
            </div>
          )}
      </div>

      <div className="rounded-xl border border-line p-4">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">
          Customer context
        </p>
        <div className="mb-3 flex items-center gap-3">
          <Avatar
            name={detail.customerName}
            size={40}
            tone={thumbGradient(detail.id)}
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">
              {detail.customerName}
            </p>
            <p className="truncate text-xs text-muted">
              {detail.customerLocation ?? detail.externalCustomerId}
            </p>
          </div>
        </div>
        <dl className="space-y-1.5 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">First contact</dt>
            <dd>
              {fmtDate(detail.firstContactAt, {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Conversations</dt>
            <dd>{detail.totalConversationsCount}</dd>
          </div>
        </dl>
        <div className="mt-3 space-y-2.5">
          <Field label="Tags (comma-separated)">
            <Input
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="vip, billing, urgent"
            />
          </Field>
          <Field label="Internal note">
            <Textarea
              rows={2}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Private newsroom note…"
            />
          </Field>
          <Button
            size="sm"
            icon={Save}
            loading={savingMeta}
            onClick={() => void handleSaveCustomerMeta()}
          >
            Save context
          </Button>
        </div>
      </div>
    </div>
  )

  return (
    <>
      <Card className="grid h-[calc(100dvh-10.5rem)] min-h-[520px] overflow-hidden sm:h-[calc(100dvh-8.5rem)] lg:grid-cols-[320px_1fr] xl:grid-cols-[320px_1fr_340px]">
        {/* ---- list ---- */}
        <section
          className={cn(
            'min-h-0 min-w-0 flex-col border-r border-line',
            mobile === 'list' ? 'flex' : 'hidden lg:flex',
          )}
          aria-label="Conversations"
        >
          <div className="space-y-3 border-b border-line p-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search conversations…"
                  aria-label="Search conversations"
                  className="input !pl-9"
                />
              </div>
              <Tooltip text="Simulate incoming customer message">
                <Button
                  size="sm"
                  icon={MessageSquarePlus}
                  onClick={() => setSimOpen(true)}
                  aria-label="Simulate incoming message"
                />
              </Tooltip>
            </div>
            <div className="flex gap-1.5">
              {(['all', 'WHATSAPP', 'MESSENGER'] as const).map((c) => (
                <button
                  key={c}
                  onClick={() => setChan(c)}
                  aria-pressed={chan === c}
                  className={cn(
                    'flex-1 rounded-lg border px-2 py-1.5 text-xs font-medium',
                    chan === c
                      ? 'border-brand bg-brand-soft text-brand-strong'
                      : 'border-line text-muted hover:bg-subtle',
                  )}
                >
                  {c === 'all'
                    ? 'All'
                    : channelMeta[platformToUi(c)].label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {liveFilters.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFilter(f.id)}
                  aria-pressed={filter === f.id}
                  className={cn(
                    'rounded-full px-2.5 py-1 text-xs font-medium',
                    filter === f.id
                      ? 'bg-brand text-[rgb(var(--on-brand))]'
                      : 'bg-subtle text-muted hover:text-ink',
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
            {loadingList ? (
              <li className="flex items-center justify-center gap-2 py-12 text-xs text-muted">
                <Loader2 className="h-4 w-4 animate-spin text-brand" />
                Loading inbox…
              </li>
            ) : error ? (
              <li className="p-4 text-center text-xs text-danger">
                <p>{error}</p>
                <Button
                  size="sm"
                  className="mt-2"
                  onClick={() => void loadList()}
                >
                  Retry
                </Button>
              </li>
            ) : conversations.length === 0 ? (
              <li>
                <EmptyState
                  icon={InboxIcon}
                  title="No conversations yet"
                  text={
                    connectedChannels.length === 0
                      ? 'Connect WhatsApp Business or Facebook Messenger first, then simulate an incoming message.'
                      : 'Click below to simulate a live customer message and watch RAG automation run.'
                  }
                  action={
                    connectedChannels.length === 0 ? (
                      <Link to="/automation/whatsapp">
                        <Button size="sm" variant="primary">
                          Connect channel
                        </Button>
                      </Link>
                    ) : (
                      <Button
                        size="sm"
                        variant="primary"
                        icon={MessageSquarePlus}
                        onClick={() => setSimOpen(true)}
                      >
                        Simulate message
                      </Button>
                    )
                  }
                />
              </li>
            ) : (
              conversations.map((c) => {
                const uiCh = platformToUi(c.channel)
                const lm = c.lastMessage
                const timestamp = c.lastMessageAt ?? c.firstContactAt
                return (
                  <li key={c.id}>
                    <button
                      onClick={() => openConv(c.id)}
                      aria-current={selectedId === c.id}
                      className={cn(
                        'flex w-full items-start gap-3 px-3 py-3 text-left transition-colors hover:bg-subtle/60',
                        selectedId === c.id && 'bg-brand-soft/60',
                      )}
                    >
                      <span className="relative shrink-0">
                        <Avatar
                          name={c.customerName}
                          size={40}
                          tone={thumbGradient(c.id)}
                        />
                        <span className="absolute -bottom-0.5 -right-0.5 rounded-md bg-surface ring-2 ring-surface">
                          <ChannelIcon channel={uiCh} size={16} />
                        </span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span
                            className={cn(
                              'truncate text-sm',
                              c.unreadCount ? 'font-bold' : 'font-semibold',
                            )}
                          >
                            {c.customerName}
                          </span>
                          <span className="shrink-0 text-[11px] text-muted">
                            {timeAgo(timestamp)}
                          </span>
                        </span>
                        <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                          {lm?.sender === 'AI' && (
                            <Bot className="h-3 w-3 shrink-0" />
                          )}
                          {lm?.sender === 'HUMAN' && (
                            <UserRound className="h-3 w-3 shrink-0" />
                          )}
                          <span className="truncate">
                            {lm?.bodyText ?? 'No messages yet'}
                          </span>
                        </span>
                        <span className="mt-1.5 flex items-center gap-1.5">
                          <Badge
                            className={cn(
                              'px-2 py-0 text-[10px]',
                              CONVERSATION_STATUS_META[c.status].cls,
                            )}
                          >
                            {CONVERSATION_STATUS_META[c.status].label}
                          </Badge>
                          {c.isAutomationPaused && (
                            <Badge className="bg-subtle px-2 py-0 text-[10px] text-muted">
                              Paused
                            </Badge>
                          )}
                          {c.unreadCount > 0 && (
                            <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-[10px] font-bold text-[rgb(var(--on-brand))]">
                              {c.unreadCount}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })
            )}
          </ul>
        </section>

        {/* ---- conversation ---- */}
        <section
          className={cn(
            'min-h-0 min-w-0 flex-col',
            mobile === 'chat' ? 'flex' : 'hidden lg:flex',
          )}
          aria-label="Conversation"
        >
          {!selectedId ? (
            <div className="flex flex-1 items-center justify-center">
              <EmptyState
                icon={InboxIcon}
                title="Select or simulate a conversation"
                text="Choose a customer thread on the left, or simulate an incoming message to test Knowledge Base automation."
                action={
                  <Button
                    variant="primary"
                    icon={MessageSquarePlus}
                    onClick={() => setSimOpen(true)}
                  >
                    Simulate message
                  </Button>
                }
              />
            </div>
          ) : loadingDetail && !detail ? (
            <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted">
              <Loader2 className="h-5 w-5 animate-spin text-brand" />
              Loading messages…
            </div>
          ) : detail ? (
            <>
              <header className="flex items-center gap-3 border-b border-line px-4 py-3">
                <button
                  onClick={() => setMobile('list')}
                  aria-label="Back to conversations"
                  className="rounded-lg p-1.5 text-muted hover:bg-subtle lg:hidden"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <Avatar
                  name={detail.customerName}
                  size={38}
                  tone={thumbGradient(detail.id)}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">
                    {detail.customerName}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <ChannelBadge channel={platformToUi(detail.channel)} />
                    <Badge
                      className={cn(
                        'py-0.5',
                        CONVERSATION_STATUS_META[detail.status].cls,
                      )}
                    >
                      {CONVERSATION_STATUS_META[detail.status].label}
                    </Badge>
                  </div>
                </div>
                <Tooltip text="Simulate an incoming customer message">
                  <Button
                    size="sm"
                    icon={MessageSquarePlus}
                    onClick={() => setSimOpen(true)}
                  >
                    <span className="hidden md:inline">Simulate message</span>
                  </Button>
                </Tooltip>
                <Button
                  size="sm"
                  icon={PanelRight}
                  className="xl:hidden"
                  onClick={() => setAssist(true)}
                >
                  <span className="hidden sm:inline">AI assistant</span>
                </Button>
              </header>
              {detail.isAutomationPaused && (
                <p className="flex items-center gap-2 bg-accent/10 px-4 py-2 text-xs text-warning">
                  <Pause className="h-3.5 w-3.5" />
                  Automation is paused for this conversation.{' '}
                  <button
                    onClick={() => void handleTogglePause()}
                    className="font-semibold underline"
                  >
                    Resume
                  </button>
                </p>
              )}
              <div
                className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4"
                role="log"
                aria-live="polite"
              >
                <p className="text-center text-[11px] text-muted">
                  Conversation started{' '}
                  {fmtDate(detail.firstContactAt, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  })}
                </p>
                {detail.messages.map(renderMessageBubble)}
                <div ref={endRef} />
              </div>
              <footer className="border-t border-line p-3">
                <div className="flex items-end gap-2">
                  <textarea
                    ref={composerRef}
                    rows={1}
                    value={editingDraftId ? '' : composerText}
                    disabled={!!editingDraftId || busyAction === 'send'}
                    onChange={(e) => setComposerText(e.target.value)}
                    placeholder={
                      editingDraftId
                        ? 'Finish editing the AI draft first…'
                        : 'Reply as a human…'
                    }
                    aria-label="Message"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        void handleSendHuman()
                      }
                    }}
                    className="input max-h-32 min-h-[40px] resize-none"
                  />
                  <Button
                    variant="primary"
                    icon={Send}
                    loading={busyAction === 'send'}
                    disabled={!composerText.trim() || !!editingDraftId}
                    onClick={() => void handleSendHuman()}
                    aria-label="Send message"
                  >
                    <span className="hidden sm:inline">Send</span>
                  </Button>
                </div>
                <p className="mt-1.5 flex items-center gap-1 text-[11px] text-muted">
                  <Info className="h-3 w-3" />
                  Sending a manual reply marks this conversation as Human
                  Handled. Standard Meta replies require a 24-hour messaging
                  window.
                </p>
              </footer>
            </>
          ) : null}
        </section>

        {/* ---- assistant ---- */}
        <aside
          className="hidden min-h-0 overflow-y-auto border-l border-line p-4 xl:block"
          aria-label="AI assistant and customer context"
        >
          <h3 className="mb-3 font-display text-sm font-bold">
            AI assistant & context
          </h3>
          {panel ?? (
            <p className="text-sm text-muted">
              Select a conversation to see AI suggestions, retrieved Knowledge
              Base sources, and customer context.
            </p>
          )}
        </aside>
        <div className="xl:hidden">
          <Drawer
            open={assist}
            onClose={() => setAssist(false)}
            title="AI assistant & context"
            description={detail?.customerName}
          >
            {panel}
          </Drawer>
        </div>
      </Card>

      <SimulateIncomingModal
        open={simOpen}
        onClose={() => setSimOpen(false)}
        connectedChannels={connectedChannels}
        defaultChannelId={detail?.channelId ?? connectedChannels[0]?.id ?? ''}
        defaultCustomer={
          detail
            ? {
                name: detail.customerName,
                customerId: detail.externalCustomerId,
                location: detail.customerLocation ?? '',
              }
            : null
        }
        onIngested={async (res) => {
          setSimOpen(false)
          syncSummary(res.conversation)
          setSelectedId(res.conversation.id)
          setMobile('chat')
          notifyAutomationUpdated()
          const outcomeLabel = res.automationOutcome
            ? AUTOMATION_LOG_STATUS_META[res.automationOutcome].label
            : 'Received'
          toast(`Incoming message processed: ${outcomeLabel}.`)
        }}
      />
    </>
  )
}

function SimulateIncomingModal({
  open,
  onClose,
  connectedChannels,
  defaultChannelId,
  defaultCustomer,
  onIngested,
}: {
  open: boolean
  onClose: () => void
  connectedChannels: MessagingChannelDto[]
  defaultChannelId: string
  defaultCustomer: { name: string; customerId: string; location: string } | null
  onIngested: (res: Awaited<ReturnType<typeof messagingService.ingestIncoming>>) => Promise<void>
}) {
  const [channelId, setChannelId] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [externalCustomerId, setExternalCustomerId] = useState('')
  const [customerLocation, setCustomerLocation] = useState('')
  const [bodyText, setBodyText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setChannelId(defaultChannelId || connectedChannels[0]?.id || '')
    setCustomerName(defaultCustomer?.name ?? simSamples[0].name)
    setExternalCustomerId(
      defaultCustomer?.customerId ?? simSamples[0].customerId,
    )
    setCustomerLocation(defaultCustomer?.location ?? simSamples[0].location)
    setBodyText(simSamples[0].text)
  }, [open, defaultChannelId, defaultCustomer, connectedChannels])

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!channelId) {
      setError('Select a connected messaging channel.')
      return
    }
    if (!customerName.trim() || !externalCustomerId.trim() || !bodyText.trim()) {
      setError('Customer name, ID, and message text are required.')
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const res = await messagingService.ingestIncoming(channelId, {
        externalCustomerId: externalCustomerId.trim(),
        customerName: customerName.trim(),
        customerLocation: customerLocation.trim() || null,
        bodyText: bodyText.trim(),
      })
      await onIngested(res)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to simulate incoming message.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose()
      }}
      title="Simulate incoming message"
      description="Calls POST /messaging/channels/:id/ingest so you can test Knowledge Base RAG retrieval, handover rules, and Automatic vs Manual mode live."
      footer={
        <>
          <Button onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          {connectedChannels.length > 0 && (
            <Button
              variant="primary"
              icon={Send}
              loading={submitting}
              onClick={() => void submit()}
            >
              Send simulated message
            </Button>
          )}
        </>
      }
    >
      {connectedChannels.length === 0 ? (
        <div className="space-y-3 py-4 text-center">
          <p className="text-sm text-muted">
            No connected messaging channels found yet. Connect WhatsApp Business
            or Facebook Messenger first.
          </p>
          <div className="flex justify-center gap-2">
            <Link to="/automation/whatsapp">
              <Button variant="primary" size="sm">
                Connect WhatsApp
              </Button>
            </Link>
            <Link to="/automation/messenger">
              <Button size="sm">Connect Messenger</Button>
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {simSamples.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => {
                  setCustomerName(s.name)
                  setExternalCustomerId(s.customerId)
                  setCustomerLocation(s.location)
                  setBodyText(s.text)
                }}
                className="rounded-full border border-line bg-subtle px-2.5 py-1 text-xs font-medium text-muted hover:border-brand hover:text-ink"
              >
                {s.label}
              </button>
            ))}
          </div>

          <Field label="Target connected channel">
            <Select
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
            >
              {connectedChannels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.displayName} ({ch.channel} ·{' '}
                  {ch.isAutomationEnabled ? ch.replyMode : 'Automation OFF'})
                </option>
              ))}
            </Select>
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Customer name">
              <Input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
            </Field>
            <Field label="External customer ID">
              <Input
                value={externalCustomerId}
                onChange={(e) => setExternalCustomerId(e.target.value)}
              />
            </Field>
          </div>

          <Field label="Location (optional)">
            <Input
              value={customerLocation}
              onChange={(e) => setCustomerLocation(e.target.value)}
              placeholder="Dhaka, BD"
            />
          </Field>

          <Field label="Customer message">
            <Textarea
              rows={3}
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              placeholder="Type a question matching your Knowledge Base…"
            />
          </Field>

          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </form>
      )}
    </Modal>
  )
}

/* ========================================================================== */
/*                              MOCK DEMO MODE                                */
/* ========================================================================== */

const statusMeta: Record<ConvStatus, { label: string; cls: string }> = {
  ai_handled: { label: 'AI handled', cls: 'bg-success/10 text-success' },
  human_handled: { label: 'Human handled', cls: 'bg-brand-soft text-brand-strong' },
  pending_approval: { label: 'Pending approval', cls: 'bg-accent/15 text-warning' },
  escalated: { label: 'Escalated', cls: 'bg-danger/10 text-danger' },
}
type Filter = 'all' | 'unread' | 'ai' | 'human' | 'pending'
const filters: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'pending', label: 'Pending' },
  { id: 'ai', label: 'AI' },
  { id: 'human', label: 'Human' },
]
const samples = [
  { text: 'How much is the premium digital subscription?', name: 'Rubel Mia' },
  { text: 'What are your support hours?', name: 'Sumaiya Akter' },
  { text: 'How do I send a news tip with photos?', name: 'Kawsar Ali' },
  { text: 'Do you accept bKash for subscriptions?', name: 'Dilruba Yasmin' },
  { text: 'Can you predict tomorrow’s lottery numbers?', name: 'Unknown User' },
]

const lastVisible = (c: Conversation) => [...c.messages].reverse().find((m) => !m.pending)
const lastAt = (c: Conversation) => c.messages[c.messages.length - 1]?.at ?? c.firstContact

function MockInboxPage() {
  const { conversations, setConversations, channels, setChannels, knowledge, toast } = useApp()
  const [params] = useSearchParams()
  const sorted = useMemo(() => [...conversations].sort((a, b) => +new Date(lastAt(b)) - +new Date(lastAt(a))), [conversations])
  const [sel, setSel] = useState<string | null>(params.get('c') ?? sorted[0]?.id ?? null)
  const [q, setQ] = useState('')
  const [chan, setChan] = useState<'all' | Channel>('all')
  const [filter, setFilter] = useState<Filter>('all')
  const [mobile, setMobile] = useState<'list' | 'chat'>(params.get('c') ? 'chat' : 'list')
  const [assist, setAssist] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [typing, setTyping] = useState<string | null>(null)
  const sim = useRef(0)
  const endRef = useRef<HTMLDivElement>(null)
  const composer = useRef<HTMLTextAreaElement>(null)

  const conv = conversations.find((c) => c.id === sel) ?? null
  const cfg = conv ? channels.find((c) => c.channel === conv.channel)! : null
  const pendingMsg = conv?.messages.find((m) => m.pending)

  const list = useMemo(() => sorted.filter((c) => (chan === 'all' || c.channel === chan)
    && (filter === 'all' || (filter === 'unread' && c.unread > 0) || (filter === 'ai' && c.status === 'ai_handled') || (filter === 'human' && (c.status === 'human_handled' || c.status === 'escalated')) || (filter === 'pending' && c.status === 'pending_approval'))
    && (!q || c.customer.toLowerCase().includes(q.toLowerCase()) || c.messages.some((m) => m.text.toLowerCase().includes(q.toLowerCase())))), [sorted, chan, filter, q])

  const upd = (id: string, fn: (c: Conversation) => Conversation) => setConversations((s) => s.map((c) => (c.id === id ? fn(c) : c)))
  const bump = (ch: Channel, key: 'received' | 'aiReplies' | 'humanReplies') => setChannels((s) => s.map((c) => (c.channel === ch ? { ...c, [key]: c[key] + 1 } : c)))
  const open = (id: string) => { setSel(id); setMobile('chat'); setEditing(null); setDraft(''); upd(id, (c) => ({ ...c, unread: 0 })) }

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [sel, conv?.messages.length, typing])

  const lastCustomer = (c: Conversation) => [...c.messages].reverse().find((m) => m.from === 'customer')

  const approve = (text?: string) => {
    if (!conv) return
    upd(conv.id, (c) => ({ ...c, status: 'ai_handled', paused: false, unread: 0, messages: c.messages.map((m) => (m.pending ? { ...m, pending: false, approved: true, edited: text !== undefined && text !== m.text ? true : m.edited, text: text ?? m.text, at: new Date().toISOString() } : m)) }))
    bump(conv.channel, 'aiReplies'); setEditing(null)
    toast(`Reply sent to ${conv.customer} on ${channelMeta[conv.channel].label}.`)
  }
  const regenerate = () => {
    if (!conv || !cfg) return
    const lc = lastCustomer(conv); if (!lc) return
    setBusy(true); setEditing(null)
    setTimeout(() => {
      const r = suggestReply(lc.text, knowledge, cfg, ++sim.current)
      upd(conv.id, (c) => {
        const hasPending = c.messages.some((m) => m.pending)
        const msg: ChatMessage = { id: uid(), from: 'ai', text: r.text, at: new Date().toISOString(), mode: 'manual', pending: true, sources: r.sources, confidence: r.confidence }
        return { ...c, status: 'pending_approval', messages: hasPending ? c.messages.map((m) => (m.pending ? { ...msg, id: m.id } : m)) : [...c.messages, msg] }
      })
      setBusy(false); toast('New AI suggestion generated.', 'info')
    }, 1000)
  }
  const sendManual = (text: string) => {
    if (!conv || !text.trim()) return
    upd(conv.id, (c) => ({ ...c, status: 'human_handled', paused: true, unread: 0, messages: [...c.messages.filter((m) => !m.pending), { id: uid(), from: 'human', text: text.trim(), at: new Date().toISOString() }] }))
    bump(conv.channel, 'humanReplies'); setDraft(''); setEditing(null)
    toast(`Message sent to ${conv.customer}.`)
  }
  const takeOver = () => {
    if (!conv) return
    upd(conv.id, (c) => ({ ...c, status: 'human_handled', paused: true, messages: c.messages.filter((m) => !m.pending) }))
    toast('You’ve taken over. AI is paused for this conversation.', 'info'); setTimeout(() => composer.current?.focus(), 50)
  }
  const togglePause = () => {
    if (!conv) return
    const next = !conv.paused
    upd(conv.id, (c) => ({ ...c, paused: next, status: !next && c.status === 'human_handled' ? 'ai_handled' : c.status }))
    toast(next ? 'Automation paused for this conversation.' : 'Automation resumed for this conversation.', 'info')
  }
  const moveToComposer = () => { if (!pendingMsg) return; setDraft(pendingMsg.text); toast('Suggestion copied to the message box. Edit and send manually.', 'info'); setTimeout(() => composer.current?.focus(), 50) }

  const simulate = () => {
    if (!conv || !cfg) return
    const s = samples[sim.current++ % samples.length]
    const id = conv.id
    upd(id, (c) => ({ ...c, messages: [...c.messages, { id: uid(), from: 'customer', text: s.text, at: new Date().toISOString() }] }))
    bump(conv.channel, 'received')
    const auto = cfg.enabled && cfg.status === 'connected' && !conv.paused && conv.status !== 'human_handled'
    if (!auto) return toast('Message received. Automation is off or paused for this chat.', 'info')
    const r = suggestReply(s.text, knowledge, cfg)
    if (r.confidence * 100 < cfg.threshold) {
      setTimeout(() => { upd(id, (c) => ({ ...c, status: 'escalated' })); toast('Low confidence: escalated to a human.', 'error') }, 900); return
    }
    if (cfg.mode === 'automatic') {
      setTyping(id)
      setTimeout(() => {
        setTyping(null); bump(conv.channel, 'aiReplies')
        upd(id, (c) => ({ ...c, status: 'ai_handled', messages: [...c.messages, { id: uid(), from: 'ai', text: r.text, at: new Date().toISOString(), mode: 'automatic', sources: r.sources, confidence: r.confidence }] }))
      }, 1600)
    } else {
      setTimeout(() => { upd(id, (c) => ({ ...c, status: 'pending_approval', messages: [...c.messages.filter((m) => !m.pending), { id: uid(), from: 'ai', text: r.text, at: new Date().toISOString(), mode: 'manual', pending: true, sources: r.sources, confidence: r.confidence }] })); toast('AI draft ready for your approval.', 'info') }, 1200)
    }
  }

  const lastAI = conv ? [...conv.messages].reverse().find((m) => m.from === 'ai') : undefined
  const srcMsg = pendingMsg ?? lastAI
  const panel = conv && cfg && (
    <div className="space-y-4">
      <div className="rounded-xl border border-line p-4">
        <div className="flex items-center justify-between"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Automation</p><Badge className={statusMeta[conv.status].cls}>{statusMeta[conv.status].label}</Badge></div>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Channel mode</dt><dd className="font-medium">{!cfg.enabled ? 'Automation off' : cfg.mode === 'automatic' ? 'Automatic reply' : 'Manual approval'}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">This conversation</dt><dd className={cn('font-medium', conv.paused && 'text-warning')}>{conv.paused ? 'Paused' : 'Active'}</dd></div>
        </dl>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" icon={conv.paused ? Play : Pause} onClick={togglePause}>{conv.paused ? 'Resume automation' : 'Pause automation'}</Button>
          {conv.status !== 'human_handled' && <Button size="sm" icon={Hand} onClick={takeOver}>Take over</Button>}
        </div>
      </div>

      <div className="rounded-xl border border-line p-4">
        <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted"><Sparkles className="h-3.5 w-3.5 text-brand" />AI reply suggestion</p>
        {pendingMsg ? (
          <div>
            <div className="mb-2 flex items-center justify-between text-xs"><Badge className="bg-accent/15 text-warning">Pending approval</Badge><span className="text-muted">Confidence {Math.round((pendingMsg.confidence ?? 0) * 100)}%</span></div>
            {editing === pendingMsg.id
              ? <Textarea rows={6} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Edit AI reply" autoFocus />
              : <p className="whitespace-pre-wrap rounded-lg bg-brand-soft/60 p-3 text-sm leading-relaxed">{pendingMsg.text}</p>}
            {editing === pendingMsg.id ? (
              <div className="mt-3 flex gap-2"><Button size="sm" variant="primary" icon={Send} onClick={() => { approve(draft.trim() || pendingMsg.text); setDraft('') }}>Save & send</Button><Button size="sm" onClick={() => { setEditing(null); setDraft('') }}>Cancel</Button></div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button size="sm" variant="primary" icon={Check} className="col-span-2" onClick={() => approve()}>Approve & send</Button>
                <Button size="sm" icon={Pencil} onClick={() => { setEditing(pendingMsg.id); setDraft(pendingMsg.text) }}>Edit reply</Button>
                <Button size="sm" icon={RefreshCw} loading={busy} onClick={regenerate}>Regenerate</Button>
                <Button size="sm" icon={Send} className="col-span-2" onClick={moveToComposer}>Send manually instead</Button>
              </div>)}
          </div>
        ) : lastAI && conv.messages[conv.messages.length - 1]?.from === 'ai' ? (
          <div>
            <p className="flex items-center gap-1.5 text-sm font-medium text-success"><CheckCheck className="h-4 w-4" />{lastAI.mode === 'automatic' && !lastAI.approved ? 'Sent automatically by AI' : 'Approved & sent'}</p>
            <p className="mt-2 line-clamp-4 rounded-lg bg-subtle p-3 text-sm text-muted">{lastAI.text}</p>
            <Button size="sm" className="mt-3" icon={RefreshCw} loading={busy} onClick={regenerate}>Draft another reply</Button>
          </div>
        ) : conv.messages[conv.messages.length - 1]?.from === 'customer' ? (
          <div><p className="text-sm text-muted">{conv.status === 'escalated' ? 'This message was escalated because the AI wasn’t confident enough.' : conv.paused || conv.status === 'human_handled' ? 'Automation is paused here. You can still ask the AI for a draft.' : 'No suggestion yet.'}</p>
            <Button size="sm" className="mt-3" variant="primary" icon={Sparkles} loading={busy} onClick={regenerate}>Generate suggestion</Button></div>
        ) : <p className="text-sm text-muted">A human replied last. AI will draft again when the customer writes back.</p>}
      </div>

      <div className="rounded-xl border border-line p-4">
        <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted"><BookOpen className="h-3.5 w-3.5" />Knowledge sources</p>
        {srcMsg?.sources?.length ? (
          <ul className="space-y-2.5">{srcMsg.sources.map((s) => {
            const item = knowledge.find((k) => k.title === s)
            return <li key={s} className="rounded-lg bg-subtle p-2.5 text-sm"><p className="font-medium">{s}</p>{item && <p className="mt-0.5 line-clamp-2 text-xs text-muted">{item.content}</p>}</li>
          })}</ul>
        ) : <p className="text-sm text-muted">No knowledge sources were used for this reply.</p>}
        {srcMsg?.confidence !== undefined && <div className="mt-3"><div className="mb-1 flex justify-between text-xs text-muted"><span>Retrieval confidence</span><span>{Math.round(srcMsg.confidence * 100)}% (threshold {cfg.threshold}%)</span></div><div className="h-1.5 rounded-full bg-subtle"><div className={cn('h-full rounded-full', srcMsg.confidence * 100 >= cfg.threshold ? 'bg-success' : 'bg-warning')} style={{ width: `${srcMsg.confidence * 100}%` }} /></div></div>}
      </div>

      <div className="rounded-xl border border-line p-4">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Customer context</p>
        <div className="mb-3 flex items-center gap-3"><Avatar name={conv.customer} size={40} tone={thumbGradient(conv.id)} /><div><p className="text-sm font-semibold">{conv.customer}</p><p className="text-xs text-muted">{conv.location}</p></div></div>
        <dl className="space-y-1.5 text-sm"><div className="flex justify-between"><dt className="text-muted">First contact</dt><dd>{fmtDate(conv.firstContact, { month: 'short', day: 'numeric', year: 'numeric' })}</dd></div><div className="flex justify-between"><dt className="text-muted">Conversations</dt><dd>{conv.totalConversations}</dd></div></dl>
        {conv.tags.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{conv.tags.map((t) => <Badge key={t} className="bg-subtle text-muted">{t}</Badge>)}</div>}
        {conv.note && <p className="mt-3 rounded-lg bg-accent/10 p-2.5 text-xs text-ink">📝 {conv.note}</p>}
      </div>
    </div>
  )

  const bubble = (m: ChatMessage) => {
    const mine = m.from !== 'customer'
    const label = m.from === 'human' ? 'You' : m.pending ? 'AI draft · waiting for approval' : m.edited ? 'AI draft · edited & approved' : m.approved ? 'AI · approved & sent' : 'AI · sent automatically'
    return (
      <div key={m.id} className={cn('flex flex-col', mine ? 'items-end' : 'items-start')}>
        {mine && <span className="mb-1 flex items-center gap-1 text-[11px] font-medium text-muted">{m.from === 'ai' ? <Bot className="h-3 w-3 text-brand" /> : <UserRound className="h-3 w-3" />}{label}</span>}
        <div className={cn('max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed sm:max-w-[75%]',
          m.from === 'customer' ? 'rounded-bl-md bg-subtle' : m.pending ? 'rounded-br-md border-2 border-dashed border-brand/50 bg-brand-soft/40' : m.from === 'ai' ? 'rounded-br-md bg-brand-soft text-ink' : 'rounded-br-md bg-brand text-[rgb(var(--on-brand))]')}>{m.text}</div>
        <span className="mt-1 text-[11px] text-muted">{fmtTime(m.at)}{m.failed && ' · failed'}</span>
      </div>
    )
  }

  return (
    <Card className="grid h-[calc(100dvh-10.5rem)] min-h-[520px] overflow-hidden sm:h-[calc(100dvh-8.5rem)] lg:grid-cols-[320px_1fr] xl:grid-cols-[320px_1fr_340px]">
      <section className={cn('min-h-0 min-w-0 flex-col border-r border-line', mobile === 'list' ? 'flex' : 'hidden lg:flex')} aria-label="Conversations">
        <div className="space-y-3 border-b border-line p-3">
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search conversations…" aria-label="Search conversations" className="input !pl-9" /></div>
          <div className="flex gap-1.5">{(['all', 'whatsapp', 'messenger'] as const).map((c) => (
            <button key={c} onClick={() => setChan(c)} aria-pressed={chan === c} className={cn('flex-1 rounded-lg border px-2 py-1.5 text-xs font-medium', chan === c ? 'border-brand bg-brand-soft text-brand-strong' : 'border-line text-muted hover:bg-subtle')}>{c === 'all' ? 'All channels' : channelMeta[c].label}</button>))}</div>
          <div className="flex flex-wrap gap-1.5">{filters.map((f) => (
            <button key={f.id} onClick={() => setFilter(f.id)} aria-pressed={filter === f.id} className={cn('rounded-full px-2.5 py-1 text-xs font-medium', filter === f.id ? 'bg-brand text-[rgb(var(--on-brand))]' : 'bg-subtle text-muted hover:text-ink')}>{f.label}</button>))}</div>
        </div>
        <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
          {list.length === 0 && <li><EmptyState icon={InboxIcon} title="No conversations" text="Nothing matches these filters." action={<Button size="sm" onClick={() => { setQ(''); setChan('all'); setFilter('all') }}>Clear filters</Button>} /></li>}
          {list.map((c) => {
            const lm = lastVisible(c); const hasPending = c.messages.some((m) => m.pending)
            return (
              <li key={c.id}><button onClick={() => open(c.id)} aria-current={sel === c.id} className={cn('flex w-full items-start gap-3 px-3 py-3 text-left transition-colors hover:bg-subtle/60', sel === c.id && 'bg-brand-soft/60')}>
                <span className="relative shrink-0"><Avatar name={c.customer} size={40} tone={thumbGradient(c.id)} /><span className="absolute -bottom-0.5 -right-0.5 rounded-md bg-surface ring-2 ring-surface"><ChannelIcon channel={c.channel} size={16} /></span></span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2"><span className={cn('truncate text-sm', c.unread ? 'font-bold' : 'font-semibold')}>{c.customer}</span><span className="shrink-0 text-[11px] text-muted">{timeAgo(lastAt(c))}</span></span>
                  <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">{lm?.from === 'ai' && <Bot className="h-3 w-3 shrink-0" />}{lm?.from === 'human' && <UserRound className="h-3 w-3 shrink-0" />}<span className="truncate">{lm?.text}</span></span>
                  <span className="mt-1.5 flex items-center gap-1.5"><Badge className={cn('px-2 py-0 text-[10px]', statusMeta[c.status].cls)}>{statusMeta[c.status].label}</Badge>{c.paused && <Badge className="bg-subtle px-2 py-0 text-[10px] text-muted">Paused</Badge>}{hasPending && c.status !== 'pending_approval' && <span className="h-1.5 w-1.5 rounded-full bg-warning" />}
                    {c.unread > 0 && <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-[10px] font-bold text-[rgb(var(--on-brand))]">{c.unread}</span>}</span>
                </span>
              </button></li>)
          })}
        </ul>
      </section>

      <section className={cn('min-h-0 min-w-0 flex-col', mobile === 'chat' ? 'flex' : 'hidden lg:flex')} aria-label="Conversation">
        {!conv || !cfg ? <div className="flex flex-1 items-center justify-center"><EmptyState icon={InboxIcon} title="Select a conversation" text="Choose a customer on the left to read the chat and review AI replies." /></div> : (<>
          <header className="flex items-center gap-3 border-b border-line px-4 py-3">
            <button onClick={() => setMobile('list')} aria-label="Back to conversations" className="rounded-lg p-1.5 text-muted hover:bg-subtle lg:hidden"><ArrowLeft className="h-5 w-5" /></button>
            <Avatar name={conv.customer} size={38} tone={thumbGradient(conv.id)} />
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{conv.customer}</p><div className="mt-0.5 flex flex-wrap items-center gap-1.5"><ChannelBadge channel={conv.channel} /><Badge className={cn('py-0.5', statusMeta[conv.status].cls)}>{statusMeta[conv.status].label}</Badge></div></div>
            <Tooltip text="Simulate an incoming customer message"><Button size="sm" icon={MessageSquarePlus} onClick={simulate}><span className="hidden md:inline">Simulate message</span></Button></Tooltip>
            <Button size="sm" icon={PanelRight} className="xl:hidden" onClick={() => setAssist(true)}><span className="hidden sm:inline">AI assistant</span></Button>
          </header>
          {conv.paused && <p className="flex items-center gap-2 bg-accent/10 px-4 py-2 text-xs text-warning"><Pause className="h-3.5 w-3.5" />Automation is paused for this conversation. <button onClick={togglePause} className="font-semibold underline">Resume</button></p>}
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4" role="log" aria-live="polite">
            <p className="text-center text-[11px] text-muted">Conversation started {fmtDate(conv.messages[0]?.at, { weekday: 'short', month: 'short', day: 'numeric' })}</p>
            {conv.messages.map(bubble)}
            {typing === conv.id && <div className="flex items-center gap-2 text-xs text-muted"><Bot className="h-3.5 w-3.5 text-brand" />AI is typing<span className="flex gap-0.5">{[0, 1, 2].map((i) => <i key={i} className="h-1 w-1 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${i * 120}ms` }} />)}</span></div>}
            <div ref={endRef} />
          </div>
          <footer className="border-t border-line p-3">
            <div className="flex items-end gap-2">
              <textarea ref={composer} rows={1} value={editing ? '' : draft} disabled={!!editing} onChange={(e) => setDraft(e.target.value)} placeholder={editing ? 'Finish editing the AI draft first…' : 'Reply as a human…'} aria-label="Message"
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendManual(draft) } }} className="input max-h-32 min-h-[40px] resize-none" />
              <Button variant="primary" icon={Send} disabled={!draft.trim() || !!editing} onClick={() => sendManual(draft)} aria-label="Send message"><span className="hidden sm:inline">Send</span></Button>
            </div>
            <p className="mt-1.5 flex items-center gap-1 text-[11px] text-muted"><Info className="h-3 w-3" />Sending a manual reply takes over this conversation. {conv.channel === 'whatsapp' ? 'WhatsApp replies are limited to 24 hours after the customer’s last message.' : 'Messenger replies are limited to 24 hours after the customer’s last message.'}</p>
          </footer>
        </>)}
      </section>

      <aside className="hidden min-h-0 overflow-y-auto border-l border-line p-4 xl:block" aria-label="AI assistant and customer context">
        <h3 className="mb-3 font-display text-sm font-bold">AI assistant & context</h3>
        {panel ?? <p className="text-sm text-muted">Select a conversation to see AI suggestions and customer context.</p>}
      </aside>
      <div className="xl:hidden"><Drawer open={assist} onClose={() => setAssist(false)} title="AI assistant & context" description={conv?.customer}>{panel}</Drawer></div>
    </Card>
  )
}
