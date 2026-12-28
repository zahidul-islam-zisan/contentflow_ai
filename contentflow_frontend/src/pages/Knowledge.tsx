import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardList,
  Cpu,
  Database,
  Eye,
  FileText,
  FileUp,
  Globe,
  HelpCircle,
  Layers,
  Loader2,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  StickyNote,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  IconButton,
  Input,
  PageHeader,
  Select,
  Tabs,
  Textarea,
  Toggle,
} from '@/components/ui/primitives'
import { ConfirmDialog, Drawer, Modal } from '@/components/ui/overlays'
import { InfoTip, Pagination, usePagination } from '@/components/shared/widgets'
import { StatCard } from '@/components/analytics/charts'
import { useApp } from '@/store/AppContext'
import { buildLogs, indexMeta, kCategoryMeta } from '@/lib/ai'
import { isMockMode } from '@/services/api-client'
import { knowledgeService } from '@/services/knowledge.service'
import {
  KNOWLEDGE_CATEGORY_LABELS,
  KNOWLEDGE_INDEX_META,
  notifyAutomationUpdated,
  type CreateKnowledgeSourcePayload,
  type KnowledgeCategory,
  type KnowledgeIndexStatus,
  type KnowledgeRetrievalMatchDto,
  type KnowledgeSourceDetailDto,
  type KnowledgeSourceDto,
  type KnowledgeSummaryDto,
} from '@/features/automation/types'
import type { IndexStatus, KCategory, KnowledgeItem } from '@/types'
import { cn, fmtDateTime, timeAgo, uid } from '@/lib/utils'

export default function Knowledge() {
  return isMockMode ? <MockKnowledge /> : <LiveKnowledge />
}

/* ========================================================================== */
/*                              LIVE API MODE                                 */
/* ========================================================================== */

type LiveTab = 'all' | 'business' | 'product' | 'faq' | 'document' | 'text' | 'url'
type LiveFormCategory =
  | 'BUSINESS_INFO'
  | 'PRODUCT_SERVICE'
  | 'PRICING'
  | 'FAQ'
  | 'MANUAL_TEXT'
  | 'WEBSITE_URL'

const liveCategoryIcon: Record<KnowledgeCategory, typeof Building2> = {
  BUSINESS_INFO: Building2,
  PRODUCT_SERVICE: Package,
  PRICING: Tag,
  FAQ: HelpCircle,
  DOCUMENT: FileText,
  MANUAL_TEXT: StickyNote,
  WEBSITE_URL: Globe,
}

const sections = [
  'About the business',
  'Contact information',
  'Address',
  'Business hours',
  'Policies',
  'Other',
]

const liveAddOptions: {
  id: LiveFormCategory | 'DOCUMENT'
  label: string
  desc: string
  icon: typeof Building2
}[] = [
  {
    id: 'MANUAL_TEXT',
    label: 'Manual text entry',
    desc: 'Paste notes, guidelines or any free text.',
    icon: StickyNote,
  },
  {
    id: 'FAQ',
    label: 'FAQ',
    desc: 'A question and its approved answer.',
    icon: HelpCircle,
  },
  {
    id: 'PRODUCT_SERVICE',
    label: 'Product / service',
    desc: 'Name, description, price and availability.',
    icon: Package,
  },
  {
    id: 'PRICING',
    label: 'Pricing plan',
    desc: 'Subscription tiers, ad rates or fees.',
    icon: Tag,
  },
  {
    id: 'BUSINESS_INFO',
    label: 'Business information',
    desc: 'About, contact, address, hours, policies.',
    icon: Building2,
  },
  {
    id: 'DOCUMENT',
    label: 'Document upload',
    desc: 'TXT, MD, PDF or DOCX files up to 10 MB.',
    icon: FileUp,
  },
  {
    id: 'WEBSITE_URL',
    label: 'Website URL reference',
    desc: 'Store a URL plus key text content for RAG.',
    icon: Globe,
  },
]

function LiveStatusPill({ s }: { s: KnowledgeIndexStatus }) {
  const m = KNOWLEDGE_INDEX_META[s]
  return (
    <Badge className={m.cls}>
      {s === 'PROCESSING' ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <span className="h-1.5 w-1.5 rounded-full bg-current" />
      )}
      {m.label}
    </Badge>
  )
}

function fmtBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '—'
  if (bytes > 1048576) return `${(bytes / 1048576).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function LiveKnowledge() {
  const { toast } = useApp()
  const [params, setParams] = useSearchParams()
  const [sources, setSources] = useState<KnowledgeSourceDto[]>([])
  const [summary, setSummary] = useState<KnowledgeSummaryDto>({
    totalSources: 0,
    indexedSources: 0,
    pendingSources: 0,
    failedSources: 0,
    totalChunks: 0,
    lastUpdatedAt: null,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const [tab, setTab] = useState<LiveTab>('all')
  const [q, setQ] = useState('')
  const [st, setSt] = useState<KnowledgeIndexStatus | 'all'>('all')
  const [chooser, setChooser] = useState(false)
  const [form, setForm] = useState<{
    category: LiveFormCategory
    editing: KnowledgeSourceDto | null
  } | null>(null)
  const [upload, setUpload] = useState(false)
  const [view, setView] = useState<KnowledgeSourceDto | null>(null)
  const [viewDetail, setViewDetail] = useState<KnowledgeSourceDetailDto | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [del, setDel] = useState<KnowledgeSourceDto | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Retrieval tester state
  const [testQuery, setTestQuery] = useState('')
  const [testingRag, setTestingRag] = useState(false)
  const [ragMatches, setRagMatches] = useState<KnowledgeRetrievalMatchDto[] | null>(null)
  const [ragError, setRagError] = useState<string | null>(null)

  const loadSources = useCallback(async () => {
    setError(null)
    try {
      const res = await knowledgeService.listSources({ page: 1, limit: 100 })
      setSources(res.items)
      setSummary(res.summary)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load knowledge sources.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSources()
  }, [loadSources])

  useEffect(() => {
    if (params.get('new')) {
      setChooser(true)
      setParams({}, { replace: true })
    }
  }, [params, setParams])

  const openDetail = async (item: KnowledgeSourceDto) => {
    setView(item)
    setViewDetail(null)
    setDetailLoading(true)
    try {
      const detail = await knowledgeService.getSource(item.id)
      setViewDetail(detail)
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to load source chunks.',
        'error',
      )
    } finally {
      setDetailLoading(false)
    }
  }

  const handleReindex = async (item: KnowledgeSourceDto) => {
    setBusyId(item.id)
    try {
      const updated = await knowledgeService.reindexSource(item.id)
      toast(`Re-indexed “${updated.title}” (${updated.chunksCount} chunks).`)
      notifyAutomationUpdated()
      await loadSources()
      if (view?.id === item.id) setViewDetail(updated)
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to re-index source.',
        'error',
      )
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async () => {
    if (!del) return
    setDeleting(true)
    try {
      await knowledgeService.deleteSource(del.id)
      toast('Knowledge source deleted.', 'info')
      if (view?.id === del.id) {
        setView(null)
        setViewDetail(null)
      }
      setDel(null)
      notifyAutomationUpdated()
      await loadSources()
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to delete knowledge source.',
        'error',
      )
    } finally {
      setDeleting(false)
    }
  }

  const handleTestRetrieval = async (e?: React.FormEvent) => {
    e?.preventDefault()
    const trimmed = testQuery.trim()
    if (!trimmed) return
    setTestingRag(true)
    setRagError(null)
    try {
      const matches = await knowledgeService.retrieve(trimmed, 5)
      setRagMatches(matches)
    } catch (err) {
      setRagError(
        err instanceof Error ? err.message : 'Failed to test retrieval.',
      )
    } finally {
      setTestingRag(false)
    }
  }

  const matchesTab = (category: KnowledgeCategory, activeTab: LiveTab) => {
    if (activeTab === 'all') return true
    if (activeTab === 'business') return category === 'BUSINESS_INFO'
    if (activeTab === 'product')
      return category === 'PRODUCT_SERVICE' || category === 'PRICING'
    if (activeTab === 'faq') return category === 'FAQ'
    if (activeTab === 'document') return category === 'DOCUMENT'
    if (activeTab === 'text') return category === 'MANUAL_TEXT'
    if (activeTab === 'url') return category === 'WEBSITE_URL'
    return true
  }

  const counts = useMemo(
    () => ({
      all: sources.length,
      business: sources.filter((k) => k.category === 'BUSINESS_INFO').length,
      product: sources.filter(
        (k) => k.category === 'PRODUCT_SERVICE' || k.category === 'PRICING',
      ).length,
      faq: sources.filter((k) => k.category === 'FAQ').length,
      document: sources.filter((k) => k.category === 'DOCUMENT').length,
      text: sources.filter((k) => k.category === 'MANUAL_TEXT').length,
      url: sources.filter((k) => k.category === 'WEBSITE_URL').length,
    }),
    [sources],
  )

  const rows = useMemo(
    () =>
      sources
        .filter(
          (k) =>
            matchesTab(k.category, tab) &&
            (st === 'all' || k.indexingStatus === st) &&
            (!q ||
              `${k.title} ${k.contentText} ${k.fileName ?? ''} ${k.sourceUrl ?? ''}`
                .toLowerCase()
                .includes(q.toLowerCase())),
        )
        .sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)),
    [sources, tab, st, q],
  )

  const pg = usePagination(rows, 8, `${tab}|${st}|${q}`)

  const statusTone = summary.failedSources
    ? 'danger'
    : summary.pendingSources
      ? 'warning'
      : 'success'
  const statusLabel = summary.failedSources
    ? 'Attention'
    : summary.pendingSources
      ? 'Pending'
      : 'Ready'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Knowledge Base"
        text="Business information indexed into chunks so AI replies stay grounded in your real prices, policies and FAQs."
        actions={
          <div className="flex items-center gap-2">
            <Button
              icon={RefreshCw}
              loading={loading}
              onClick={() => void loadSources()}
            >
              Refresh
            </Button>
            <Button
              variant="primary"
              icon={Plus}
              onClick={() => setChooser(true)}
            >
              Add knowledge
            </Button>
          </div>
        }
      />

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {error}
          </span>
          <Button size="sm" onClick={() => void loadSources()}>
            Retry
          </Button>
        </div>
      )}

      <Card className="p-5">
        <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
          <div className="max-w-xs">
            <p className="flex items-center gap-2 font-display text-sm font-bold">
              <Sparkles className="h-4 w-4 text-brand" />
              How the knowledge base is used
            </p>
            <p className="mt-1 text-xs text-muted">
              Sources are split into searchable chunks in PostgreSQL so every
              automated reply cites matching business facts.
            </p>
          </div>
          <ol className="grid flex-1 gap-3 sm:grid-cols-4">
            {[
              [Upload, 'Add knowledge', 'FAQs, products, docs, URLs'],
              [Cpu, 'Chunk & Index', 'Deterministic 500-char chunks'],
              [Search, 'Retrieve', 'Best chunks ranked per query'],
              [BookOpen, 'AI replies', 'Grounded inbox & auto-replies'],
            ].map(([I, t, d], i) => {
              const Ic = I as typeof Upload
              return (
                <li key={t as string} className="flex gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                    <Ic className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-xs font-semibold">
                      {i + 1}. {t as string}
                    </span>
                    <span className="block text-xs text-muted">{d as string}</span>
                  </span>
                </li>
              )
            })}
          </ol>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Knowledge sources"
          value={summary.totalSources}
          icon={Database}
          hint="all categories"
        />
        <StatCard
          label="Indexed"
          value={`${summary.indexedSources}/${summary.totalSources}`}
          icon={CheckCircle2}
          tone="success"
          hint={`${summary.totalChunks} searchable chunks`}
        />
        <StatCard
          label="Last updated"
          value={summary.lastUpdatedAt ? timeAgo(summary.lastUpdatedAt) : '—'}
          icon={RefreshCw}
          tone="warning"
          hint="most recent change"
        />
        <StatCard
          label="Knowledge status"
          value={statusLabel}
          icon={summary.failedSources ? AlertTriangle : ClipboardList}
          tone={statusTone}
          hint={
            summary.failedSources
              ? `${summary.failedSources} source failed`
              : summary.pendingSources
                ? `${summary.pendingSources} pending`
                : 'all sources ready'
          }
        />
      </div>

      {/* Live RAG Retrieval Tester */}
      <Card className="p-4">
        <form
          onSubmit={(e) => void handleTestRetrieval(e)}
          className="flex flex-wrap items-center gap-3"
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Search className="h-4 w-4 text-brand" />
            Test Knowledge Retrieval
          </div>
          <div className="relative min-w-[220px] flex-1">
            <Input
              value={testQuery}
              onChange={(e) => setTestQuery(e.target.value)}
              placeholder="Ask a sample customer question (e.g. subscription price, refund policy)…"
              aria-label="Test knowledge retrieval query"
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            icon={Sparkles}
            loading={testingRag}
            disabled={!testQuery.trim()}
          >
            Test retrieval
          </Button>
          {ragMatches !== null && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              icon={X}
              onClick={() => {
                setRagMatches(null)
                setRagError(null)
              }}
            >
              Clear
            </Button>
          )}
        </form>
        {ragError && (
          <p role="alert" className="mt-3 text-xs text-danger">
            {ragError}
          </p>
        )}
        {ragMatches !== null && (
          <div className="mt-3 border-t border-line pt-3">
            {ragMatches.length === 0 ? (
              <p className="text-sm text-muted">
                No matching chunks found for “{testQuery}”. Add relevant FAQs or
                business info above.
              </p>
            ) : (
              <ul className="grid gap-2.5 md:grid-cols-2">
                {ragMatches.map((m) => (
                  <li
                    key={m.chunkId}
                    className="rounded-xl border border-line bg-subtle/40 p-3 text-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold">
                        {m.sourceTitle}
                      </span>
                      <Badge className="bg-success/10 text-success">
                        {Math.round(m.score * 100)}% match
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {KNOWLEDGE_CATEGORY_LABELS[m.category]} · Chunk #
                      {m.chunkIndex + 1}
                    </p>
                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-ink">
                      {m.excerpt}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Card>

      <div>
        <Tabs
          className="mb-4"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'all', label: `All (${counts.all})` },
            { id: 'business', label: `Business info (${counts.business})` },
            { id: 'product', label: `Products & pricing (${counts.product})` },
            { id: 'faq', label: `FAQs (${counts.faq})` },
            { id: 'document', label: `Documents (${counts.document})` },
            { id: 'text', label: `Notes (${counts.text})` },
            { id: 'url', label: `URLs (${counts.url})` },
          ]}
        />
        <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              className="!pl-9"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search knowledge…"
              aria-label="Search knowledge"
            />
          </div>
          <Select
            className="w-auto"
            value={st}
            onChange={(e) => setSt(e.target.value as KnowledgeIndexStatus | 'all')}
            aria-label="Indexing status"
          >
            <option value="all">All statuses</option>
            <option value="INDEXED">Indexed</option>
            <option value="PROCESSING">Processing</option>
            <option value="PENDING">Pending</option>
            <option value="FAILED">Failed</option>
          </Select>
        </Card>
        <Card className="overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted">
              <Loader2 className="h-5 w-5 animate-spin text-brand" />
              Loading knowledge sources…
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No knowledge found"
              text={
                sources.length
                  ? 'Nothing matches your filters.'
                  : 'Add your first source so the AI can answer from real business information.'
              }
              action={
                <Button
                  variant="primary"
                  icon={Plus}
                  onClick={() => setChooser(true)}
                >
                  Add knowledge
                </Button>
              }
            />
          ) : (
            <>
              <div className="hidden grid-cols-[1fr_160px_120px_90px_110px_170px] gap-4 border-b border-line bg-subtle/50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted xl:grid">
                <span>Title</span>
                <span>Category</span>
                <span>Status</span>
                <span>Chunks</span>
                <span>Updated</span>
                <span className="text-right">Actions</span>
              </div>
              <ul className="divide-y divide-line">
                {pg.slice.map((k) => {
                  const I = liveCategoryIcon[k.category]
                  return (
                    <li
                      key={k.id}
                      className="grid items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-subtle/50 xl:grid-cols-[1fr_160px_120px_90px_110px_170px]"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-subtle text-muted">
                          <I className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => void openDetail(k)}
                            className="flex items-center gap-2 truncate text-left text-sm font-semibold hover:text-brand"
                          >
                            <span className="truncate">{k.title}</span>
                            {!k.isActive && (
                              <Badge className="bg-subtle py-0 text-[10px] text-muted">
                                Inactive
                              </Badge>
                            )}
                          </button>
                          <p className="line-clamp-1 text-xs text-muted">
                            {k.fileName
                              ? `${k.fileName} · ${fmtBytes(k.fileSizeBytes)}`
                              : k.sourceUrl
                                ? k.sourceUrl
                                : k.contentText}
                          </p>
                          {k.indexingStatus === 'FAILED' && k.errorMessage && (
                            <p className="mt-0.5 text-xs text-danger">
                              {k.errorMessage}
                            </p>
                          )}
                        </div>
                      </div>
                      <span className="text-sm text-muted">
                        {KNOWLEDGE_CATEGORY_LABELS[k.category]}
                      </span>
                      <span>
                        <LiveStatusPill s={k.indexingStatus} />
                      </span>
                      <span className="text-sm text-muted">
                        {k.chunksCount}
                      </span>
                      <span className="text-sm text-muted">
                        {timeAgo(k.updatedAt)}
                      </span>
                      <div className="flex items-center gap-0.5 xl:justify-end">
                        <IconButton
                          icon={Eye}
                          label="Inspect chunks"
                          onClick={() => void openDetail(k)}
                        />
                        {k.category !== 'DOCUMENT' && (
                          <IconButton
                            icon={Pencil}
                            label="Edit"
                            onClick={() =>
                              setForm({
                                category: k.category as LiveFormCategory,
                                editing: k,
                              })
                            }
                          />
                        )}
                        <IconButton
                          icon={RefreshCw}
                          label="Re-index"
                          disabled={busyId === k.id}
                          onClick={() => void handleReindex(k)}
                        />
                        <IconButton
                          icon={Trash2}
                          label="Delete"
                          className="hover:text-danger"
                          onClick={() => setDel(k)}
                        />
                      </div>
                    </li>
                  )
                })}
              </ul>
              <Pagination {...pg} onChange={pg.setPage} />
            </>
          )}
        </Card>
      </div>

      {/* Chooser */}
      <Modal
        open={chooser}
        onClose={() => setChooser(false)}
        wide
        title="Add knowledge"
        description="Choose the kind of information to index into your Knowledge Base."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {liveAddOptions.map((o) => (
            <button
              key={o.id}
              onClick={() => {
                setChooser(false)
                if (o.id === 'DOCUMENT') setUpload(true)
                else setForm({ category: o.id, editing: null })
              }}
              className="flex items-start gap-3 rounded-xl border border-line p-4 text-left transition-colors hover:border-brand hover:bg-brand-soft/40"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                <o.icon className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-semibold">{o.label}</span>
                <span className="block text-xs text-muted">{o.desc}</span>
              </span>
            </button>
          ))}
        </div>
      </Modal>

      <LiveKnowledgeFormModal
        state={form}
        onClose={() => setForm(null)}
        onSaved={async (saved, isEdit) => {
          setForm(null)
          toast(
            isEdit
              ? `Updated “${saved.title}” (${saved.chunksCount} chunks).`
              : `Added “${saved.title}” (${saved.chunksCount} chunks indexed).`,
          )
          notifyAutomationUpdated()
          await loadSources()
        }}
      />

      <LiveUploadModal
        open={upload}
        onClose={() => setUpload(false)}
        onUploaded={async (count) => {
          setUpload(false)
          toast(
            `${count} document${count > 1 ? 's' : ''} uploaded and indexed.`,
          )
          notifyAutomationUpdated()
          await loadSources()
        }}
      />

      <Drawer
        open={!!view}
        onClose={() => {
          setView(null)
          setViewDetail(null)
        }}
        title={view?.title ?? ''}
        description={view ? KNOWLEDGE_CATEGORY_LABELS[view.category] : ''}
        footer={
          view && (
            <>
              {view.category !== 'DOCUMENT' && (
                <Button
                  icon={Pencil}
                  onClick={() => {
                    setForm({
                      category: view.category as LiveFormCategory,
                      editing: view,
                    })
                    setView(null)
                  }}
                >
                  Edit
                </Button>
              )}
              <Button
                icon={RefreshCw}
                loading={busyId === view.id}
                onClick={() => void handleReindex(view)}
              >
                Re-index
              </Button>
            </>
          )
        }
      >
        {view && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <LiveStatusPill s={viewDetail?.indexingStatus ?? view.indexingStatus} />
              {!view.isActive && (
                <Badge className="bg-subtle text-muted">Inactive</Badge>
              )}
              <span className="text-xs text-muted">
                Updated {fmtDateTime(viewDetail?.updatedAt ?? view.updatedAt)}
              </span>
            </div>
            {(viewDetail?.errorMessage ?? view.errorMessage) && (
              <p
                role="alert"
                className="rounded-lg bg-danger/10 p-3 text-sm text-danger"
              >
                {viewDetail?.errorMessage ?? view.errorMessage}
              </p>
            )}
            {view.sourceUrl && (
              <div className="rounded-lg border border-line p-3 text-xs">
                <p className="font-semibold text-muted">Source URL</p>
                <a
                  href={view.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 block break-all text-brand hover:underline"
                >
                  {view.sourceUrl}
                </a>
              </div>
            )}
            <div>
              <p className="mb-1 text-xs font-semibold">Content</p>
              <p className="whitespace-pre-wrap rounded-lg bg-subtle p-3 text-sm leading-relaxed">
                {view.contentText}
              </p>
            </div>
            <dl className="divide-y divide-line rounded-xl border border-line text-sm">
              {view.fileName && (
                <div className="flex justify-between gap-4 p-3">
                  <dt className="text-muted">File</dt>
                  <dd className="text-right">
                    {view.fileName} · {fmtBytes(view.fileSizeBytes)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between p-3">
                <dt className="text-muted">Indexed chunks</dt>
                <dd>{viewDetail?.chunksCount ?? view.chunksCount}</dd>
              </div>
              {view.indexedAt && (
                <div className="flex justify-between p-3">
                  <dt className="text-muted">Last indexed</dt>
                  <dd>{fmtDateTime(view.indexedAt)}</dd>
                </div>
              )}
            </dl>

            <div>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                <Layers className="h-3.5 w-3.5" />
                Stored Chunks
              </p>
              {detailLoading ? (
                <div className="flex items-center gap-2 rounded-lg bg-subtle p-3 text-xs text-muted">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading chunks…
                </div>
              ) : viewDetail?.chunks?.length ? (
                <ul className="space-y-2">
                  {viewDetail.chunks.map((c) => (
                    <li
                      key={c.id}
                      className="rounded-lg border border-line p-3 text-xs"
                    >
                      <div className="mb-1 flex items-center justify-between text-muted">
                        <span className="font-semibold">
                          Chunk #{c.chunkIndex + 1}
                        </span>
                        <span>~{c.tokenCount} tokens</span>
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed text-ink">
                        {c.chunkText}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-lg bg-subtle p-3 text-xs text-muted">
                  No chunks generated yet. Click Re-index to generate chunks.
                </p>
              )}
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={!!del}
        onClose={() => {
          if (!deleting) setDel(null)
        }}
        danger
        title="Delete this knowledge source?"
        confirmLabel={deleting ? 'Deleting…' : 'Delete'}
        text={`“${del?.title}” and all its indexed chunks will be permanently removed.`}
        onConfirm={() => void handleDelete()}
      />
    </div>
  )
}

function LiveKnowledgeFormModal({
  state,
  onClose,
  onSaved,
}: {
  state: { category: LiveFormCategory; editing: KnowledgeSourceDto | null } | null
  onClose: () => void
  onSaved: (saved: KnowledgeSourceDetailDto, isEdit: boolean) => Promise<void>
}) {
  const { toast } = useApp()
  const [title, setTitle] = useState('')
  const [contentText, setContentText] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')
  const [price, setPrice] = useState('')
  const [availability, setAvailability] = useState('')
  const [features, setFeatures] = useState('')
  const [faqCategory, setFaqCategory] = useState('General')
  const [isActive, setIsActive] = useState(true)
  const [err, setErr] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!state) return
    const e = state.editing
    const meta = (e?.metadata ?? {}) as Record<string, unknown>
    setErr({})
    setTitle(e?.title ?? '')
    setContentText(e?.contentText ?? '')
    setSourceUrl(e?.sourceUrl ?? '')
    setPrice(typeof meta.price === 'string' ? meta.price : '')
    setAvailability(
      typeof meta.availability === 'string' ? meta.availability : '',
    )
    setFeatures(typeof meta.features === 'string' ? meta.features : '')
    setFaqCategory(
      typeof meta.faqCategory === 'string' ? meta.faqCategory : 'General',
    )
    setIsActive(e?.isActive ?? true)
  }, [state])

  if (!state) return null
  const { category, editing } = state
  const isProductOrPricing =
    category === 'PRODUCT_SERVICE' || category === 'PRICING'

  const labelMap: Record<LiveFormCategory, [string, string]> = {
    BUSINESS_INFO: ['Section', 'Business information'],
    PRODUCT_SERVICE: ['Product or service name', 'Product / service'],
    PRICING: ['Plan or rate name', 'Pricing information'],
    FAQ: ['Question', 'FAQ'],
    MANUAL_TEXT: ['Title', 'Manual text note'],
    WEBSITE_URL: ['Reference title', 'Website URL reference'],
  }
  const [titleLabel, heading] = labelMap[category]

  const submit = async () => {
    const nextErr: Record<string, string> = {}
    if (title.trim().length < 2) nextErr.title = `${titleLabel} is required.`
    if (contentText.trim().length < 5)
      nextErr.contentText = 'Add content text so the AI has facts to retrieve.'
    if (category === 'WEBSITE_URL') {
      const trimmedUrl = sourceUrl.trim()
      if (!/^https?:\/\/.+/i.test(trimmedUrl)) {
        nextErr.sourceUrl = 'Enter a valid URL starting with http:// or https://.'
      }
    }
    setErr(nextErr)
    if (Object.keys(nextErr).length > 0) return

    // Include structured price/availability in contentText if not already present so RAG search finds them.
    let finalContent = contentText.trim()
    if (isProductOrPricing) {
      const extras: string[] = []
      if (price.trim() && !finalContent.toLowerCase().includes(price.trim().toLowerCase())) {
        extras.push(`Price: ${price.trim()}`)
      }
      if (
        availability.trim() &&
        !finalContent.toLowerCase().includes(availability.trim().toLowerCase())
      ) {
        extras.push(`Availability: ${availability.trim()}`)
      }
      if (
        features.trim() &&
        !finalContent.toLowerCase().includes(features.trim().toLowerCase())
      ) {
        extras.push(`Features: ${features.trim()}`)
      }
      if (extras.length > 0) {
        finalContent = `${finalContent}\n\n${extras.join('\n')}`
      }
    }

    const metadata: Record<string, unknown> | null = isProductOrPricing
      ? {
          ...(price.trim() ? { price: price.trim() } : {}),
          ...(availability.trim() ? { availability: availability.trim() } : {}),
          ...(features.trim() ? { features: features.trim() } : {}),
        }
      : category === 'FAQ'
        ? { faqCategory }
        : null

    setSaving(true)
    try {
      let saved: KnowledgeSourceDetailDto
      if (editing) {
        saved = await knowledgeService.updateSource(editing.id, {
          category,
          title: title.trim(),
          contentText: finalContent,
          ...(category === 'WEBSITE_URL' ? { sourceUrl: sourceUrl.trim() } : {}),
          metadata,
          isActive,
          autoIndex: true,
        })
      } else {
        const payload: CreateKnowledgeSourcePayload = {
          category,
          title: title.trim(),
          contentText: finalContent,
          ...(category === 'WEBSITE_URL' ? { sourceUrl: sourceUrl.trim() } : {}),
          metadata,
          isActive,
          autoIndex: true,
        }
        saved = await knowledgeService.createSource(payload)
      }
      await onSaved(saved, Boolean(editing))
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Failed to save knowledge.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      wide
      onClose={() => {
        if (!saving) onClose()
      }}
      title={`${editing ? 'Edit' : 'Add'} ${heading.toLowerCase()}`}
      description="Saved content is automatically chunked and indexed for AI retrieval."
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" loading={saving} onClick={() => void submit()}>
            {editing ? 'Save & re-index' : 'Add & index'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {category === 'BUSINESS_INFO' ? (
          <Field label="Section">
            <Select
              value={sections.includes(title) ? title : 'Other'}
              onChange={(e) => {
                setTitle(e.target.value === 'Other' ? '' : e.target.value)
                setErr((prev) => ({ ...prev, title: '' }))
              }}
            >
              {sections.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
            {!sections.slice(0, -1).includes(title) && (
              <Input
                className="mt-2"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value)
                  setErr((prev) => ({ ...prev, title: '' }))
                }}
                placeholder="Custom section name"
                aria-label="Custom section"
              />
            )}
            {err.title && (
              <span role="alert" className="mt-1 block text-xs text-danger">
                {err.title}
              </span>
            )}
          </Field>
        ) : (
          <Field label={titleLabel}>
            <Input
              value={title}
              onChange={(e) => {
                setTitle(e.target.value)
                setErr((prev) => ({ ...prev, title: '' }))
              }}
              placeholder={
                category === 'FAQ'
                  ? 'How do I cancel my subscription?'
                  : category === 'PRODUCT_SERVICE'
                    ? 'Premium Digital Subscription'
                    : category === 'PRICING'
                      ? 'Annual Newsroom Pass'
                      : category === 'WEBSITE_URL'
                        ? 'Subscription FAQ page'
                        : 'Newsroom editorial guidelines'
              }
            />
            {err.title && (
              <span role="alert" className="mt-1 block text-xs text-danger">
                {err.title}
              </span>
            )}
          </Field>
        )}

        {category === 'WEBSITE_URL' && (
          <Field
            label="Website URL"
            hint="Must start with http:// or https://. Automated page crawling arrives in a later phase."
          >
            <Input
              value={sourceUrl}
              onChange={(e) => {
                setSourceUrl(e.target.value)
                setErr((prev) => ({ ...prev, sourceUrl: '' }))
              }}
              placeholder="https://yourwebsite.com/faq"
            />
            {err.sourceUrl && (
              <span role="alert" className="mt-1 block text-xs text-danger">
                {err.sourceUrl}
              </span>
            )}
          </Field>
        )}

        <Field
          label={
            category === 'FAQ'
              ? 'Answer'
              : category === 'WEBSITE_URL'
                ? 'Reference text from page'
                : 'Content'
          }
          hint={`${contentText.length} characters`}
        >
          <Textarea
            rows={category === 'MANUAL_TEXT' ? 7 : 5}
            value={contentText}
            onChange={(e) => {
              setContentText(e.target.value)
              setErr((prev) => ({ ...prev, contentText: '' }))
            }}
            placeholder={
              category === 'WEBSITE_URL'
                ? 'Paste the key facts or FAQ text from the webpage so AI retrieval can match against it immediately.'
                : 'Write clear, factual sentences that customers might ask about.'
            }
          />
          {err.contentText && (
            <span role="alert" className="mt-1 block text-xs text-danger">
              {err.contentText}
            </span>
          )}
        </Field>

        {category === 'FAQ' && (
          <Field label="FAQ Category">
            <Select
              value={faqCategory}
              onChange={(e) => setFaqCategory(e.target.value)}
            >
              {['General', 'Billing', 'Newsroom', 'Advertising', 'Careers'].map(
                (c) => (
                  <option key={c}>{c}</option>
                ),
              )}
            </Select>
          </Field>
        )}

        {isProductOrPricing && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Price">
                <Input
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="৳299/month"
                />
              </Field>
              <Field label="Availability">
                <Input
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value)}
                  placeholder="Available nationwide"
                />
              </Field>
            </div>
            <Field label="Features">
              <Input
                value={features}
                onChange={(e) => setFeatures(e.target.value)}
                placeholder="Ad-free, weekly newsletter, archive access"
              />
            </Field>
          </>
        )}

        <div className="flex items-center justify-between rounded-xl border border-line p-3">
          <div>
            <p className="text-sm font-medium">Active for AI retrieval</p>
            <p className="text-xs text-muted">
              Turn off to pause this source without deleting it.
            </p>
          </div>
          <Toggle
            label="Active for AI retrieval"
            checked={isActive}
            onChange={setIsActive}
          />
        </div>
      </div>
    </Modal>
  )
}

function LiveUploadModal({
  open,
  onClose,
  onUploaded,
}: {
  open: boolean
  onClose: () => void
  onUploaded: (count: number) => Promise<void>
}) {
  const { toast } = useApp()
  const [files, setFiles] = useState<File[]>([])
  const [err, setErr] = useState('')
  const [drag, setDrag] = useState(false)
  const [uploading, setUploading] = useState(false)

  useEffect(() => {
    if (open) {
      setFiles([])
      setErr('')
      setUploading(false)
    }
  }, [open])

  const take = (list: FileList | null) => {
    if (!list) return
    const ok: File[] = []
    let e = ''
    for (const f of Array.from(list)) {
      const ext = f.name.split('.').pop()?.toLowerCase()
      if (!['pdf', 'docx', 'txt', 'md'].includes(ext ?? ''))
        e = `“${f.name}” isn’t supported. Use TXT, MD, PDF or DOCX.`
      else if (f.size > 10 * 1024 * 1024)
        e = `“${f.name}” is larger than 10 MB.`
      else ok.push(f)
    }
    setErr(e)
    setFiles((s) => [...s, ...ok].slice(0, 5))
  }

  const submit = async () => {
    if (!files.length) return
    setErr('')
    setUploading(true)
    try {
      let createdCount = 0
      for (const f of files) {
        await knowledgeService.uploadDocument(f)
        createdCount += 1
      }
      await onUploaded(createdCount)
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Document upload failed.'
      toast(msg, 'error')
      setErr(msg)
    } finally {
      setUploading(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!uploading) onClose()
      }}
      title="Upload documents"
      description="TXT, MD, PDF or DOCX · auto-extracted, chunked & vector-indexed · max 10 MB each"
      footer={
        <>
          <Button onClick={onClose} disabled={uploading}>
            Cancel
          </Button>
          <Button
            variant="primary"
            icon={Upload}
            loading={uploading}
            disabled={!files.length}
            onClick={() => void submit()}
          >
            Upload {files.length || ''} file{files.length === 1 ? '' : 's'}
          </Button>
        </>
      }
    >
      <label
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          take(e.dataTransfer.files)
        }}
        className={cn(
          'flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors focus-within:ring-2 focus-within:ring-brand',
          drag ? 'border-brand bg-brand-soft' : 'border-line hover:border-brand',
        )}
      >
        <FileUp className="h-8 w-8 text-brand" />
        <span className="text-sm font-semibold">
          Drop files here or click to browse
        </span>
        <span className="text-xs text-muted">
          Text is automatically extracted from PDF, DOCX, TXT & MD and embedded
          for Gemini Hybrid RAG.
        </span>
        <input
          type="file"
          multiple
          accept=".pdf,.docx,.txt,.md"
          className="sr-only"
          onChange={(e) => {
            take(e.target.files)
            e.target.value = ''
          }}
        />
      </label>

      {files.length > 0 && (
        <ul className="mt-4 space-y-2">
          {files.map((f, i) => (
            <li
              key={f.name + i}
              className="flex items-center gap-3 rounded-lg border border-line p-2.5 text-sm"
            >
              <FileText className="h-4 w-4 text-muted" />
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="text-xs text-muted">{fmtBytes(f.size)}</span>
              <button
                aria-label={`Remove ${f.name}`}
                onClick={() => setFiles((s) => s.filter((_, j) => j !== i))}
                className="text-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {err && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {err}
        </p>
      )}
    </Modal>
  )
}

/* ========================================================================== */
/*                              MOCK DEMO MODE                                */
/* ========================================================================== */

type Tab = 'all' | KCategory
type FormKind = 'business' | 'product' | 'faq' | 'text'
const catIcon: Record<KCategory, typeof Building2> = {
  business: Building2,
  product: Package,
  faq: HelpCircle,
  document: FileText,
  text: StickyNote,
}
const addOptions: {
  id: FormKind | 'document' | 'url'
  label: string
  desc: string
  icon: typeof Building2
  kind?: FormKind
  preset?: string
}[] = [
  { id: 'text', label: 'Manual text entry', desc: 'Paste notes, guidelines or any free text.', icon: StickyNote },
  { id: 'faq', label: 'FAQ', desc: 'A question and its approved answer.', icon: HelpCircle },
  { id: 'product', label: 'Product information', desc: 'Name, description, price and availability.', icon: Package },
  { id: 'business', label: 'Business information', desc: 'About, contact, address, hours, policies.', icon: Building2 },
  { id: 'document', label: 'Document upload', desc: 'PDF, DOCX or TXT files up to 10 MB.', icon: FileUp },
  { id: 'url', label: 'Website URL', desc: 'Crawl a page automatically. Coming soon.', icon: Globe },
]

function StatusPill({ s }: { s: IndexStatus }) {
  const m = indexMeta[s]
  return (
    <Badge className={m.cls}>
      {s === 'processing' ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <span className="h-1.5 w-1.5 rounded-full bg-current" />
      )}
      {m.label}
    </Badge>
  )
}

function MockKnowledge() {
  const { knowledge, setKnowledge, conversations, toast } = useApp()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>('all')
  const [q, setQ] = useState('')
  const [st, setSt] = useState<IndexStatus | 'all'>('all')
  const [chooser, setChooser] = useState(false)
  const [form, setForm] = useState<{ kind: FormKind; editing: KnowledgeItem | null } | null>(null)
  const [upload, setUpload] = useState(false)
  const [urlModal, setUrlModal] = useState(false)
  const [view, setView] = useState<KnowledgeItem | null>(null)
  const [del, setDel] = useState<KnowledgeItem | null>(null)
  const timers = useRef<number[]>([])

  useEffect(() => {
    if (params.get('new')) {
      setChooser(true)
      setParams({}, { replace: true })
    }
  }, [params, setParams])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const patch = (id: string, p: Partial<KnowledgeItem>) =>
    setKnowledge((s) => s.map((k) => (k.id === id ? { ...k, ...p } : k)))
  const index = (id: string, delay = 2000) => {
    patch(id, { status: 'processing', error: undefined })
    timers.current.push(
      window.setTimeout(
        () => patch(id, { status: 'indexed', updatedAt: new Date().toISOString() }),
        delay,
      ),
    )
  }

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: knowledge.length }
    knowledge.forEach((k) => {
      c[k.category] = (c[k.category] ?? 0) + 1
    })
    return c
  }, [knowledge])
  const rows = useMemo(
    () =>
      knowledge
        .filter(
          (k) =>
            (tab === 'all' || k.category === tab) &&
            (st === 'all' || k.status === st) &&
            (!q || `${k.title} ${k.content}`.toLowerCase().includes(q.toLowerCase())),
        )
        .sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)),
    [knowledge, tab, st, q],
  )
  const pg = usePagination(rows, 8, `${tab}|${st}|${q}`)
  const usage = useMemo(() => {
    const u: Record<string, number> = {}
    buildLogs(conversations).forEach((l) =>
      l.sources.forEach((s) => {
        u[s] = (u[s] ?? 0) + 1
      }),
    )
    return u
  }, [conversations])

  const indexed = knowledge.filter((k) => k.status === 'indexed').length
  const busy = knowledge.filter((k) => k.status === 'processing' || k.status === 'pending').length
  const failed = knowledge.filter((k) => k.status === 'failed').length
  const last = knowledge.reduce((m, k) => Math.max(m, +new Date(k.updatedAt)), 0)

  const saveItem = (item: KnowledgeItem) => {
    const exists = knowledge.some((k) => k.id === item.id)
    setKnowledge((s) =>
      exists ? s.map((k) => (k.id === item.id ? item : k)) : [item, ...s],
    )
    setForm(null)
    index(item.id, 1800)
    toast(exists ? 'Knowledge updated. Re-indexing…' : 'Knowledge added. Indexing…')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Knowledge Base"
        text="The business information Gemini uses to answer customers accurately."
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setChooser(true)}>
            Add knowledge
          </Button>
        }
      />

      <Card className="p-5">
        <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
          <div className="max-w-xs">
            <p className="flex items-center gap-2 font-display text-sm font-bold">
              <Sparkles className="h-4 w-4 text-brand" />
              How the knowledge base is used
            </p>
            <p className="mt-1 text-xs text-muted">
              Every AI reply is grounded in the sources below, so answers match your
              real prices, policies and hours.
            </p>
          </div>
          <ol className="grid flex-1 gap-3 sm:grid-cols-4">
            {[
              [Upload, 'Add knowledge', 'Text, FAQs, products and documents'],
              [Cpu, 'Index', 'Content is split and prepared for search'],
              [Search, 'Retrieve', 'Best matches found for each question'],
              [BookOpen, 'Gemini replies', 'Reply written using only those sources'],
            ].map(([I, t, d], i) => {
              const Ic = I as typeof Upload
              return (
                <li key={t as string} className="flex gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                    <Ic className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-xs font-semibold">
                      {i + 1}. {t as string}
                    </span>
                    <span className="block text-xs text-muted">{d as string}</span>
                  </span>
                </li>
              )
            })}
          </ol>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Knowledge sources" value={knowledge.length} icon={Database} hint="all categories" />
        <StatCard label="Indexed" value={`${indexed}/${knowledge.length}`} icon={CheckCircle2} tone="success" hint="ready for AI replies" />
        <StatCard label="Last updated" value={last ? timeAgo(new Date(last).toISOString()) : '—'} icon={RefreshCw} tone="warning" hint="most recent change" />
        <StatCard label="Knowledge status" value={failed ? 'Attention' : busy ? 'Indexing' : 'Ready'} icon={failed ? AlertTriangle : ClipboardList} tone={failed ? 'danger' : busy ? 'warning' : 'success'} hint={failed ? `${failed} source failed` : busy ? `${busy} in progress` : 'all sources indexed'} />
      </div>

      <div>
        <Tabs className="mb-4" value={tab} onChange={setTab} tabs={[{ id: 'all', label: `All (${counts.all})` }, { id: 'business', label: `Business info (${counts.business ?? 0})` }, { id: 'product', label: `Products & services (${counts.product ?? 0})` }, { id: 'faq', label: `FAQs (${counts.faq ?? 0})` }, { id: 'document', label: `Documents (${counts.document ?? 0})` }, { id: 'text', label: `Notes (${counts.text ?? 0})` }]} />
        <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
          <div className="relative min-w-[200px] flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" /><Input className="!pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search knowledge…" aria-label="Search knowledge" /></div>
          <Select className="w-auto" value={st} onChange={(e) => setSt(e.target.value as IndexStatus | 'all')} aria-label="Indexing status"><option value="all">All statuses</option><option value="indexed">Indexed</option><option value="processing">Processing</option><option value="pending">Pending</option><option value="failed">Failed</option></Select>
        </Card>
        <Card className="overflow-hidden">
          {rows.length === 0 ? <EmptyState icon={BookOpen} title="No knowledge found" text={knowledge.length ? 'Nothing matches your filters.' : 'Add your first source so the AI can answer from real business information.'} action={<Button variant="primary" icon={Plus} onClick={() => setChooser(true)}>Add knowledge</Button>} /> : (<>
            <div className="hidden grid-cols-[1fr_150px_120px_110px_170px] gap-4 border-b border-line bg-subtle/50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted xl:grid"><span>Title</span><span>Category</span><span>Status</span><span>Updated</span><span className="text-right">Actions</span></div>
            <ul className="divide-y divide-line">
              {pg.slice.map((k) => { const I = catIcon[k.category]; return (
                <li key={k.id} className="grid items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-subtle/50 xl:grid-cols-[1fr_150px_120px_110px_170px]">
                  <div className="flex min-w-0 items-start gap-3"><span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-subtle text-muted"><I className="h-4 w-4" /></span>
                    <div className="min-w-0"><p className="truncate text-sm font-semibold">{k.title}</p><p className="line-clamp-1 text-xs text-muted">{k.fileType ? `${k.fileType} · ${k.fileSize}` : k.content}</p>{k.status === 'failed' && k.error && <p className="mt-0.5 text-xs text-danger">{k.error}</p>}</div></div>
                  <span className="text-sm text-muted">{kCategoryMeta[k.category]}</span>
                  <span><StatusPill s={k.status} /></span>
                  <span className="text-sm text-muted">{timeAgo(k.updatedAt)}</span>
                  <div className="flex items-center gap-0.5 xl:justify-end">
                    <IconButton icon={Eye} label="View details" onClick={() => setView(k)} />
                    {k.category !== 'document' && <IconButton icon={Pencil} label="Edit" onClick={() => setForm({ kind: k.category as FormKind, editing: k })} />}
                    <IconButton icon={RefreshCw} label="Re-index" disabled={k.status === 'processing'} onClick={() => { index(k.id, 2200); toast(`Re-indexing “${k.title}”…`, 'info') }} />
                    <IconButton icon={Trash2} label="Delete" className="hover:text-danger" onClick={() => setDel(k)} />
                  </div>
                </li>) })}
            </ul>
            <Pagination {...pg} onChange={pg.setPage} />
          </>)}
        </Card>
      </div>

      <Modal open={chooser} onClose={() => setChooser(false)} wide title="Add knowledge" description="Choose the kind of information to teach the AI.">
        <div className="grid gap-3 sm:grid-cols-2">
          {addOptions.map((o) => (
            <button key={o.id} onClick={() => { setChooser(false); if (o.id === 'document') setUpload(true); else if (o.id === 'url') setUrlModal(true); else setForm({ kind: o.id as FormKind, editing: null }) }}
              className="flex items-start gap-3 rounded-xl border border-line p-4 text-left transition-colors hover:border-brand hover:bg-brand-soft/40">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"><o.icon className="h-5 w-5" /></span>
              <span><span className="block text-sm font-semibold">{o.label}{o.id === 'url' && <Badge className="ml-2 bg-subtle py-0 text-[10px] text-muted">Soon</Badge>}</span><span className="block text-xs text-muted">{o.desc}</span></span>
            </button>))}
        </div>
      </Modal>

      <KnowledgeForm state={form} onClose={() => setForm(null)} onSave={saveItem} />
      <UploadModal open={upload} onClose={() => setUpload(false)} onAdd={(items) => { setKnowledge((s) => [...items, ...s]); items.forEach((i) => { if (i.status === 'pending') { timers.current.push(window.setTimeout(() => patch(i.id, { status: 'processing' }), 700)); timers.current.push(window.setTimeout(() => patch(i.id, i.error ? { status: 'failed' } : { status: 'indexed', updatedAt: new Date().toISOString(), chunks: 6 }), 3200)) } }); setUpload(false); toast(`${items.length} document${items.length > 1 ? 's' : ''} uploaded. Processing…`) }} />
      <Modal open={urlModal} onClose={() => setUrlModal(false)} title="Add from website URL" description="Automatic crawling is planned for a later release."
        footer={<><Button onClick={() => setUrlModal(false)}>Close</Button><Button variant="primary" onClick={() => { setUrlModal(false); toast('We’ll let you know when website import is available.', 'info') }}>Notify me</Button></>}>
        <Field label="Page URL"><Input disabled placeholder="https://yourwebsite.com/faq" /></Field>
        <p className="mt-3 rounded-lg bg-subtle p-3 text-xs text-muted">For now, copy the page content into a manual text entry or upload it as a document.</p>
      </Modal>

      <Drawer open={!!view} onClose={() => setView(null)} title={view?.title ?? ''} description={view ? kCategoryMeta[view.category] : ''}
        footer={view && <>{view.category !== 'document' && <Button icon={Pencil} onClick={() => { setForm({ kind: view.category as FormKind, editing: view }); setView(null) }}>Edit</Button>}<Button icon={RefreshCw} onClick={() => { index(view.id, 2200); setView(null); toast('Re-indexing…', 'info') }}>Re-index</Button></>}>
        {view && <div className="space-y-4">
          <div className="flex items-center gap-2"><StatusPill s={view.status} /><span className="text-xs text-muted">Updated {fmtDateTime(view.updatedAt)}</span></div>
          {view.error && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger">{view.error}</p>}
          <div><p className="mb-1 text-xs font-semibold">Content</p><p className="whitespace-pre-wrap rounded-lg bg-subtle p-3 text-sm leading-relaxed">{view.content}</p></div>
          {view.extra && <dl className="divide-y divide-line rounded-xl border border-line text-sm">{Object.entries(view.extra).filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-4 p-3"><dt className="capitalize text-muted">{k === 'faqCategory' ? 'FAQ category' : k}</dt><dd className="text-right">{v}</dd></div>)}</dl>}
          <dl className="divide-y divide-line rounded-xl border border-line text-sm">
            {view.fileType && <div className="flex justify-between p-3"><dt className="text-muted">File</dt><dd>{view.fileType} · {view.fileSize}</dd></div>}
            {view.chunks !== undefined && <div className="flex justify-between p-3"><dt className="text-muted">Indexed chunks</dt><dd>{view.chunks}</dd></div>}
            <div className="flex justify-between p-3"><dt className="text-muted">Used in AI replies</dt><dd>{usage[view.title] ?? 0} times</dd></div>
          </dl>
        </div>}
      </Drawer>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} danger title="Delete this knowledge?" confirmLabel="Delete" text={`“${del?.title}” will no longer be used in AI replies.`}
        onConfirm={() => { setKnowledge((s) => s.filter((k) => k.id !== del!.id)); toast('Knowledge deleted.', 'info') }} />
    </div>
  )
}

function KnowledgeForm({ state, onClose, onSave }: { state: { kind: FormKind; editing: KnowledgeItem | null } | null; onClose: () => void; onSave: (k: KnowledgeItem) => void }) {
  const blank = { title: '', content: '', price: '', availability: '', features: '', faqs: '', faqCategory: 'General' }
  const [f, setF] = useState(blank)
  const [err, setErr] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!state) return
    const e = state.editing
    setErr({})
    setF(e ? { title: e.title, content: e.content, price: e.extra?.price ?? '', availability: e.extra?.availability ?? '', features: e.extra?.features ?? '', faqs: e.extra?.faqs ?? '', faqCategory: e.extra?.faqCategory ?? 'General' } : blank)
  }, [state]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!state) return null
  const { kind, editing } = state
  const set = (k: keyof typeof blank, v: string) => { setF((s) => ({ ...s, [k]: v })); setErr((e) => ({ ...e, [k]: '' })) }
  const titles = { business: ['Section', 'Business information'], product: ['Product or service name', 'Product / pricing information'], faq: ['Question', 'FAQ'], text: ['Title', 'Manual text'] }[kind]
  const submit = () => {
    const e: Record<string, string> = {}
    if (f.title.trim().length < 3) e.title = `${titles[0]} is required.`
    if (f.content.trim().length < 10) e.content = 'Add at least a sentence so the AI has something to use.'
    setErr(e); if (Object.keys(e).length) return
    onSave({ id: editing?.id ?? uid(), category: kind, title: f.title.trim(), content: f.content.trim(), updatedAt: new Date().toISOString(), status: 'pending',
      extra: kind === 'product' ? { price: f.price, availability: f.availability, features: f.features, faqs: f.faqs } : kind === 'faq' ? { faqCategory: f.faqCategory } : undefined })
  }
  return (
    <Modal open wide onClose={onClose} title={`${editing ? 'Edit' : 'Add'} ${titles[1].toLowerCase()}`} description="Saved content is re-indexed so AI replies stay up to date."
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>{editing ? 'Save & re-index' : 'Add & index'}</Button></>}>
      <div className="space-y-4">
        {kind === 'business' ? (
          <Field label="Section"><Select value={sections.includes(f.title) ? f.title : 'Other'} onChange={(e) => set('title', e.target.value === 'Other' ? '' : e.target.value)}>{sections.map((s) => <option key={s}>{s}</option>)}</Select>
            {!sections.slice(0, -1).includes(f.title) && <Input className="mt-2" value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="Custom section name" aria-label="Custom section" />}{err.title && <span role="alert" className="mt-1 block text-xs text-danger">{err.title}</span>}</Field>
        ) : <Field label={titles[0]}><Input value={f.title} onChange={(e) => set('title', e.target.value)} placeholder={kind === 'faq' ? 'How do I cancel my subscription?' : kind === 'product' ? 'Premium Digital Subscription' : 'Newsroom style guide'} aria-invalid={!!err.title} />{err.title && <span role="alert" className="mt-1 block text-xs text-danger">{err.title}</span>}</Field>}
        <Field label={kind === 'faq' ? 'Answer' : kind === 'product' ? 'Description' : 'Content'} hint={`${f.content.length} characters`}><Textarea rows={kind === 'text' ? 8 : 5} value={f.content} onChange={(e) => set('content', e.target.value)} aria-invalid={!!err.content} />{err.content && <span role="alert" className="mt-1 block text-xs text-danger">{err.content}</span>}</Field>
        {kind === 'faq' && <Field label="Category"><Select value={f.faqCategory} onChange={(e) => set('faqCategory', e.target.value)}>{['General', 'Billing', 'Newsroom', 'Advertising', 'Careers'].map((c) => <option key={c}>{c}</option>)}</Select></Field>}
        {kind === 'product' && <>
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Price"><Input value={f.price} onChange={(e) => set('price', e.target.value)} placeholder="৳299/month" /></Field><Field label="Availability"><Input value={f.availability} onChange={(e) => set('availability', e.target.value)} placeholder="Available nationwide" /></Field></div>
          <Field label="Features"><Input value={f.features} onChange={(e) => set('features', e.target.value)} placeholder="Ad-free, weekly newsletter, archive access" /></Field>
          <label className="block"><span className="mb-1.5 flex items-center text-xs font-semibold">Product FAQs<InfoTip text="Common questions about this product. One per line." /></span><Textarea rows={3} value={f.faqs} onChange={(e) => set('faqs', e.target.value)} placeholder="Can I cancel anytime? Yes, from Account → Billing." /></label></>}
      </div>
    </Modal>
  )
}

function UploadModal({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (items: KnowledgeItem[]) => void }) {
  const [files, setFiles] = useState<File[]>([])
  const [err, setErr] = useState('')
  const [drag, setDrag] = useState(false)
  useEffect(() => { if (open) { setFiles([]); setErr('') } }, [open])
  const take = (list: FileList | null) => {
    if (!list) return
    const ok: File[] = []; let e = ''
    for (const f of Array.from(list)) {
      const ext = f.name.split('.').pop()?.toLowerCase()
      if (!['pdf', 'docx', 'txt'].includes(ext ?? '')) e = `“${f.name}” isn’t supported. Use PDF, DOCX or TXT.`
      else if (f.size > 10 * 1024 * 1024) e = `“${f.name}” is larger than 10 MB.`
      else ok.push(f)
    }
    setErr(e); setFiles((s) => [...s, ...ok].slice(0, 5))
  }
  const submit = () => onAdd(files.map((f) => ({
    id: uid(), category: 'document' as const, title: f.name, content: 'Text extracted from the uploaded file (demo).', updatedAt: new Date().toISOString(), status: 'pending' as const,
    fileType: f.name.split('.').pop()!.toUpperCase(), fileSize: f.size > 1048576 ? `${(f.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1024))} KB`, error: f.size === 0 ? 'The file is empty.' : undefined,
  })))
  return (
    <Modal open={open} onClose={onClose} title="Upload documents" description="PDF, DOCX or TXT · up to 10 MB each · max 5 files"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon={Upload} disabled={!files.length} onClick={submit}>Upload {files.length || ''} file{files.length === 1 ? '' : 's'}</Button></>}>
      <label onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files) }}
        className={cn('flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors focus-within:ring-2 focus-within:ring-brand', drag ? 'border-brand bg-brand-soft' : 'border-line hover:border-brand')}>
        <FileUp className="h-8 w-8 text-brand" /><span className="text-sm font-semibold">Drop files here or click to browse</span><span className="text-xs text-muted">Files are processed and indexed after upload.</span>
        <input type="file" multiple accept=".pdf,.docx,.txt" className="sr-only" onChange={(e) => { take(e.target.files); e.target.value = '' }} />
      </label>
      {err && <p role="alert" className="mt-3 text-sm text-danger">{err}</p>}
      {files.length > 0 && <ul className="mt-4 space-y-2">{files.map((f, i) => (
        <li key={f.name + i} className="flex items-center gap-3 rounded-lg border border-line p-2.5 text-sm"><FileText className="h-4 w-4 text-muted" /><span className="min-w-0 flex-1 truncate">{f.name}</span><span className="text-xs text-muted">{Math.max(1, Math.round(f.size / 1024))} KB</span>
          <button aria-label={`Remove ${f.name}`} onClick={() => setFiles((s) => s.filter((_, j) => j !== i))} className="text-muted hover:text-ink"><X className="h-4 w-4" /></button></li>))}</ul>}
    </Modal>
  )
}
