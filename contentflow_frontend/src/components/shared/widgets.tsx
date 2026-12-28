import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, CircleHelp, Globe, MessageCircle, MessagesSquare } from 'lucide-react'
import { Badge, Tooltip } from '@/components/ui/primitives'
import type { Channel, WebStatus } from '@/types'
import { cn } from '@/lib/utils'

export function usePagination<T>(items: T[], pageSize = 8, resetKey: unknown = '') {
  const [page, setPage] = useState(1)
  const pages = Math.max(1, Math.ceil(items.length / pageSize))
  useEffect(() => setPage(1), [resetKey])
  useEffect(() => { if (page > pages) setPage(pages) }, [page, pages])
  return { page, setPage, pages, slice: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, pageSize }
}

export function Pagination({ page, pages, total, pageSize, onChange }: { page: number; pages: number; total: number; pageSize: number; onChange: (p: number) => void }) {
  if (total <= pageSize) return null
  const from = (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm">
      <p className="text-muted">Showing <strong className="text-ink">{from}–{to}</strong> of {total}</p>
      <div className="flex items-center gap-1">
        <button aria-label="Previous page" disabled={page === 1} onClick={() => onChange(page - 1)} className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-muted hover:bg-subtle disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
        {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
          <button key={p} onClick={() => onChange(p)} aria-current={p === page ? 'page' : undefined}
            className={cn('h-8 min-w-8 rounded-lg px-2 text-xs font-semibold', p === page ? 'bg-brand text-[rgb(var(--on-brand))]' : 'text-muted hover:bg-subtle')}>{p}</button>
        ))}
        <button aria-label="Next page" disabled={page === pages} onClick={() => onChange(page + 1)} className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-muted hover:bg-subtle disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
      </div>
    </div>
  )
}

export const InfoTip = ({ text }: { text: string }) => (
  <Tooltip text={text}><button type="button" aria-label={text} className="ml-1 inline-flex align-middle text-muted hover:text-ink"><CircleHelp className="h-3.5 w-3.5" /></button></Tooltip>
)

export const channelMeta: Record<Channel, { label: string; color: string; bg: string; icon: typeof MessageCircle }> = {
  whatsapp: { label: 'WhatsApp', color: '#1FA855', bg: 'rgba(37,211,102,.14)', icon: MessageCircle },
  messenger: { label: 'Messenger', color: '#0A7CFF', bg: 'rgba(10,124,255,.12)', icon: MessagesSquare },
}
export const ChannelIcon = ({ channel, size = 28 }: { channel: Channel; size?: number }) => {
  const m = channelMeta[channel]
  return <span title={m.label} className="inline-flex shrink-0 items-center justify-center rounded-lg" style={{ width: size, height: size, background: m.bg, color: m.color }}><m.icon style={{ width: size * 0.55, height: size * 0.55 }} /></span>
}
export const ChannelBadge = ({ channel }: { channel: Channel }) => {
  const m = channelMeta[channel]
  return <Badge className="py-0.5" ><span style={{ color: m.color }} className="inline-flex items-center gap-1.5"><m.icon className="h-3.5 w-3.5" />{m.label}</span></Badge>
}
export const SiteIcon = ({ size = 36 }: { size?: number }) => (
  <span className="inline-flex shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand" style={{ width: size, height: size }}><Globe style={{ width: size * 0.55, height: size * 0.55 }} /></span>
)

const webMeta: Record<WebStatus, { label: string; cls: string; dot: string }> = {
  draft: { label: 'Draft', cls: 'bg-subtle text-muted', dot: 'bg-muted' },
  scheduled: { label: 'Scheduled', cls: 'bg-brand-soft text-brand-strong', dot: 'bg-brand' },
  publishing: { label: 'Publishing', cls: 'bg-accent/15 text-warning', dot: 'bg-accent animate-pulse' },
  published: { label: 'Published', cls: 'bg-success/10 text-success', dot: 'bg-success' },
  failed: { label: 'Failed', cls: 'bg-danger/10 text-danger', dot: 'bg-danger' },
}
export const WebStatusBadge = ({ status }: { status: WebStatus }) => {
  const m = webMeta[status]
  return <Badge className={m.cls}><span className={cn('h-1.5 w-1.5 rounded-full', m.dot)} />{m.label}</Badge>
}
