import { useEffect, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { ChevronsLeft, ChevronsRight, LogOut, Settings, X } from 'lucide-react'
import { navGroups } from './nav'
import { Avatar, Tooltip } from '@/components/ui/primitives'
import { Dropdown } from '@/components/ui/overlays'
import { isMockMode } from '@/services/api-client'
import { messagingService } from '@/services/messaging.service'
import { AUTOMATION_UPDATED_EVENT } from '@/features/automation/types'
import { useApp } from '@/store/AppContext'
import { useAuth } from '@/store/AuthContext'
import { cn } from '@/lib/utils'

export function Logo({ collapsed }: { collapsed?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <img
        src="/logo.png"
        alt="ContentFlow Automation"
        className="h-9 w-9 shrink-0 rounded-xl object-cover ring-1 ring-line/60 shadow-card"
      />
      {!collapsed && (
        <div className="min-w-0 leading-none">
          <span className="block truncate font-display text-[15px] font-extrabold leading-tight tracking-tight text-ink">
            ContentFlow
          </span>
          <span className="block truncate text-[11px] font-bold tracking-wide text-brand">
            Automation
          </span>
        </div>
      )}
    </div>
  )
}

export function Sidebar({ collapsed, onToggle, mobileOpen, onClose }: { collapsed: boolean; onToggle: () => void; mobileOpen: boolean; onClose: () => void }) {
  const { settings, toast, conversations } = useApp()
  const { user, logout } = useAuth()
  const [liveUnread, setLiveUnread] = useState(0)

  useEffect(() => {
    if (isMockMode) return
    let active = true
    const fetchUnread = () => {
      void messagingService
        .listConversations({ unreadOnly: true, limit: 1 })
        .then((res) => {
          if (active) setLiveUnread(res.meta.total)
        })
        .catch(() => {
          // Ignore background badge errors
        })
    }
    fetchUnread()
    window.addEventListener(AUTOMATION_UPDATED_EVENT, fetchUnread)
    return () => {
      active = false
      window.removeEventListener(AUTOMATION_UPDATED_EVENT, fetchUnread)
    }
  }, [])

  const unread = isMockMode
    ? conversations.reduce((s, c) => s + (c.unread > 0 ? 1 : 0), 0)
    : liveUnread
  const pending = isMockMode
    ? conversations.filter((c) => c.status === 'pending_approval').length
    : 0
  const displayName = isMockMode ? settings.name : (user?.name ?? settings.name)
  const displayRole = isMockMode ? settings.role : (user?.role ?? settings.role)
  const nav = useNavigate()
  return (
    <>
      {mobileOpen && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={onClose} />}
      <aside className={cn(
        'fixed inset-y-0 left-0 z-50 flex flex-col border-r border-line bg-surface transition-all duration-200 lg:static',
        collapsed ? 'lg:w-[72px]' : 'lg:w-64', 'w-64',
        mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0')}>
        <div className={cn('flex h-16 shrink-0 items-center border-b border-line px-4', collapsed ? 'lg:justify-center' : 'justify-between')}>
          <Logo collapsed={collapsed} />
          <button onClick={onClose} aria-label="Close menu" className="rounded-lg p-1.5 text-muted hover:bg-subtle lg:hidden"><X className="h-5 w-5" /></button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Primary">
          {navGroups.map((g) => (
            <div key={g.label}>
              {!collapsed ? <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted">{g.label}</p> : <div className="mx-3 mb-2 hidden h-px bg-line lg:block" />}
              <ul className="space-y-0.5">
                {g.items.map((it) => (
                  <li key={it.to}>
                    <Tooltip text={collapsed ? it.label : ''}>
                      <NavLink to={it.to} end onClick={onClose}
                        className={({ isActive }) => cn('group relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                          collapsed && 'lg:justify-center lg:px-0',
                          isActive ? 'bg-brand-soft text-brand-strong' : 'text-muted hover:bg-subtle hover:text-ink')}>
                        {({ isActive }) => (<>
                          {isActive && <span className="absolute -left-3 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-brand" />}
                          <it.icon className="h-[18px] w-[18px] shrink-0" />
                          <span className={cn('truncate', collapsed && 'lg:hidden')}>{it.label}</span>
                          {it.to === '/studio' && !collapsed && <span className="ml-auto rounded-full bg-accent/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-warning">AI</span>}
                          {it.to === '/inbox' && unread > 0 && (collapsed
                            ? <span className="absolute right-1.5 top-1 hidden h-2 w-2 rounded-full bg-danger lg:block" />
                            : <span aria-label={`${unread} unread, ${pending} pending approval`} className="ml-auto rounded-full bg-danger px-1.5 py-0.5 text-[10px] font-bold text-white">{unread}</span>)}
                        </>)}
                      </NavLink>
                    </Tooltip>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="space-y-2 border-t border-line p-3">
          <button onClick={onToggle} className="hidden w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-subtle hover:text-ink lg:flex" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <ChevronsRight className="mx-auto h-[18px] w-[18px]" /> : <><ChevronsLeft className="h-[18px] w-[18px]" />Collapse</>}
          </button>
          <Dropdown align="left" items={[
            { label: 'Account settings', icon: Settings, onClick: () => nav('/settings') },
            { label: 'Sign out', icon: LogOut, danger: true, divider: true, onClick: async () => { await logout(); toast('Signed out.', 'info'); nav('/login', { replace: true }) } },
          ]} trigger={({ toggle }) => (
            <button onClick={toggle} className={cn('flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-subtle', collapsed && 'lg:justify-center')}>
              <Avatar name={displayName} size={34} />
              <span className={cn('min-w-0', collapsed && 'lg:hidden')}>
                <span className="block truncate text-sm font-semibold">{displayName}</span>
                <span className="block truncate text-xs text-muted">{displayRole}</span>
              </span>
            </button>
          )} />
        </div>
      </aside>
    </>
  )
}
