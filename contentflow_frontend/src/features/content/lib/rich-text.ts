import type { RichTextDocument, RichTextNode } from '../types'

export const MAX_RICH_TEXT_BYTES = 256 * 1024
export const MAX_RICH_TEXT_DEPTH = 20
export const MAX_RICH_TEXT_NODES = 5_000
export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getChildrenArray(node: Record<string, unknown>): unknown[] | null {
  if (Array.isArray(node.content)) return node.content
  if (Array.isArray(node.children)) return node.children
  if (Array.isArray(node.blocks)) return node.blocks
  return null
}

/**
 * Validates that a Rich Text JSON value conforms to the backend structure,
 * byte budget, nesting depth, and node count limits.
 */
export function validateRichTextDocument(value: unknown): string | null {
  if (!isPlainObject(value)) {
    return 'Body must be a Rich Text JSON object.'
  }

  if (typeof value.type !== 'string' || value.type.trim().length === 0) {
    return 'Rich Text body must include a non-empty string "type" field (e.g. "doc").'
  }

  const rootChildren = getChildrenArray(value)
  if (!rootChildren) {
    return 'Rich Text body must include a "content", "children", or "blocks" array.'
  }

  let serializedBytes: number
  try {
    serializedBytes = new TextEncoder().encode(JSON.stringify(value)).length
  } catch {
    return 'Rich Text body must be serializable JSON.'
  }

  if (serializedBytes > MAX_RICH_TEXT_BYTES) {
    return `Rich Text body exceeds the ${MAX_RICH_TEXT_BYTES} byte limit.`
  }

  let nodeCount = 0
  const walk = (node: unknown, depth: number): string | null => {
    if (depth > MAX_RICH_TEXT_DEPTH) {
      return `Rich Text body exceeds maximum nesting depth of ${MAX_RICH_TEXT_DEPTH}.`
    }
    if (!isPlainObject(node)) {
      return 'Every Rich Text node must be a JSON object.'
    }
    nodeCount += 1
    if (nodeCount > MAX_RICH_TEXT_NODES) {
      return `Rich Text body exceeds maximum node count of ${MAX_RICH_TEXT_NODES}.`
    }
    if (typeof node.type !== 'string' || node.type.trim().length === 0) {
      return 'Every Rich Text node must have a non-empty string "type".'
    }
    if (node.text !== undefined && typeof node.text !== 'string') {
      return 'Rich Text node "text" must be a string.'
    }
    if (node.marks !== undefined) {
      if (!Array.isArray(node.marks)) {
        return 'Rich Text node "marks" must be an array.'
      }
      for (const mark of node.marks) {
        if (!isPlainObject(mark) || typeof mark.type !== 'string' || !mark.type.trim()) {
          return 'Every Rich Text mark must be an object with a string "type".'
        }
      }
    }
    if (node.attrs !== undefined && !isPlainObject(node.attrs)) {
      return 'Rich Text node "attrs" must be a JSON object.'
    }

    const children = getChildrenArray(node)
    if (node.content !== undefined && !Array.isArray(node.content)) {
      return 'Rich Text node "content" must be an array.'
    }
    if (node.children !== undefined && !Array.isArray(node.children)) {
      return 'Rich Text node "children" must be an array.'
    }
    if (node.blocks !== undefined && !Array.isArray(node.blocks)) {
      return 'Rich Text node "blocks" must be an array.'
    }

    if (children) {
      for (const child of children) {
        const err = walk(child, depth + 1)
        if (err) return err
      }
    }
    return null
  }

  for (const child of rootChildren) {
    const err = walk(child, 1)
    if (err) return err
  }

  return null
}

export function createEmptyRichTextDocument(): RichTextDocument {
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content: [] }],
  }
}

export function plainTextToRichText(text: string): RichTextDocument {
  const normalized = text.replace(/\r\n/g, '\n').trim()
  if (!normalized) return createEmptyRichTextDocument()

  const paragraphs = normalized.split(/\n{2,}/)
  return {
    type: 'doc',
    content: paragraphs.map((paragraph) => {
      const lines = paragraph.split('\n')
      const content: RichTextNode[] = []
      lines.forEach((line, idx) => {
        if (line.length > 0) {
          content.push({ type: 'text', text: line })
        }
        if (idx < lines.length - 1) {
          content.push({ type: 'hardBreak' })
        }
      })
      return { type: 'paragraph', content }
    }),
  }
}

function extractNodeText(node: RichTextNode): string {
  if (typeof node.text === 'string') return node.text
  if (node.type === 'hardBreak') return '\n'

  const children = node.content ?? node.children ?? node.blocks ?? []
  const inner = children.map(extractNodeText).join('')

  if (
    node.type === 'paragraph' ||
    node.type === 'heading' ||
    node.type === 'blockquote' ||
    node.type === 'listItem'
  ) {
    return inner ? `${inner}\n\n` : ''
  }
  return inner
}

export function richTextToPlainText(doc: unknown): string {
  if (!isPlainObject(doc)) return ''
  const children = (getChildrenArray(doc) ?? []) as RichTextNode[]
  return children
    .map(extractNodeText)
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function isRichTextEmpty(doc: unknown): boolean {
  return richTextToPlainText(doc).length === 0
}

export function normalizeSlugInput(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 160)
}

export function normalizeHashtagsInput(tags: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of tags) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    const formatted = trimmed.startsWith('#') ? trimmed : `#${trimmed}`
    const key = formatted.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(formatted.slice(0, 100))
    if (result.length >= 30) break
  }
  return result
}

export function cloneRichTextDocument(doc: RichTextDocument): RichTextDocument {
  return JSON.parse(JSON.stringify(doc)) as RichTextDocument
}
