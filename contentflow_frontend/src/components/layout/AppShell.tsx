import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { MobileSearch, Topbar } from './Topbar'
import { Toaster } from '@/components/ui/overlays'
import { Card, Skeleton } from '@/components/ui/primitives'
import { ScheduleModal } from '@/components/shared/ScheduleModal'

export function PageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <div className="space-y-2"><Skeleton className="h-8 w-64" /><Skeleton className="h-4 w-96 max-w-full" /></div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
      <div className="grid gap-4 lg:grid-cols-3"><Card className="p-5 lg:col-span-2"><Skeleton className="h-64" /></Card><Card className="p-5"><Skeleton className="h-64" /></Card></div>
    </div>
  )
}

export function AppShell() {
  const { pathname } = useLocation()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('cf:collapsed') === '1')
  const [mobile, setMobile] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => { localStorage.setItem('cf:collapsed', collapsed ? '1' : '0') }, [collapsed])
  useEffect(() => {
    setLoading(true); setMobile(false)
    const t = setTimeout(() => setLoading(false), 380)
    window.scrollTo(0, 0)
    return () => clearTimeout(t)
  }, [pathname])

  return (
    <div className="flex h-full overflow-hidden">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-brand focus:px-3 focus:py-2 focus:text-white">Skip to content</a>
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} mobileOpen={mobile} onClose={() => setMobile(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenu={() => setMobile(true)} />
        <MobileSearch />
        <main id="main" className="flex-1 overflow-y-auto overflow-x-hidden">
          <div
            key={pathname}
            className={
              pathname === '/studio'
                ? 'mx-auto w-full max-w-[1720px] animate-fadeUp p-3 sm:p-5'
                : 'mx-auto w-full max-w-[1400px] animate-fadeUp p-4 sm:p-6'
            }
          >
            {loading ? <PageSkeleton /> : <Outlet />}
          </div>
        </main>
      </div>
      <ScheduleModal />
      <Toaster />
    </div>
  )
}
