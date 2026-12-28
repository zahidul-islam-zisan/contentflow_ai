import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Archive,
  ArchiveRestore,
  Eye,
  History,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
  SearchX,
  X,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  PageHeader,
  SegmentedIcons,
  Select,
  Skeleton,
  Thumb,
} from '@/components/ui/primitives'
import { ConfirmDialog } from '@/components/ui/overlays'
import { Pagination } from '@/components/shared/widgets'
import {
  ContentPreviewModal,
  ContentStatusBadge,
  ContentTypeBadge,
} from '@/features/content/components'
import { CONTENT_STATUS_META } from '@/features/content/lib/content-meta'
import {
  getApiErrorMessage,
  useContentList,
} from '@/features/content/hooks/useContentList'
import type {
  Content,
  ContentStatus,
  ContentType,
} from '@/features/content/types'
import { useApp } from '@/store/AppContext'
import { cn, fmtDate, timeAgo } from '@/lib/utils'

const STATUS_TABS: (ContentStatus | 'ALL')[] = ['ALL', 'DRAFT', 'READY', 'ARCHIVED']

function parseStatusParam(raw: string | null): ContentStatus | 'ALL' {
  const upper = raw?.toUpperCase()
  if (upper === 'DRAFT' || upper === 'READY' || upper === 'ARCHIVED') {
    return upper
  }
  return 'ALL'
}

function parseTypeParam(raw: string | null): ContentType | 'ALL' {
  const upper = raw?.toUpperCase()
  if (upper === 'ARTICLE' || upper === 'SOCIAL_POST') return upper
  return 'ALL'
}

export default function ContentPage() {
  const nav = useNavigate()
  const { toast } = useApp()
  const [searchParams, setSearchParams] = useSearchParams()

  const qParam = searchParams.get('q') ?? ''
  const statusParam = parseStatusParam(searchParams.get('status'))
  const typeParam = parseTypeParam(searchParams.get('type'))

  const [view, setView] = useState<'list' | 'grid'>(
    () => (localStorage.getItem('cf:view') as 'list' | 'grid') || 'list',
  )
  const [searchInput, setSearchInput] = useState(qParam)
  const [previewItem, setPreviewItem] = useState<Content | null>(null)
  const [confirmTarget, setConfirmTarget] = useState<{
    mode: 'archive' | 'restore'
    item: Content
  } | null>(null)

  const {
    items,
    meta,
    loading,
    mutatingId,
    error,
    updateParams,
    reload,
    archiveContent,
    restoreContent,
  } = useContentList({
    page: 1,
    limit: 12,
    search: qParam || undefined,
    status: statusParam === 'ALL' ? undefined : statusParam,
    contentType: typeParam === 'ALL' ? undefined : typeParam,
  })

  // Keep search input synced when navigating from Topbar
  useEffect(() => {
    setSearchInput(qParam)
  }, [qParam])

  // Debounce search query and sync filters into query hook
  useEffect(() => {
    const t = setTimeout(() => {
      updateParams({
        search: searchInput.trim() || undefined,
        status: statusParam === 'ALL' ? undefined : statusParam,
        contentType: typeParam === 'ALL' ? undefined : typeParam,
      })
    }, 220)
    return () => clearTimeout(t)
  }, [searchInput, statusParam, typeParam, updateParams])

  const setUrlParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams)
    if (value && value !== 'ALL') next.set(key, value)
    else next.delete(key)
    setSearchParams(next, { replace: true })
  }

  const clearFilters = () => {
    setSearchInput('')
    setSearchParams({}, { replace: true })
  }

  const hasFilters =
    Boolean(searchInput.trim()) || statusParam !== 'ALL' || typeParam !== 'ALL'

  const handleConfirmLifecycle = async () => {
    if (!confirmTarget) return
    const { mode, item } = confirmTarget
    try {
      if (mode === 'archive') {
        await archiveContent(item.id)
        toast('Content archived. Slug and version history preserved.')
      } else {
        await restoreContent(item.id)
        toast('Content restored to Draft.')
      }
    } catch (err) {
      toast(getApiErrorMessage(err, `Failed to ${mode} content.`), 'error')
    }
  }

  const renderActions = (item: Content) => {
    const isArchived = item.status === 'ARCHIVED'
    const isBusy = mutatingId === item.id
    return (
      <div className="flex items-center justify-end gap-0.5">
        <IconButton
          icon={History}
          label="Details & Versions"
          onClick={() => nav(`/content/${item.id}`)}
        />
        <IconButton
          icon={Pencil}
          label="Open in Studio"
          onClick={() => nav(`/studio?id=${item.id}`)}
        />
        <IconButton
          icon={Eye}
          label="Preview"
          onClick={() => setPreviewItem(item)}
        />
        {isArchived ? (
          <IconButton
            icon={ArchiveRestore}
            label="Restore to Draft"
            disabled={isBusy}
            className="hover:text-success"
            onClick={() => setConfirmTarget({ mode: 'restore', item })}
          />
        ) : (
          <IconButton
            icon={Archive}
            label="Archive"
            disabled={isBusy}
            className="hover:text-danger"
            onClick={() => setConfirmTarget({ mode: 'archive', item })}
          />
        )}
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="My Content"
        text={`${meta.total} Original Content ${meta.total === 1 ? 'item' : 'items'} with immutable version history.`}
        actions={
          <Button
            variant="primary"
            icon={Plus}
            onClick={() => nav('/studio')}
          >
            New content
          </Button>
        }
      />

      {/* Status Tabs */}
      <div
        className="mb-4 flex flex-wrap gap-1.5"
        role="tablist"
        aria-label="Content status filter"
      >
        {STATUS_TABS.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={statusParam === s}
            onClick={() => setUrlParam('status', s)}
            className={cn(
              'flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
              statusParam === s
                ? 'border-brand bg-brand-soft text-brand-strong'
                : 'border-line bg-surface text-muted hover:text-ink',
            )}
          >
            {s === 'ALL' ? 'All' : CONTENT_STATUS_META[s].label}
          </button>
        ))}
      </div>

      {/* Filter Toolbar */}
      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-[210px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input
            className="!pl-9"
            value={searchInput}
            onChange={(e) => {
              const v = e.target.value
              setSearchInput(v)
              setUrlParam('q', v.trim())
            }}
            placeholder="Search content by title…"
            aria-label="Search content by title"
          />
        </div>

        <Select
          className="w-auto"
          value={typeParam}
          onChange={(e) => setUrlParam('type', e.target.value)}
          aria-label="Content type filter"
        >
          <option value="ALL">All types</option>
          <option value="ARTICLE">Article</option>
          <option value="SOCIAL_POST">Social Post</option>
        </Select>

        {hasFilters && (
          <Button variant="ghost" size="sm" icon={X} onClick={clearFilters}>
            Clear
          </Button>
        )}

        <SegmentedIcons
          value={view}
          onChange={(v) => {
            setView(v)
            localStorage.setItem('cf:view', v)
          }}
          items={[
            { id: 'list', icon: List, label: 'List view' },
            { id: 'grid', icon: LayoutGrid, label: 'Grid view' },
          ]}
        />
      </Card>

      {/* Content Area */}
      {loading ? (
        <Card className="divide-y divide-line overflow-hidden" aria-busy="true">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="flex items-center gap-4 p-4">
              <Skeleton className="h-14 w-20 shrink-0 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
              <Skeleton className="h-7 w-24 rounded-full" />
            </div>
          ))}
        </Card>
      ) : error ? (
        <Card>
          <ErrorState
            title="Could not load content"
            text={error}
            onRetry={() => void reload()}
          />
        </Card>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={SearchX}
            title="No content found"
            text={
              hasFilters
                ? 'No content matches your current search or filters.'
                : 'Create your first Original Content item manually in the Studio.'
            }
            action={
              hasFilters ? (
                <Button onClick={clearFilters}>Clear filters</Button>
              ) : (
                <Button
                  variant="primary"
                  icon={Plus}
                  onClick={() => nav('/studio')}
                >
                  Create content
                </Button>
              )
            }
          />
        </Card>
      ) : view === 'list' ? (
        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[1fr_120px_90px_130px_110px_130px] gap-4 border-b border-line bg-subtle/50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted lg:grid">
            <span>Title & Category</span>
            <span>Type</span>
            <span>Version</span>
            <span>Updated</span>
            <span>Status</span>
            <span className="text-right">Actions</span>
          </div>
          <ul className="divide-y divide-line">
            {items.map((item) => {
              const ver = item.currentVersion?.versionNumber ?? 1
              return (
                <li
                  key={item.id}
                  className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-subtle/60 lg:grid-cols-[1fr_120px_90px_130px_110px_130px]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Thumb
                      id={item.id}
                      label={item.category ?? undefined}
                      className="hidden h-14 w-20 shrink-0 sm:flex"
                    />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => nav(`/content/${item.id}`)}
                        className="line-clamp-2 text-left text-sm font-semibold text-ink hover:text-brand"
                      >
                        {item.title}
                      </button>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                        {item.slug && (
                          <span className="truncate font-mono">/{item.slug}</span>
                        )}
                        <span className="lg:hidden">
                          · v{ver} · {timeAgo(item.updatedAt)}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="hidden lg:block">
                    <ContentTypeBadge contentType={item.contentType} />
                  </div>

                  <div className="hidden lg:block">
                    <Badge className="bg-brand-soft text-brand-strong">
                      v{ver}
                    </Badge>
                  </div>

                  <div className="hidden text-xs text-muted lg:block">
                    <p className="font-medium text-ink">
                      {fmtDate(item.updatedAt, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </p>
                    <p>{timeAgo(item.updatedAt)}</p>
                  </div>

                  <div className="hidden lg:block">
                    <ContentStatusBadge status={item.status} />
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <span className="lg:hidden">
                      <ContentStatusBadge status={item.status} />
                    </span>
                    {renderActions(item)}
                  </div>
                </li>
              )
            })}
          </ul>
          <Pagination
            page={meta.page}
            pages={meta.totalPages}
            total={meta.total}
            pageSize={meta.limit}
            onChange={(page) => updateParams({ page }, false)}
          />
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {items.map((item) => {
              const ver = item.currentVersion?.versionNumber ?? 1
              return (
                <Card
                  key={item.id}
                  className="group flex flex-col overflow-hidden transition-shadow hover:shadow-pop"
                >
                  <Thumb
                    id={item.id}
                    label={item.category ?? undefined}
                    className="h-32 w-full rounded-none"
                  />
                  <div className="flex flex-1 flex-col p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                      <ContentStatusBadge status={item.status} />
                      <Badge className="bg-brand-soft text-brand-strong">
                        v{ver}
                      </Badge>
                    </div>
                    <button
                      type="button"
                      onClick={() => nav(`/content/${item.id}`)}
                      className="line-clamp-2 flex-1 text-left text-sm font-semibold text-ink hover:text-brand"
                    >
                      {item.title}
                    </button>
                    {item.description && (
                      <p className="mt-1.5 line-clamp-2 text-xs text-muted">
                        {item.description}
                      </p>
                    )}
                    <div className="mt-3 flex items-center justify-between text-xs text-muted">
                      <ContentTypeBadge contentType={item.contentType} />
                      <span>{timeAgo(item.updatedAt)}</span>
                    </div>
                    <div className="-mx-2 mt-3 flex justify-end border-t border-line pt-2">
                      {renderActions(item)}
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>
          {meta.totalPages > 1 && (
            <Card className="overflow-hidden">
              <Pagination
                page={meta.page}
                pages={meta.totalPages}
                total={meta.total}
                pageSize={meta.limit}
                onChange={(page) => updateParams({ page }, false)}
              />
            </Card>
          )}
        </div>
      )}

      <ContentPreviewModal
        content={previewItem}
        onClose={() => setPreviewItem(null)}
      />

      <ConfirmDialog
        open={!!confirmTarget}
        onClose={() => setConfirmTarget(null)}
        danger={confirmTarget?.mode === 'archive'}
        title={
          confirmTarget?.mode === 'archive'
            ? 'Archive this content?'
            : 'Restore content to Draft?'
        }
        confirmLabel={confirmTarget?.mode === 'archive' ? 'Archive' : 'Restore'}
        text={
          confirmTarget?.mode === 'archive'
            ? `“${confirmTarget.item.title}” will be marked Archived. Its URL slug reservation and immutable version history are preserved.`
            : `“${confirmTarget?.item.title}” will return to Draft status so you can edit or publish variants again.`
        }
        onConfirm={() => void handleConfirmLifecycle()}
      />
    </div>
  )
}
