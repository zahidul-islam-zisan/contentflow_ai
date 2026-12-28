import { Globe } from 'lucide-react'
import { Modal } from '@/components/ui/overlays'
import { Badge } from '@/components/ui/primitives'
import { fmtDateTime } from '@/lib/utils'
import {
  ContentStatusBadge,
  ContentTypeBadge,
} from './ContentBadges'
import { RichTextViewer } from './RichTextEditor'
import type { Content } from '../types'

export function ContentPreviewModal({
  content,
  onClose,
}: {
  content: Content | null
  onClose: () => void
}) {
  if (!content) return null
  const version = content.currentVersion

  return (
    <Modal
      open={!!content}
      onClose={onClose}
      wide
      title={content.title}
      description={`Original Content · Updated ${fmtDateTime(content.updatedAt)}`}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <ContentTypeBadge contentType={content.contentType} />
          <ContentStatusBadge status={content.status} />
          {version && (
            <Badge className="bg-brand-soft text-brand-strong">
              Version {version.versionNumber}
            </Badge>
          )}
          {content.category && (
            <Badge className="bg-subtle text-muted">{content.category}</Badge>
          )}
        </div>

        {content.slug && (
          <div className="flex items-center gap-2 rounded-lg bg-subtle px-3 py-2 text-xs text-muted">
            <Globe className="h-3.5 w-3.5 shrink-0 text-brand" />
            <span className="truncate font-mono">/{content.slug}</span>
          </div>
        )}

        {content.description && (
          <p className="rounded-xl border border-line bg-subtle/40 px-4 py-3 text-sm text-muted">
            {content.description}
          </p>
        )}

        <div className="rounded-xl border border-line bg-surface p-5">
          {version?.body ? (
            <RichTextViewer value={version.body} />
          ) : (
            <p className="text-sm text-muted">No body snapshot available.</p>
          )}
        </div>
      </div>
    </Modal>
  )
}
