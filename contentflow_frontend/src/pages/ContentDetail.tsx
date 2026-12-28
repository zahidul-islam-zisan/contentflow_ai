import { useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  FileText,
  Globe,
  History,
  Image as ImageIcon,
  Pencil,
  Share2,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ErrorState,
  Skeleton,
  Tabs,
} from '@/components/ui/primitives'
import { ConfirmDialog } from '@/components/ui/overlays'
import {
  ContentMediaPanel,
  ContentStatusBadge,
  ContentTypeBadge,
  RichTextViewer,
  VariantsWorkspace,
  VersionHistoryPanel,
} from '@/features/content/components'
import { useContentDetail } from '@/features/content/hooks/useContentDetail'
import { getApiErrorMessage } from '@/features/content/hooks/useContentList'
import { useApp } from '@/store/AppContext'
import { fmtDateTime, timeAgo } from '@/lib/utils'

type DetailTab = 'overview' | 'versions' | 'variants' | 'media'

function parseTab(raw: string | null): DetailTab {
  if (
    raw === 'versions' ||
    raw === 'variants' ||
    raw === 'media' ||
    raw === 'overview'
  ) {
    return raw
  }
  return 'overview'
}

export default function ContentDetailPage() {
  const { id } = useParams<{ id: string }>()
  const nav = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { toast } = useApp()

  const activeTab = parseTab(searchParams.get('tab'))
  const selectedVariantParam = searchParams.get('variant')
  const setActiveTab = (tab: DetailTab) => {
    const next = new URLSearchParams(searchParams)
    if (tab === 'overview') next.delete('tab')
    else next.set('tab', tab)
    if (tab !== 'variants') next.delete('variant')
    setSearchParams(next, { replace: true })
  }

  const {
    content,
    versions,
    allMediaLinks,
    loading,
    saving,
    error,
    reload,
    archiveContent,
    restoreContent,
    restoreVersion,
    createVariants,
    updateVariant,
    archiveVariant,
    regenerateVariant,
    attachMedia,
    detachMedia,
  } = useContentDetail(id)

  const [lifecycleConfirm, setLifecycleConfirm] = useState<
    'archive' | 'restore' | null
  >(null)

  const versionMap = useMemo(
    () => new Map(versions.map((v) => [v.id, v])),
    [versions],
  )

  const outdatedVariants = useMemo(
    () => (content?.variants ?? []).filter((v) => v.status === 'OUTDATED'),
    [content],
  )

  const handleLifecycle = async () => {
    if (!lifecycleConfirm) return
    try {
      if (lifecycleConfirm === 'archive') {
        await archiveContent()
        toast('Content archived. Slug reservation and version history preserved.')
      } else {
        await restoreContent()
        toast('Content restored to Draft.')
      }
    } catch (err) {
      toast(
        getApiErrorMessage(err, `Failed to ${lifecycleConfirm} content.`),
        'error',
      )
    }
  }

  const handleRestoreVersion = async (versionId: string) => {
    const target = versionMap.get(versionId)
    try {
      const updated = await restoreVersion(versionId)
      const nextNum = updated.currentVersion?.versionNumber
      toast(
        target && nextNum
          ? `Restored Version ${target.versionNumber} as new Version ${nextNum}.`
          : 'Version restored as a new snapshot.',
      )
    } catch (err) {
      toast(getApiErrorMessage(err, 'Failed to restore version.'), 'error')
    }
  }

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading content detail">
        <Skeleton className="h-28 w-full rounded-2xl" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    )
  }

  if (error || !content) {
    return (
      <Card>
        <ErrorState
          title="Could not load content"
          text={error ?? 'Requested content record was not found.'}
          onRetry={() => void reload()}
        />
      </Card>
    )
  }

  const isArchived = content.status === 'ARCHIVED'
  const currentVersionNumber = content.currentVersion?.versionNumber ?? 1

  return (
    <div className="space-y-5">
      {/* Header Summary Card */}
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <button
              type="button"
              onClick={() => nav('/content')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to My Content
            </button>

            <h2 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
              {content.title}
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <ContentTypeBadge contentType={content.contentType} />
              <ContentStatusBadge status={content.status} />
              <Badge className="bg-brand-soft text-brand-strong">
                Current: v{currentVersionNumber}
              </Badge>
              {content.category && (
                <Badge className="bg-subtle text-muted">
                  {content.category}
                </Badge>
              )}
              {content.slug && (
                <span className="inline-flex items-center gap-1 rounded-full bg-subtle px-2.5 py-0.5 font-mono text-xs text-muted">
                  <Globe className="h-3 w-3 text-brand" />/{content.slug}
                </span>
              )}
            </div>

            <p className="text-xs text-muted">
              Created {fmtDateTime(content.createdAt)} · Last updated{' '}
              {fmtDateTime(content.updatedAt)} ({timeAgo(content.updatedAt)})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              icon={Pencil}
              onClick={() => nav(`/studio?id=${content.id}`)}
            >
              Edit in Studio
            </Button>
            {isArchived ? (
              <Button
                size="sm"
                icon={ArchiveRestore}
                loading={saving}
                onClick={() => setLifecycleConfirm('restore')}
              >
                Restore to Draft
              </Button>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                icon={Archive}
                loading={saving}
                className="text-danger hover:bg-danger/10"
                onClick={() => setLifecycleConfirm('archive')}
              >
                Archive
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Architecture Concept Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-muted">Original Content</p>
          <p className="mt-1 font-display text-lg font-bold text-ink">
            {content.status}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            Canonical editorial source
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-muted">Version History</p>
          <p className="mt-1 font-display text-lg font-bold text-ink">
            {versions.length} snapshot{versions.length === 1 ? '' : 's'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            Active: Version {currentVersionNumber}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-muted">Platform Variants</p>
          <p className="mt-1 font-display text-lg font-bold text-ink">
            {content.variants.length} variant
            {content.variants.length === 1 ? '' : 's'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {outdatedVariants.length > 0
              ? `${outdatedVariants.length} marked Outdated`
              : 'Synced to latest selections'}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-muted">Associated Media</p>
          <p className="mt-1 font-display text-lg font-bold text-ink">
            {allMediaLinks.length} link{allMediaLinks.length === 1 ? '' : 's'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            Original & variant targets
          </p>
        </Card>
      </div>

      {outdatedVariants.length > 0 && activeTab !== 'variants' && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/30 bg-accent/15 px-4 py-3 text-xs"
        >
          <div className="flex items-center gap-2 text-ink">
            <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
            <span>
              <strong>
                {outdatedVariants.length} platform variant
                {outdatedVariants.length > 1 ? 's' : ''}
              </strong>{' '}
              still reference an earlier version than v{currentVersionNumber}.
            </span>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setActiveTab('variants')}
          >
            Inspect variants
          </Button>
        </div>
      )}

      {/* Navigation Tabs */}
      <Tabs
        value={activeTab}
        onChange={setActiveTab}
        tabs={[
          {
            id: 'overview',
            label: (
              <>
                <FileText className="h-4 w-4" />
                Original Content
              </>
            ),
          },
          {
            id: 'versions',
            label: (
              <>
                <History className="h-4 w-4" />
                Version History ({versions.length})
              </>
            ),
          },
          {
            id: 'variants',
            label: (
              <>
                <Share2 className="h-4 w-4" />
                Platform Variants ({content.variants.length})
              </>
            ),
          },
          {
            id: 'media',
            label: (
              <>
                <ImageIcon className="h-4 w-4" />
                Media ({allMediaLinks.length})
              </>
            ),
          },
        ]}
      />

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div className="grid items-start gap-5 lg:grid-cols-[1fr_320px]">
          <Card>
            <CardHeader
              title="Canonical Rich Text Body"
              subtitle={`Rendered from current active Version ${currentVersionNumber}`}
              action={
                <Button
                  size="sm"
                  icon={Pencil}
                  onClick={() => nav(`/studio?id=${content.id}`)}
                >
                  Edit copy
                </Button>
              }
            />
            <div className="p-5">
              {content.description && (
                <p className="mb-4 rounded-xl border border-line bg-subtle/40 px-4 py-3 text-sm text-muted">
                  {content.description}
                </p>
              )}
              {content.currentVersion?.body ? (
                <div className="rounded-xl border border-line bg-surface p-5">
                  <RichTextViewer value={content.currentVersion.body} />
                </div>
              ) : (
                <p className="text-sm text-muted">No body snapshot available.</p>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Content Metadata"
              subtitle="Current snapshot fields"
            />
            <dl className="divide-y divide-line p-5 text-xs">
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-muted">Content Type</dt>
                <dd className="font-semibold text-ink">{content.contentType}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-muted">Lifecycle Status</dt>
                <dd className="font-semibold text-ink">{content.status}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-muted">Active Version</dt>
                <dd className="font-semibold text-ink">
                  Version {currentVersionNumber}
                </dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-muted">Category</dt>
                <dd className="font-semibold text-ink">
                  {content.category ?? 'Uncategorized'}
                </dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-muted">URL Slug</dt>
                <dd className="truncate font-mono text-ink">
                  {content.slug ? `/${content.slug}` : 'None'}
                </dd>
              </div>
              <div className="pt-4">
                <Button
                  size="sm"
                  icon={History}
                  className="w-full"
                  onClick={() => setActiveTab('versions')}
                >
                  Open Version History ({versions.length})
                </Button>
              </div>
            </dl>
          </Card>
        </div>
      )}

      {activeTab === 'versions' && (
        <VersionHistoryPanel
          content={content}
          versions={versions}
          restoring={saving}
          onRestoreVersion={handleRestoreVersion}
        />
      )}

      {activeTab === 'variants' && (
        <VariantsWorkspace
          content={content}
          versions={versions}
          allMediaLinks={allMediaLinks}
          initialVariantId={selectedVariantParam}
          saving={saving}
          onCreateVariants={createVariants}
          onUpdateVariant={updateVariant}
          onArchiveVariant={archiveVariant}
          onRegenerateVariant={regenerateVariant}
          onAttachMedia={attachMedia}
          onDetachMedia={detachMedia}
          onToast={toast}
        />
      )}

      {activeTab === 'media' && (
        <ContentMediaPanel
          content={content}
          allMediaLinks={allMediaLinks}
          saving={saving}
          onAttachMedia={attachMedia}
          onDetachMedia={detachMedia}
          onToast={toast}
        />
      )}

      <ConfirmDialog
        open={!!lifecycleConfirm}
        onClose={() => setLifecycleConfirm(null)}
        danger={lifecycleConfirm === 'archive'}
        title={
          lifecycleConfirm === 'archive'
            ? 'Archive this content?'
            : 'Restore content to Draft?'
        }
        confirmLabel={lifecycleConfirm === 'archive' ? 'Archive' : 'Restore'}
        text={
          lifecycleConfirm === 'archive'
            ? `“${content.title}” will be archived. Its URL slug reservation and version history stay preserved.`
            : `“${content.title}” will return to Draft status.`
        }
        onConfirm={() => void handleLifecycle()}
      />
    </div>
  )
}
