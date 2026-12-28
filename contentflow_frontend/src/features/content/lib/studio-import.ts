import type { RichTextDocument, RichTextNode } from '../types'
import { createEmptyRichTextDocument } from './rich-text'

export interface ImportedContentDraft {
  title: string
  description: string
  body: RichTextDocument
}

function paragraphNode(text: string): RichTextNode {
  return {
    type: 'paragraph',
    content: [{ type: 'text', text }],
  }
}

function headingNode(level: 2 | 3, text: string): RichTextNode {
  return {
    type: 'heading',
    attrs: { level },
    content: [{ type: 'text', text }],
  }
}

function stripInlineMarkdown(line: string): string {
  return line
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .trim()
}

function htmlToStructuredText(html: string): string {
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  }
  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')
  // Drop non-content tags
  doc.querySelectorAll('script, style, noscript, iframe, object, embed').forEach((el) => el.remove())

  const lines: string[] = []
  const walk = (el: Element) => {
    const tag = el.tagName.toLowerCase()
    if (tag === 'h1') {
      const txt = el.textContent?.trim()
      if (txt) lines.push(`# ${txt}`)
      return
    }
    if (tag === 'h2') {
      const txt = el.textContent?.trim()
      if (txt) lines.push(`## ${txt}`)
      return
    }
    if (tag === 'h3' || tag === 'h4') {
      const txt = el.textContent?.trim()
      if (txt) lines.push(`### ${txt}`)
      return
    }
    if (tag === 'blockquote') {
      const txt = el.textContent?.trim()
      if (txt) lines.push(`> ${txt}`)
      return
    }
    if (tag === 'ul') {
      el.querySelectorAll(':scope > li').forEach((li) => {
        const txt = li.textContent?.trim()
        if (txt) lines.push(`- ${txt}`)
      })
      lines.push('')
      return
    }
    if (tag === 'ol') {
      el.querySelectorAll(':scope > li').forEach((li, i) => {
        const txt = li.textContent?.trim()
        if (txt) lines.push(`${i + 1}. ${txt}`)
      })
      lines.push('')
      return
    }
    if (tag === 'p' || tag === 'div' || tag === 'article' || tag === 'section' || tag === 'main') {
      const hasBlockChildren = Array.from(el.children).some((child) =>
        ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'blockquote', 'article', 'section'].includes(
          child.tagName.toLowerCase(),
        ),
      )
      if (hasBlockChildren) {
        Array.from(el.children).forEach(walk)
        return
      }
      const txt = el.textContent?.trim()
      if (txt) {
        lines.push(txt)
        lines.push('')
      }
      return
    }
    Array.from(el.children).forEach(walk)
  }

  Array.from(doc.body.children).forEach(walk)
  if (!lines.length) {
    return doc.body.textContent?.trim() ?? ''
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/**
 * Parses pasted plain text, Markdown, or HTML into a structured ContentFlow
 * RichTextDocument with extracted headline and short summary.
 */
export function parseImportedText(
  raw: string,
  fallbackTitle = '',
): ImportedContentDraft {
  const looksLikeHtml = /<(?:!doctype|html|body|p|div|h[1-6]|ul|ol|article|br)\b/i.test(raw)
  const normalized = (looksLikeHtml ? htmlToStructuredText(raw) : raw)
    .replace(/\r\n/g, '\n')
    .trim()

  if (!normalized) {
    return {
      title: fallbackTitle.trim().slice(0, 280),
      description: '',
      body: createEmptyRichTextDocument(),
    }
  }

  const lines = normalized.split('\n')
  const nodes: RichTextNode[] = []
  let extractedTitle = fallbackTitle.trim()
  let usedFirstLineAsTitle = false

  let bulletBuffer: string[] = []
  let orderedBuffer: string[] = []
  let quoteBuffer: string[] = []
  let paraBuffer: string[] = []

  const flushBullet = () => {
    if (!bulletBuffer.length) return
    nodes.push({
      type: 'bulletList',
      content: bulletBuffer.map((item) => ({
        type: 'listItem',
        content: [paragraphNode(stripInlineMarkdown(item))],
      })),
    })
    bulletBuffer = []
  }

  const flushOrdered = () => {
    if (!orderedBuffer.length) return
    nodes.push({
      type: 'orderedList',
      content: orderedBuffer.map((item) => ({
        type: 'listItem',
        content: [paragraphNode(stripInlineMarkdown(item))],
      })),
    })
    orderedBuffer = []
  }

  const flushQuote = () => {
    if (!quoteBuffer.length) return
    nodes.push({
      type: 'blockquote',
      content: [paragraphNode(stripInlineMarkdown(quoteBuffer.join(' ')))],
    })
    quoteBuffer = []
  }

  const flushPara = () => {
    if (!paraBuffer.length) return
    const text = stripInlineMarkdown(paraBuffer.join(' ').replace(/\s+/g, ' '))
    if (text) nodes.push(paragraphNode(text))
    paraBuffer = []
  }

  const flushAll = () => {
    flushPara()
    flushBullet()
    flushOrdered()
    flushQuote()
  }

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i]
    const trimmed = rawLine.trim()

    if (!trimmed) {
      flushAll()
      continue
    }

    const hMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed)
    if (hMatch) {
      flushAll()
      const level = hMatch[1].length
      const headingText = stripInlineMarkdown(hMatch[2])
      if (level === 1 && !usedFirstLineAsTitle) {
        extractedTitle = headingText.slice(0, 280)
        usedFirstLineAsTitle = true
        continue
      }
      nodes.push(headingNode(level === 3 ? 3 : 2, headingText))
      continue
    }

    const bulletMatch = /^[-*•]\s+(.+)$/.exec(trimmed)
    if (bulletMatch) {
      flushPara()
      flushOrdered()
      flushQuote()
      bulletBuffer.push(bulletMatch[1])
      continue
    }

    const orderedMatch = /^\d+[.)]\s+(.+)$/.exec(trimmed)
    if (orderedMatch) {
      flushPara()
      flushBullet()
      flushQuote()
      orderedBuffer.push(orderedMatch[1])
      continue
    }

    const quoteMatch = /^>\s*(.+)$/.exec(trimmed)
    if (quoteMatch) {
      flushPara()
      flushBullet()
      flushOrdered()
      quoteBuffer.push(quoteMatch[1])
      continue
    }

    // Use first standalone short line as headline when no explicit title exists
    if (
      !extractedTitle &&
      !usedFirstLineAsTitle &&
      nodes.length === 0 &&
      paraBuffer.length === 0 &&
      trimmed.length <= 140 &&
      lines.length > 1
    ) {
      extractedTitle = stripInlineMarkdown(trimmed).slice(0, 280)
      usedFirstLineAsTitle = true
      continue
    }

    flushBullet()
    flushOrdered()
    flushQuote()
    paraBuffer.push(trimmed)
  }
  flushAll()

  const firstParagraphNode = nodes.find((n) => n.type === 'paragraph')
  const firstParagraphText =
    firstParagraphNode?.content?.map((c) => c.text ?? '').join('') ?? ''
  const sentenceMatch = /^(.+?[.!?।])(?:\s|$)/.exec(firstParagraphText.trim())
  const summarySource = sentenceMatch ? sentenceMatch[1] : firstParagraphText

  return {
    title: extractedTitle.slice(0, 280),
    description: summarySource.trim().slice(0, 300),
    body: {
      type: 'doc',
      content: nodes.length > 0 ? nodes : [paragraphNode(normalized)],
    },
  }
}

/* -------------------------- Timezone Scheduling --------------------------- */

export interface TimezoneOption {
  value: string
  label: string
}

export const TIMEZONE_OPTIONS: TimezoneOption[] = [
  { value: 'Asia/Dhaka', label: 'Asia/Dhaka (UTC+06:00)' },
  { value: 'UTC', label: 'UTC (UTC+00:00)' },
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (UTC+05:30)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (UTC+08:00)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'America/New_York', label: 'America/New_York (ET)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PT)' },
]

function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
  const parts = dtf.formatToParts(date)
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0)
  const hour = get('hour') === 24 ? 0 : get('hour')
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    hour,
    get('minute'),
    get('second'),
  )
  return asUtc - date.getTime()
}

/**
 * Converts a YYYY-MM-DD date and HH:mm time interpreted in the given IANA
 * timezone into a UTC ISO-8601 string without extra dependencies.
 */
export function zonedDateTimeToIso(
  dateStr: string,
  timeStr: string,
  timeZone: string,
): string | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  const tm = /^(\d{2}):(\d{2})$/.exec(timeStr.trim())
  if (!dm || !tm) return null

  const year = Number(dm[1])
  const month = Number(dm[2])
  const day = Number(dm[3])
  const hour = Number(tm[1])
  const minute = Number(tm[2])

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    return null
  }

  try {
    const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0)
    const offset1 = getTimeZoneOffsetMs(new Date(naiveUtcMs), timeZone)
    const candidate = new Date(naiveUtcMs - offset1)
    // Second pass handles DST boundary transitions cleanly
    const offset2 = getTimeZoneOffsetMs(candidate, timeZone)
    return new Date(naiveUtcMs - offset2).toISOString()
  } catch {
    return null
  }
}

export function getDefaultDhakaSchedule(): {
  date: string
  time: string
  timeZone: string
} {
  const timeZone = 'Asia/Dhaka'
  const target = new Date(Date.now() + 60 * 60_000)
  // Round to nearest 5 minutes for neat UX
  const roundedMs = Math.ceil(target.getTime() / (5 * 60_000)) * (5 * 60_000)
  const rounded = new Date(roundedMs)

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(rounded)

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00'
  const hh = get('hour') === '24' ? '00' : get('hour')
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${hh}:${get('minute')}`,
    timeZone,
  }
}
