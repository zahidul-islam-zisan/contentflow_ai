import { useMemo, useRef, useState } from 'react'
import {
  Check,
  ClipboardPaste,
  FileText,
  FolderOpen,
  Info,
  Upload,
  X,
} from 'lucide-react'
import { Badge, Button, Card, Textarea } from '@/components/ui/primitives'
import { cn, wordCount } from '@/lib/utils'
import { mediaService } from '@/services/media.service'
import { getApiErrorMessage } from '../hooks/useContentList'
import { richTextToPlainText } from '../lib/rich-text'
import { parseImportedText, type ImportedContentDraft } from '../lib/studio-import'
import type { MediaAsset } from '../types'

type ImportTab = 'paste' | 'file' | 'media'

interface StudioImportPanelProps {
  hasExistingContent: boolean
  disabled?: boolean
  onImportDraft: (draft: ImportedContentDraft) => void
  onUploadedMedia: (asset: MediaAsset) => void | Promise<void>
  onOpenMediaPicker: () => void
  onClose: () => void
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void
}

const TEXT_FILE_RE = /\.(txt|md|markdown|html|htm)$/i
const DOC_FILE_RE = /\.(pdf|docx|doc)$/i

export function StudioImportPanel({
  hasExistingContent,
  disabled = false,
  onImportDraft,
  onUploadedMedia,
  onOpenMediaPicker,
  onClose,
  onToast,
}: StudioImportPanelProps) {
  const [tab, setTab] = useState<ImportTab>('paste')
  const [rawText, setRawText] = useState('')
  const [fileName, setFileName] = useState<string | null>(null)
  const [fileDraft, setFileDraft] = useState<ImportedContentDraft | null>(null)
  const [uploading, setUploading] = useState(false)
  const [confirmOverwrite, setConfirmOverwrite] = useState<ImportedContentDraft | null>(null)
  const [error, setError] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const parsedPaste = useMemo(
    () => (rawText.trim() ? parseImportedText(rawText) : null),
    [rawText],
  )

  const activeDraft = tab === 'paste' ? parsedPaste : fileDraft
  const previewPlain = activeDraft ? richTextToPlainText(activeDraft.body) : ''
  const previewWords = wordCount(previewPlain)

  const handleRequestImport = (draft: ImportedContentDraft) => {
    if (hasExistingContent) {
      setConfirmOverwrite(draft)
      return
    }
    onImportDraft(draft)
    setRawText('')
    setFileDraft(null)
    setFileName(null)
    setConfirmOverwrite(null)
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    setFileDraft(null)
    setFileName(file.name)

    if (TEXT_FILE_RE.test(file.name) || file.type.startsWith('text/')) {
      try {
        const text = await file.text()
        const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ')
        const parsed = parseImportedText(text, baseName)
        setFileDraft(parsed)
        onToast(`Parsed “${file.name}” — review preview and import.`)
      } catch {
        setError('Could not read the selected text file.')
      }
      return
    }

    // Binary media or PDF/DOCX → upload as reusable MediaAsset via real API
    setUploading(true)
    try {
      const asset = await mediaService.upload({ file })
      await onUploadedMedia(asset)
      if (DOC_FILE_RE.test(file.name)) {
        onToast(
          `Uploaded “${asset.fileName}” as an attachment. Paste its body text if you want it inside the editor.`,
          'info',
        )
      } else {
        onToast(`Uploaded and attached “${asset.fileName}”.`)
      }
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to upload file.')
      setError(msg)
      onToast(msg, 'error')
    } finally {
      setUploading(false)
    }
  }

  return (
    <Card className="overflow-hidden border-brand/25">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-subtle/50 px-4 py-3">
        <div className="flex items-center gap-2">
          <Upload className="h-4 w-4 text-brand" />
          <h3 className="font-display text-sm font-bold text-ink">
            Import Existing Content
          </h3>
          <span className="hidden text-xs text-muted sm:inline">
            Populate the Master Editor after preview & confirmation
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close import panel"
          className="rounded-lg p-1 text-muted hover:bg-subtle hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-4 p-4">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'paste', label: 'Paste Text', icon: ClipboardPaste },
              { id: 'file', label: 'Upload File', icon: FileText },
              { id: 'media', label: 'Existing Media', icon: FolderOpen },
            ] as const
          ).map((item) => {
            const Icon = item.icon
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id)
                  setError('')
                  setConfirmOverwrite(null)
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                  active
                    ? 'border-brand bg-brand-soft text-brand-strong'
                    : 'border-line bg-surface text-muted hover:text-ink',
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            )
          })}
        </div>

        {tab === 'paste' && (
          <div className="space-y-3">
            <Textarea
              rows={5}
              value={rawText}
              disabled={disabled}
              onChange={(e) => {
                setRawText(e.target.value)
                setConfirmOverwrite(null)
              }}
              placeholder="Paste an existing article, press release, Markdown draft, or HTML snippet…"
              className="text-xs"
            />
          </div>
        )}

        {tab === 'file' && (
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.markdown,.html,.htm,.pdf,.docx,.doc,image/*,video/*"
              className="sr-only"
              onChange={(e) => void handleFileChange(e)}
            />
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-subtle/40 px-4 py-6 text-center">
              <FileText className="h-6 w-6 text-brand" />
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-ink">
                  {fileName ?? 'Choose a document, text draft, or media file'}
                </p>
                <p className="text-[11px] text-muted">
                  `.txt`, `.md`, `.html` extract directly into the editor · `.pdf`, `.docx`, images & videos upload to Media Library
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={Upload}
                loading={uploading}
                disabled={disabled}
                onClick={() => fileInputRef.current?.click()}
              >
                Select File
              </Button>
            </div>
            <div className="flex items-start gap-2 rounded-lg bg-subtle/60 px-3 py-2 text-[11px] text-muted">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
              <span>
                PDF/DOCX files are uploaded and attached via `/api/v1/media/upload`. Automatic body-text extraction for PDF/DOCX requires a dedicated studio import endpoint on the backend, so paste document text in the Paste Text tab when needed.
              </span>
            </div>
          </div>
        )}

        {tab === 'media' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-subtle/40 p-4">
            <div className="text-xs">
              <p className="font-semibold text-ink">Reuse uploaded media assets</p>
              <p className="text-muted">
                Browse images, videos, and documents already stored in your Media Library.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="primary"
              icon={FolderOpen}
              disabled={disabled}
              onClick={onOpenMediaPicker}
            >
              Open Media Library
            </Button>
          </div>
        )}

        {error && (
          <p role="alert" className="text-xs font-medium text-danger">
            {error}
          </p>
        )}

        {activeDraft && (
          <div className="space-y-3 rounded-xl border border-line bg-surface p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-ink">Parsed Preview</span>
              <div className="flex flex-wrap gap-1.5">
                <Badge className="bg-subtle text-muted">
                  {activeDraft.body.content.length} block
                  {activeDraft.body.content.length === 1 ? '' : 's'}
                </Badge>
                <Badge className="bg-brand-soft text-brand-strong">
                  {previewWords} {previewWords === 1 ? 'word' : 'words'}
                </Badge>
              </div>
            </div>

            {activeDraft.title && (
              <p className="font-display text-sm font-bold text-ink">
                {activeDraft.title}
              </p>
            )}
            {activeDraft.description && (
              <p className="line-clamp-2 text-muted">{activeDraft.description}</p>
            )}
            <p className="max-h-28 overflow-y-auto whitespace-pre-wrap rounded-lg bg-subtle/50 p-2.5 text-[11px] text-ink">
              {previewPlain.slice(0, 600)}
              {previewPlain.length > 600 ? '…' : ''}
            </p>

            {confirmOverwrite ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/35 bg-accent/15 p-2.5">
                <span className="font-medium text-ink">
                  Replace current headline, summary, and body in the Master Editor?
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      onImportDraft(confirmOverwrite)
                      setRawText('')
                      setFileDraft(null)
                      setFileName(null)
                      setConfirmOverwrite(null)
                    }}
                  >
                    Confirm Import
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setConfirmOverwrite(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  icon={Check}
                  disabled={disabled}
                  onClick={() => handleRequestImport(activeDraft)}
                >
                  Import into Master Editor
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  )
}
