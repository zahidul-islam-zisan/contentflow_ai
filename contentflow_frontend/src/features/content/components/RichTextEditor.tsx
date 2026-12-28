import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import LinkExtension from '@tiptap/extension-link'
import {
  Bold,
  Check,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Pilcrow,
  Quote,
  Redo2,
  Undo2,
  Unlink,
  X,
} from 'lucide-react'
import { Button, Tooltip } from '@/components/ui/primitives'
import { cn, wordCount } from '@/lib/utils'
import {
  createEmptyRichTextDocument,
  MAX_RICH_TEXT_BYTES,
  richTextToPlainText,
  validateRichTextDocument,
} from '../lib/rich-text'
import type { RichTextDocument } from '../types'

interface RichTextEditorProps {
  value: RichTextDocument
  onChange?: (doc: RichTextDocument) => void
  /** Increment or pass a content/version identifier when loading external data into the editor. */
  contentKey?: string
  readOnly?: boolean
  placeholder?: string
  minHeightClass?: string
  error?: string
  className?: string
}

function isSafeLinkUrl(url: string): boolean {
  const trimmed = url.trim()
  if (!trimmed) return false
  if (trimmed.startsWith('/')) return true
  try {
    const parsed = new URL(trimmed)
    return (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'mailto:'
    )
  } catch {
    return false
  }
}

function ToolbarButton({
  active,
  disabled,
  label,
  onClick,
  children,
}: {
  active?: boolean
  disabled?: boolean
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip text={label}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        disabled={disabled}
        onClick={onClick}
        className={cn(
          'inline-flex h-8 w-8 items-center justify-center rounded-md text-xs font-semibold transition-colors disabled:pointer-events-none disabled:opacity-40',
          active
            ? 'bg-brand-soft text-brand-strong'
            : 'text-muted hover:bg-subtle hover:text-ink',
        )}
      >
        {children}
      </button>
    </Tooltip>
  )
}

export function RichTextEditor({
  value,
  onChange,
  contentKey,
  readOnly = false,
  placeholder = 'Write or paste your news article or social post content…',
  minHeightClass = 'min-h-[260px]',
  error,
  className,
}: RichTextEditorProps) {
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')
  const [linkErr, setLinkErr] = useState('')

  const initialDoc = useMemo(
    () => (value?.type ? value : createEmptyRichTextDocument()),
    [value],
  )

  const plainText = useMemo(() => richTextToPlainText(value), [value])
  const words = useMemo(() => wordCount(plainText), [plainText])
  const byteSize = useMemo(() => {
    try {
      return new TextEncoder().encode(JSON.stringify(value)).length
    } catch {
      return 0
    }
  }, [value])

  const structuralError = useMemo(
    () => (readOnly ? null : validateRichTextDocument(value)),
    [readOnly, value],
  )

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({
          heading: { levels: [2, 3] },
        }),
        LinkExtension.configure({
          openOnClick: readOnly,
          autolink: true,
          linkOnPaste: true,
          HTMLAttributes: {
            rel: 'noopener noreferrer nofollow',
            target: '_blank',
          },
        }),
      ],
      content: initialDoc,
      editable: !readOnly,
      editorProps: {
        attributes: {
          class: cn(
            'rich-text-content focus:outline-none',
            !readOnly && `${minHeightClass} px-4 py-3`,
          ),
          'data-placeholder': placeholder,
        },
      },
      onUpdate({ editor: ed }) {
        onChange?.(ed.getJSON() as RichTextDocument)
      },
    },
    [readOnly],
  )

  useEffect(() => {
    if (!editor || contentKey === undefined) return
    const next = value?.type ? value : createEmptyRichTextDocument()
    editor.commands.setContent(next, false)
  }, [editor, contentKey]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!editor || !readOnly) return
    const next = value?.type ? value : createEmptyRichTextDocument()
    editor.commands.setContent(next, false)
  }, [editor, readOnly, value])

  useEffect(() => {
    if (!editor) return
    const el = editor.view.dom
    el.setAttribute('data-empty', plainText.length === 0 ? 'true' : 'false')
    el.setAttribute('data-placeholder', placeholder)
  }, [editor, plainText, placeholder])

  const openLinkPopover = () => {
    if (!editor) return
    const currentHref = (editor.getAttributes('link').href as string | undefined) ?? ''
    setLinkUrl(currentHref)
    setLinkErr('')
    setLinkOpen(true)
  }

  const applyLink = () => {
    if (!editor) return
    const trimmed = linkUrl.trim()
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
      setLinkOpen(false)
      return
    }
    const candidate = /^[a-zA-Z]+:|^[/]/.test(trimmed)
      ? trimmed
      : `https://${trimmed}`
    if (!isSafeLinkUrl(candidate)) {
      setLinkErr('Enter a valid http(s), mailto, or relative URL.')
      return
    }
    editor
      .chain()
      .focus()
      .extendMarkRange('link')
      .setLink({ href: candidate })
      .run()
    setLinkOpen(false)
    setLinkErr('')
  }

  if (readOnly) {
    return (
      <div className={cn('rich-text-wrapper', className)}>
        <EditorContent editor={editor} />
      </div>
    )
  }

  const pct = Math.min(100, Math.round((byteSize / MAX_RICH_TEXT_BYTES) * 100))

  return (
    <div
      className={cn(
        'overflow-hidden rounded-xl border bg-surface transition-colors focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20',
        error || structuralError ? 'border-danger' : 'border-line',
        className,
      )}
    >
      {/* Formatting toolbar */}
      <div
        role="toolbar"
        aria-label="Rich text formatting"
        className="flex flex-wrap items-center gap-0.5 border-b border-line bg-subtle/60 px-2 py-1.5"
      >
        <ToolbarButton
          label="Paragraph"
          active={editor?.isActive('paragraph')}
          disabled={!editor}
          onClick={() => editor?.chain().focus().setParagraph().run()}
        >
          <Pilcrow className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Heading 2"
          active={editor?.isActive('heading', { level: 2 })}
          disabled={!editor}
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 2 }).run()
          }
        >
          <Heading2 className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Heading 3"
          active={editor?.isActive('heading', { level: 3 })}
          disabled={!editor}
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 3 }).run()
          }
        >
          <Heading3 className="h-4 w-4" />
        </ToolbarButton>

        <span className="mx-1 h-4 w-px bg-line" aria-hidden />

        <ToolbarButton
          label="Bold"
          active={editor?.isActive('bold')}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Bold className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Italic"
          active={editor?.isActive('italic')}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <Italic className="h-4 w-4" />
        </ToolbarButton>

        <span className="mx-1 h-4 w-px bg-line" aria-hidden />

        <ToolbarButton
          label="Bullet list"
          active={editor?.isActive('bulletList')}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          <List className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Numbered list"
          active={editor?.isActive('orderedList')}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Blockquote"
          active={editor?.isActive('blockquote')}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
        >
          <Quote className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Insert or edit link"
          active={editor?.isActive('link') || linkOpen}
          disabled={!editor}
          onClick={openLinkPopover}
        >
          <Link2 className="h-4 w-4" />
        </ToolbarButton>
        {editor?.isActive('link') && (
          <ToolbarButton
            label="Remove link"
            onClick={() => editor.chain().focus().unsetLink().run()}
          >
            <Unlink className="h-4 w-4" />
          </ToolbarButton>
        )}

        <div className="ml-auto flex items-center gap-0.5">
          <ToolbarButton
            label="Undo"
            disabled={!editor?.can().undo()}
            onClick={() => editor?.chain().focus().undo().run()}
          >
            <Undo2 className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label="Redo"
            disabled={!editor?.can().redo()}
            onClick={() => editor?.chain().focus().redo().run()}
          >
            <Redo2 className="h-4 w-4" />
          </ToolbarButton>
        </div>
      </div>

      {/* Inline link URL editor */}
      {linkOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-subtle/40 px-3 py-2">
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => {
              setLinkUrl(e.target.value)
              setLinkErr('')
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                applyLink()
              } else if (e.key === 'Escape') {
                setLinkOpen(false)
              }
            }}
            placeholder="https://example.com/article"
            aria-label="Link URL"
            className="input !h-8 flex-1 min-w-[200px] !py-1 text-xs"
            autoFocus
          />
          <Button size="sm" variant="primary" icon={Check} onClick={applyLink}>
            Apply
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={X}
            onClick={() => setLinkOpen(false)}
          >
            Cancel
          </Button>
          {linkErr && (
            <span className="w-full text-xs text-danger">{linkErr}</span>
          )}
        </div>
      )}

      {/* Editor surface */}
      <EditorContent editor={editor} />

      {/* Footer status & validation */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-subtle/40 px-3 py-1.5 text-[11px] text-muted">
        <span className="flex items-center gap-2.5">
          <span>
            {words} {words === 1 ? 'word' : 'words'}
          </span>
          <span aria-hidden className="text-line">·</span>
          <span>
            {plainText.length.toLocaleString()}{' '}
            {plainText.length === 1 ? 'char' : 'chars'}
          </span>
        </span>
        <span className={cn(pct > 90 && 'font-semibold text-warning')}>
          {Math.round(byteSize / 1024)} / {Math.round(MAX_RICH_TEXT_BYTES / 1024)} KB ({pct}%)
        </span>
      </div>
      {(error || structuralError) && (
        <p role="alert" className="border-t border-danger/20 bg-danger/10 px-3 py-1.5 text-xs text-danger">
          {error ?? structuralError}
        </p>
      )}
    </div>
  )
}

export function RichTextViewer({
  value,
  className,
}: {
  value: RichTextDocument
  className?: string
}) {
  return <RichTextEditor value={value} readOnly className={className} />
}
