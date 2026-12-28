import type { Platform, Post, Status } from '@/types'

export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export const platformMeta: Record<Platform, { label: string; color: string; bg: string; limit: number }> = {
  facebook: { label: 'Facebook', color: '#1877F2', bg: 'rgba(24,119,242,.12)', limit: 63206 },
  instagram: { label: 'Instagram', color: '#E1306C', bg: 'rgba(225,48,108,.12)', limit: 2200 },
  linkedin: { label: 'LinkedIn', color: '#0A66C2', bg: 'rgba(10,102,194,.12)', limit: 3000 },
}

export const statusMeta: Record<Status, { label: string; cls: string; dot: string }> = {
  draft: { label: 'Draft', cls: 'bg-subtle text-muted', dot: 'bg-muted' },
  scheduled: { label: 'Scheduled', cls: 'bg-brand-soft text-brand-strong', dot: 'bg-brand' },
  published: { label: 'Published', cls: 'bg-success/10 text-success', dot: 'bg-success' },
  failed: { label: 'Failed', cls: 'bg-danger/10 text-danger', dot: 'bg-danger' },
}

export const fmtDate = (iso?: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) =>
  iso ? new Date(iso).toLocaleDateString('en-US', opts) : '—'
export const fmtTime = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '—'
export const fmtDateTime = (iso?: string) => (iso ? `${fmtDate(iso)}, ${fmtTime(iso)}` : '—')

export const timeAgo = (iso: string) => {
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.round(diff / 60000)
  if (Math.abs(m) < 1) return 'just now'
  if (m < 0) {
    const f = Math.abs(m)
    return f < 60 ? `in ${f}m` : f < 1440 ? `in ${Math.round(f / 60)}h` : `in ${Math.round(f / 1440)}d`
  }
  if (m < 60) return `${m}m ago`
  if (m < 1440) return `${Math.round(m / 60)}h ago`
  return `${Math.round(m / 1440)}d ago`
}

export const compact = (n: number) =>
  Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n)

export const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

export const postDate = (p: Post) => p.scheduledAt || p.publishedAt || p.createdAt

export const uid = () => Math.random().toString(36).slice(2, 10)

export const thumbGradient = (id: string) => {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360
  return `linear-gradient(135deg, hsl(${h} 60% 42%), hsl(${(h + 40) % 360} 55% 24%))`
}

export const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0)
