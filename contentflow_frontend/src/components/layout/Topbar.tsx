import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Bell, Bot, CalendarPlus, ChevronRight, FileText, Globe, Inbox, Menu, Pencil, Plus, Search, Settings, LogOut, Sparkles, CornerDownLeft, Trash2, type LucideIcon } from 'lucide-react'
import { allNav } from './nav'
import { Avatar, Button } from '@/components/ui/primitives'
import { Dropdown } from '@/components/ui/overlays'
import { ContentStatusBadge } from '@/features/content/components'
import type { Content } from '@/features/content/types'
import { isMockMode } from '@/services/api-client'
import { contentService } from '@/services/content.service'
import {
  NOTIFICATIONS_UPDATED_EVENT,
  notificationsService,
  type NotificationDto,
  type NotificationTone,
} from '@/services/notifications.service'
import { AUTOMATION_UPDATED_EVENT } from '@/features/automation/types'
import { PUBLISHING_UPDATED_EVENT } from '@/features/publishing/types'
import { useApp } from '@/store/AppContext'
import { useAuth } from '@/store/AuthContext'
import { cn, timeAgo } from '@/lib/utils'

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close()
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('mousedown', h); document.addEventListener('keydown', k)
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k) }
  }, [open, close])
  return ref
}

function SearchBox() {
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [contentHits, setContentHits] = useState<Content[]>([])
  const ref = useOutside(open, () => setOpen(false))
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); inputRef.current?.focus(); setOpen(true) } }
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [])

  useEffect(() => {
    const t = q.trim()
    if (!open || !t) {
      setContentHits([])
      return
    }
    let active = true
    const timer = setTimeout(() => {
      void contentService
        .list({ search: t, limit: 5 })
        .then((res) => {
          if (active) setContentHits(res.items)
        })
        .catch(() => {
          if (active) setContentHits([])
        })
    }, 180)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [q, open])

  const pages = useMemo(() => {
    const t = q.trim().toLowerCase()
    return allNav.filter((n) => !t || n.label.toLowerCase().includes(t)).slice(0, t ? 4 : 5)
  }, [q])

  const go = (to: string) => { setOpen(false); setQ(''); nav(to) }

  return (
    <div ref={ref} className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      <input ref={inputRef} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => { if (e.key === 'Enter' && q.trim()) go(`/content?q=${encodeURIComponent(q.trim())}`) }}
        placeholder="Search pages and content…" aria-label="Search"
        className="h-9 w-full rounded-lg border border-line bg-subtle pl-9 pr-14 text-sm placeholder:text-muted focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/20" />
      <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-line bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted sm:block">Ctrl K</kbd>
      {open && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-[70vh] animate-pop overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-pop">
          <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">Pages</p>
          {pages.map((n) => (
            <button key={n.to} onClick={() => go(n.to)} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-subtle"><n.icon className="h-4 w-4 text-muted" />{n.label}</button>
          ))}
          {contentHits.length > 0 && <p className="px-2.5 pb-1.5 pt-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted">Content</p>}
          {contentHits.map((c) => (
            <button key={c.id} onClick={() => go(`/content/${c.id}`)} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-subtle">
              <FileText className="h-4 w-4 shrink-0 text-muted" /><span className="min-w-0 flex-1 truncate">{c.title}</span><ContentStatusBadge status={c.status} />
            </button>
          ))}
          {q.trim() && (
            <button onClick={() => go(`/content?q=${encodeURIComponent(q.trim())}`)} className="mt-1 flex w-full items-center gap-2.5 rounded-lg border-t border-line px-2.5 py-2.5 text-left text-sm text-brand hover:bg-subtle">
              <CornerDownLeft className="h-4 w-4" />Search all content for “{q.trim()}”
            </button>
          )}
          {!pages.length && !contentHits.length && <p className="px-3 py-6 text-center text-sm text-muted">No results for “{q}”.</p>}
        </div>
      )}
    </div>
  )
}

function Notifications() {
  return isMockMode ? <MockNotifications /> : <LiveNotifications />
}

function LiveNotifications() {
  const nav = useNavigate()
  const { toast } = useApp()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<NotificationDto[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const ref = useOutside(open, () => setOpen(false))

  const load = useCallback(async () => {
    try {
      const res = await notificationsService.list({ page: 1, limit: 20 })
      setItems(res.items)
      setUnreadCount(res.unreadCount)
    } catch {
      // Keep UI quiet on background badge poll errors
    }
  }, [])

  useEffect(() => {
    void load()
    const onRefresh = () => void load()
    window.addEventListener(AUTOMATION_UPDATED_EVENT, onRefresh)
    window.addEventListener(PUBLISHING_UPDATED_EVENT, onRefresh)
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, onRefresh)
    return () => {
      window.removeEventListener(AUTOMATION_UPDATED_EVENT, onRefresh)
      window.removeEventListener(PUBLISHING_UPDATED_EVENT, onRefresh)
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, onRefresh)
    }
  }, [load])

  const toneCls: Record<NotificationTone, string> = {
    SUCCESS: 'bg-success',
    DANGER: 'bg-danger',
    WARNING: 'bg-warning',
    INFO: 'bg-brand',
  }

  const handleOpenItem = async (n: NotificationDto) => {
    if (!n.isRead) {
      try {
        await notificationsService.markRead(n.id)
        setItems((prev) =>
          prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)),
        )
        setUnreadCount((c) => Math.max(0, c - 1))
      } catch {
        // Ignore transient mark-read failure before navigation
      }
    }
    const entityType = n.entityType?.toUpperCase()
    if (entityType === 'CONVERSATION' && n.entityId) {
      setOpen(false)
      nav(`/inbox?c=${encodeURIComponent(n.entityId)}`)
    } else if (entityType === 'PUBLISHING_JOB') {
      setOpen(false)
      nav('/queue')
    } else if (entityType === 'CONTENT' && n.entityId) {
      setOpen(false)
      nav(`/content/${encodeURIComponent(n.entityId)}`)
    }
  }

  const handleMarkAll = async () => {
    try {
      await notificationsService.markAllRead()
      setItems((prev) => prev.map((x) => ({ ...x, isRead: true })))
      setUnreadCount(0)
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to mark notifications read.',
        'error',
      )
    }
  }

  const handleRemove = async (e: React.MouseEvent, id: string, wasUnread: boolean) => {
    e.stopPropagation()
    try {
      await notificationsService.remove(id)
      setItems((prev) => prev.filter((x) => x.id !== id))
      if (wasUnread) setUnreadCount((c) => Math.max(0, c - 1))
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to delete notification.',
        'error',
      )
    }
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => {
          const next = !open
          setOpen(next)
          if (next) void load()
        }}
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-ink"
      >
        <Bell className="h-[18px] w-[18px]" />
        {unreadCount > 0 && (
          <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>
      {open && (
        <div className="fixed left-3 right-3 top-16 z-50 animate-pop rounded-xl border border-line bg-surface shadow-pop sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-1.5 sm:w-96">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h4 className="font-display text-sm font-bold">Notifications</h4>
            <button
              onClick={() => void handleMarkAll()}
              disabled={!unreadCount}
              className="text-xs font-semibold text-brand disabled:text-muted"
            >
              Mark all as read
            </button>
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted">
              No notifications yet.
            </p>
          ) : (
            <ul className="max-h-96 divide-y divide-line overflow-y-auto">
              {items.map((n) => (
                <li
                  key={n.id}
                  onClick={() => void handleOpenItem(n)}
                  className={cn(
                    'flex cursor-pointer gap-3 px-4 py-3 transition-colors hover:bg-subtle/60',
                    !n.isRead && 'bg-brand-soft/40',
                  )}
                >
                  <span
                    className={cn(
                      'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                      toneCls[n.tone],
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{n.title}</p>
                    <p className="text-xs text-muted">{n.detail}</p>
                    <p className="mt-1 text-[11px] text-muted">
                      {timeAgo(n.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Delete notification"
                    onClick={(e) => void handleRemove(e, n.id, !n.isRead)}
                    className="self-start rounded p-1 text-muted hover:bg-subtle hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

function MockNotifications() {
  const { notifications, markAllRead } = useApp()
  const [open, setOpen] = useState(false)
  const ref = useOutside(open, () => setOpen(false))
  const unread = notifications.filter((n) => !n.read).length
  const tone = { success: 'bg-success', danger: 'bg-danger', info: 'bg-brand' }
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} className="relative flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-ink">
        <Bell className="h-[18px] w-[18px]" />
        {unread > 0 && <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">{unread}</span>}
      </button>
      {open && (
        <div className="fixed left-3 right-3 top-16 z-50 animate-pop rounded-xl border border-line bg-surface shadow-pop sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-1.5 sm:w-96">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h4 className="font-display text-sm font-bold">Notifications</h4>
            <button onClick={markAllRead} disabled={!unread} className="text-xs font-semibold text-brand disabled:text-muted">Mark all as read</button>
          </div>
          <ul className="max-h-96 divide-y divide-line overflow-y-auto">
            {notifications.map((n) => (
              <li key={n.id} className={cn('flex gap-3 px-4 py-3', !n.read && 'bg-brand-soft/40')}>
                <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', tone[n.tone])} />
                <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{n.title}</p><p className="text-xs text-muted">{n.detail}</p></div>
                <span className="shrink-0 text-[11px] text-muted">{n.time}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { pathname } = useLocation()
  const nav = useNavigate()
  const { settings, openSchedule, toast } = useApp()
  const { user, logout } = useAuth()
  const displayName = isMockMode ? settings.name : (user?.name ?? settings.name)
  const displayEmail = isMockMode ? settings.email : (user?.email ?? settings.email)
  const contentDetailMatch = pathname.match(/^\/content\/([^/]+)$/)
  const contentDetailId = contentDetailMatch?.[1]
  const current = contentDetailId
    ? { to: pathname, label: 'Content Detail', title: 'Content Detail', crumb: 'Content' }
    : allNav.find((n) => n.to === pathname) ?? allNav[0]

  const action: { label: string; icon: LucideIcon; run: () => void } =
    contentDetailId ? { label: 'Edit in Studio', icon: Pencil, run: () => nav(`/studio?id=${contentDetailId}`) }
    : pathname === '/' ? { label: 'Create content', icon: Sparkles, run: () => nav('/studio') }
    : pathname.startsWith('/studio') ? { label: 'My drafts', icon: FileText, run: () => nav('/content?status=DRAFT') }
    : pathname.startsWith('/content') ? { label: 'New content', icon: Plus, run: () => nav('/studio') }
    : pathname.startsWith('/media') ? { label: 'Write article', icon: Sparkles, run: () => nav('/studio') }
    : pathname === '/websites' ? { label: 'Add website', icon: Globe, run: () => nav('/websites?new=1') }
    : pathname === '/knowledge' ? { label: 'Add knowledge', icon: Plus, run: () => nav('/knowledge?new=1') }
    : pathname === '/inbox' ? { label: 'Manage automation', icon: Bot, run: () => nav('/automation') }
    : pathname.startsWith('/automation') || pathname === '/analytics/messages' ? { label: 'Open inbox', icon: Inbox, run: () => nav('/inbox') }
    : { label: 'Schedule post', icon: CalendarPlus, run: () => openSchedule() }

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur sm:px-6">
      <button onClick={onMenu} aria-label="Open menu" className="rounded-lg p-2 text-muted hover:bg-subtle lg:hidden"><Menu className="h-5 w-5" /></button>
      <div className="hidden min-w-0 shrink-0 md:block">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-xs text-muted">
          <Link to="/" className="hover:text-ink">ContentFlow</Link>
          {current.crumb && <><ChevronRight className="h-3 w-3" /><span>{current.crumb}</span></>}
          {contentDetailId && <><ChevronRight className="h-3 w-3" /><Link to="/content" className="hover:text-ink">My Content</Link></>}
          <ChevronRight className="h-3 w-3" /><span className="text-ink">{current.title}</span>
        </nav>
        <h1 className="font-display text-[17px] font-bold leading-tight">{current.title}</h1>
      </div>
      <h1 className="truncate font-display text-base font-bold md:hidden">{current.title}</h1>

      <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2 sm:gap-3">
        <div className="hidden w-full max-w-md sm:block md:ml-6"><SearchBox /></div>
        <Notifications />
        <Button variant="primary" icon={action.icon} onClick={action.run} className="hidden sm:inline-flex">{action.label}</Button>
        <Button variant="primary" size="icon" aria-label={action.label} onClick={action.run} className="sm:hidden"><action.icon className="h-4 w-4" /></Button>
        <Dropdown items={[
          { label: 'Account settings', icon: Settings, onClick: () => nav('/settings') },
          { label: 'Sign out', icon: LogOut, danger: true, divider: true, onClick: async () => { await logout(); toast('Signed out.', 'info'); nav('/login', { replace: true }) } },
        ]}
          header={<div className="border-b border-line px-2.5 pb-2 pt-1.5"><p className="text-sm font-semibold">{displayName}</p><p className="text-xs text-muted">{displayEmail}</p></div>}
          trigger={({ toggle }) => <button onClick={toggle} aria-label="Account menu" className="rounded-full ring-offset-2 ring-offset-surface transition hover:ring-2 hover:ring-brand/40"><Avatar name={displayName} size={34} /></button>} />
      </div>
    </header>
  )
}

export function MobileSearch() {
  return <div className="border-b border-line bg-surface px-4 py-2 sm:hidden"><SearchBox /></div>
}
