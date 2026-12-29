import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Zap } from 'lucide-react'
import { useAuth } from '@/store/AuthContext'

function AuthScreenLoader() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg text-ink" aria-busy="true" aria-label="Checking session">
      <span className="brand-gradient flex h-11 w-11 items-center justify-center rounded-2xl text-white shadow-card">
        <Zap className="h-5 w-5" fill="currentColor" />
      </span>
      <div className="flex items-center gap-2 text-sm text-muted">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand border-t-transparent" />
        Verifying workspace session…
      </div>
    </div>
  )
}

export function ProtectedRoute() {
  const { isAuthenticated, initializing } = useAuth()
  const location = useLocation()

  if (initializing) return <AuthScreenLoader />
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  return <Outlet />
}

export function PublicOnlyRoute() {
  const { isAuthenticated, initializing } = useAuth()
  const location = useLocation()
  const fromLoc = (
    location.state as {
      from?: { pathname?: string; search?: string; hash?: string }
    } | null
  )?.from
  const from = fromLoc?.pathname
    ? `${fromLoc.pathname}${fromLoc.search ?? ''}${fromLoc.hash ?? ''}`
    : '/'

  if (initializing) return <AuthScreenLoader />
  if (isAuthenticated) {
    return <Navigate to={from} replace />
  }
  return <Outlet />
}
