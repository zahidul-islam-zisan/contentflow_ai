import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Columns2,
  Eye,
  History,
  RotateCcw,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Select,
  Tabs,
} from '@/components/ui/primitives'
import { ConfirmDialog } from '@/components/ui/overlays'
import { fmtDateTime, timeAgo, cn } from '@/lib/utils'
import { richTextToPlainText } from '../lib/rich-text'
import type { ContentDetail, ContentVersion } from '../types'
import { ContentTypeBadge } from './ContentBadges'
import { RichTextViewer } from './RichTextEditor'

interface VersionHistoryPanelProps {
  content: ContentDetail
  versions: ContentVersion[]
  restoring?: boolean
  onRestoreVersion: (versionId: string) => Promise<void>
}

interface DiffLine {
  kind: 'same' | 'added' | 'removed'
  text: string
}

/** Simple LCS line/paragraph diff for human-readable snapshot comparison. */
function computeLineDiff(beforeText: string, afterText: string): DiffLine[] {
  const a = beforeText ? beforeText.split(/\n+/).filter(Boolean) : []
  const b = afterText ? afterText.split(/\n+/).filter(Boolean) : []

  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    Array<number>(b.length + 1).fill(0),
  )

  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i][j] =
        a[i] === b[j]
          ? 1 + dp[i + 1][j + 1]
          : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }

  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: 'same', text: a[i] })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ kind: 'removed', text: a[i] })
      i++
    } else {
      out.push({ kind: 'added', text: b[j] })
      j++
    }
  }
  while (i < a.length) out.push({ kind: 'removed', text: a[i++] })
  while (j < b.length) out.push({ kind: 'added', text: b[j++] })
  return out
}

export function VersionHistoryPanel({
  content,
  versions,
  restoring = false,
  onRestoreVersion,
}: VersionHistoryPanelProps) {
  const sorted = useMemo(
    () => [...versions].sort((a, b) => b.versionNumber - a.versionNumber),
    [versions],
  )

  const currentVersion = useMemo(
    () =>
      sorted.find((v) => v.id === content.currentVersionId) ??
      sorted[0] ??
      null,
    [sorted, content.currentVersionId],
  )

  const [selectedId, setSelectedId] = useState<string>('')
  const [compareId, setCompareId] = useState<string>('')
  const [viewMode, setViewMode] = useState<'preview' | 'compare'>('preview')
  const [confirmRestore, setConfirmRestore] = useState<ContentVersion | null>(
    null,
  )

  useEffect(() => {
    if (!sorted.length) return
    if (!selectedId || !sorted.some((v) => v.id === selectedId)) {
      setSelectedId(currentVersion?.id ?? sorted[0].id)
    }
  }, [sorted, selectedId, currentVersion])

  const selected = useMemo(
    () => sorted.find((v) => v.id === selectedId) ?? currentVersion,
    [sorted, selectedId, currentVersion],
  )

  // Default comparison baseline: when inspecting an older version, compare against current;
  // when inspecting current, compare against previous version if available.
  useEffect(() => {
    if (!selected || sorted.length < 2) {
      setCompareId('')
      return
    }
    if (selected.id === currentVersion?.id) {
      const prev = sorted.find((v) => v.id !== selected.id)
      setCompareId(prev?.id ?? '')
    } else if (currentVersion) {
      setCompareId(currentVersion.id)
    }
  }, [selected, currentVersion, sorted])

  const compareBaseline = useMemo(
    () => sorted.find((v) => v.id === compareId) ?? null,
    [sorted, compareId],
  )

  const latestNumber = sorted[0]?.versionNumber ?? 1
  const activeVariantsCount = content.variants.filter(
    (v) => v.status === 'DRAFT' || v.status === 'READY',
  ).length

  const diffRows = useMemo(() => {
    if (!selected || !compareBaseline) return []
    const fromVer =
      compareBaseline.versionNumber <= selected.versionNumber
        ? compareBaseline
        : selected
    const toVer =
      compareBaseline.versionNumber <= selected.versionNumber
        ? selected
        : compareBaseline
    return computeLineDiff(
      richTextToPlainText(fromVer.body),
      richTextToPlainText(toVer.body),
    )
  }, [selected, compareBaseline])

  if (!sorted.length || !selected) {
    return (
      <Card>
        <EmptyState
          icon={History}
          title="No versions recorded"
          text="Version snapshots are created automatically when Original Content is saved."
        />
      </Card>
    )
  }

  const isSelectedCurrent = selected.id === content.currentVersionId
  const isArchived = content.status === 'ARCHIVED'

  const fromVer =
    compareBaseline && compareBaseline.versionNumber <= selected.versionNumber
      ? compareBaseline
      : selected
  const toVer =
    compareBaseline && compareBaseline.versionNumber <= selected.versionNumber
      ? selected
      : compareBaseline

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-xl border border-brand/20 bg-brand-soft/50 px-4 py-3 text-xs text-ink">
        <History className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
        <p>
          Historical snapshots are <strong>immutable</strong>. Restoring any prior version creates{' '}
          <strong>Version {latestNumber + 1}</strong> as a new snapshot without modifying older records.
        </p>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[310px_1fr]">
        {/* Version Timeline Sidebar */}
        <Card className="overflow-hidden">
          <CardHeader
            title={`Versions (${sorted.length})`}
            subtitle="Select a snapshot to inspect or restore"
          />
          <ul className="mt-3 max-h-[560px] divide-y divide-line overflow-y-auto">
            {sorted.map((v) => {
              const isCurrent = v.id === content.currentVersionId
              const isSelected = v.id === selected.id
              return (
                <li key={v.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(v.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={cn(
                      'w-full px-4 py-3 text-left transition-colors hover:bg-subtle/70',
                      isSelected && 'bg-brand-soft/60',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-ink">
                        Version {v.versionNumber}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {isCurrent && (
                          <Badge className="bg-success/10 text-success">
                            Current
                          </Badge>
                        )}
                      </div>
                    </div>
                    <p className="mt-1 line-clamp-1 text-xs font-medium text-ink">
                      {v.title}
                    </p>
                    <p className="mt-1 text-[11px] text-muted">
                      {fmtDateTime(v.createdAt)} · {timeAgo(v.createdAt)}
                    </p>
                  </button>
                </li>
              )
            })}
          </ul>
        </Card>

        {/* Version Detail & Comparison Workspace */}
        <Card className="min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-base font-bold">
                  Version {selected.versionNumber}
                </h3>
                {isSelectedCurrent ? (
                  <Badge className="bg-success/10 text-success">
                    <CheckCircle2 className="h-3 w-3" />
                    Current Active Version
                  </Badge>
                ) : (
                  <Badge className="bg-subtle text-muted">
                    Immutable Snapshot
                  </Badge>
                )}
                <ContentTypeBadge contentType={selected.contentType} />
              </div>
              <p className="mt-1 text-xs text-muted">
                Saved {fmtDateTime(selected.createdAt)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {sorted.length > 1 && (
                <Tabs
                  value={viewMode}
                  onChange={setViewMode}
                  tabs={[
                    {
                      id: 'preview',
                      label: (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          Snapshot
                        </>
                      ),
                    },
                    {
                      id: 'compare',
                      label: (
                        <>
                          <Columns2 className="h-3.5 w-3.5" />
                          Compare
                        </>
                      ),
                    },
                  ]}
                />
              )}

              {!isSelectedCurrent && (
                <Button
                  size="sm"
                  variant="primary"
                  icon={RotateCcw}
                  loading={restoring}
                  disabled={isArchived}
                  title={
                    isArchived
                      ? 'Restore archived content before restoring versions'
                      : undefined
                  }
                  onClick={() => setConfirmRestore(selected)}
                >
                  Restore v{selected.versionNumber} as v{latestNumber + 1}
                </Button>
              )}
            </div>
          </div>

          {viewMode === 'preview' ? (
            <div className="space-y-4 p-5">
              <dl className="grid gap-3 rounded-xl border border-line bg-subtle/40 p-4 text-xs sm:grid-cols-3">
                <div className="sm:col-span-3">
                  <dt className="font-semibold text-muted">Title</dt>
                  <dd className="mt-0.5 font-display text-base font-bold text-ink">
                    {selected.title}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-muted">Slug</dt>
                  <dd className="mt-0.5 font-mono text-ink">
                    {selected.slug ? `/${selected.slug}` : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-muted">Category</dt>
                  <dd className="mt-0.5 text-ink">{selected.category ?? '—'}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-muted">Content Type</dt>
                  <dd className="mt-0.5 text-ink">{selected.contentType}</dd>
                </div>
                {selected.description && (
                  <div className="sm:col-span-3">
                    <dt className="font-semibold text-muted">Summary / Description</dt>
                    <dd className="mt-0.5 text-sm text-ink">
                      {selected.description}
                    </dd>
                  </div>
                )}
              </dl>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                  Rendered Body Snapshot (Read-Only)
                </p>
                <div className="rounded-xl border border-line bg-surface p-5">
                  <RichTextViewer value={selected.body} />
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4 p-5">
              {/* Baseline Version Selector */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-subtle/50 p-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-muted">Compare against:</span>
                  <Select
                    className="!w-auto !py-1 text-xs"
                    value={compareId}
                    onChange={(e) => setCompareId(e.target.value)}
                    aria-label="Compare against version"
                  >
                    {sorted
                      .filter((v) => v.id !== selected.id)
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          Version {v.versionNumber}
                          {v.id === content.currentVersionId ? ' (Current)' : ''}
                        </option>
                      ))}
                  </Select>
                </div>
                {fromVer && toVer && (
                  <span className="flex items-center gap-1.5 font-semibold text-ink">
                    v{fromVer.versionNumber}
                    <ArrowRight className="h-3.5 w-3.5 text-muted" />
                    v{toVer.versionNumber}
                  </span>
                )}
              </div>

              {fromVer && toVer && (
                <>
                  {/* Field-Level Comparison */}
                  <div className="overflow-hidden rounded-xl border border-line">
                    <div className="grid grid-cols-[120px_1fr_1fr] border-b border-line bg-subtle/50 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
                      <span>Field</span>
                      <span>v{fromVer.versionNumber}</span>
                      <span>v{toVer.versionNumber}</span>
                    </div>
                    <div className="divide-y divide-line text-xs">
                      {[
                        { label: 'Title', a: fromVer.title, b: toVer.title },
                        {
                          label: 'Slug',
                          a: fromVer.slug ?? '—',
                          b: toVer.slug ?? '—',
                        },
                        {
                          label: 'Category',
                          a: fromVer.category ?? '—',
                          b: toVer.category ?? '—',
                        },
                        {
                          label: 'Type',
                          a: fromVer.contentType,
                          b: toVer.contentType,
                        },
                        {
                          label: 'Description',
                          a: fromVer.description ?? '—',
                          b: toVer.description ?? '—',
                        },
                      ].map((row) => {
                        const changed = row.a !== row.b
                        return (
                          <div
                            key={row.label}
                            className={cn(
                              'grid grid-cols-[120px_1fr_1fr] gap-3 px-3 py-2.5',
                              changed && 'bg-accent/5',
                            )}
                          >
                            <span className="font-semibold text-muted">
                              {row.label}
                              {changed && (
                                <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-warning" />
                              )}
                            </span>
                            <span className="break-words text-muted">
                              {row.a}
                            </span>
                            <span
                              className={cn(
                                'break-words',
                                changed
                                  ? 'font-semibold text-ink'
                                  : 'text-muted',
                              )}
                            >
                              {row.b}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Paragraph Diff */}
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                      Text Changes (v{fromVer.versionNumber} → v{toVer.versionNumber})
                    </p>
                    <div className="space-y-1.5 rounded-xl border border-line bg-surface p-3 text-sm">
                      {diffRows.length === 0 ? (
                        <p className="text-xs text-muted">
                          Both snapshots have empty body text.
                        </p>
                      ) : (
                        diffRows.map((line, idx) => (
                          <div
                            key={idx}
                            className={cn(
                              'rounded-lg px-3 py-2 leading-relaxed',
                              line.kind === 'added' &&
                                'border border-success/25 bg-success/10 text-ink',
                              line.kind === 'removed' &&
                                'border border-danger/25 bg-danger/10 text-muted line-through',
                              line.kind === 'same' && 'text-muted',
                            )}
                          >
                            <span className="mr-2 font-mono text-xs font-bold">
                              {line.kind === 'added'
                                ? '+'
                                : line.kind === 'removed'
                                  ? '−'
                                  : '·'}
                            </span>
                            {line.text}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={!!confirmRestore}
        onClose={() => setConfirmRestore(null)}
        title={
          confirmRestore
            ? `Restore Version ${confirmRestore.versionNumber} as Version ${latestNumber + 1}?`
            : ''
        }
        confirmLabel={`Restore as v${latestNumber + 1}`}
        text={
          confirmRestore
            ? `This creates new immutable Version ${latestNumber + 1} copied from Version ${confirmRestore.versionNumber}. All previous snapshots remain unchanged.${
                activeVariantsCount > 0
                  ? ` ${activeVariantsCount} active platform variant(s) will be marked Outdated.`
                  : ''
              }`
            : ''
        }
        onConfirm={() => {
          if (confirmRestore) void onRestoreVersion(confirmRestore.id)
        }}
      />

      {isArchived && !isSelectedCurrent && (
        <div className="flex items-center gap-2 text-xs text-warning">
          <AlertTriangle className="h-3.5 w-3.5" />
          Restore archived content before creating a restored version snapshot.
        </div>
      )}
    </div>
  )
}
