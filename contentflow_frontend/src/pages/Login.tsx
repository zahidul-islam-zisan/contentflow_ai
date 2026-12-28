import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Eye, EyeOff, Lock, Mail, ShieldCheck, Zap } from 'lucide-react'
import { Badge, Button, Card, Field, Input } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/overlays'
import { useAuth } from '@/store/AuthContext'
import { AuthError, isMockAuth } from '@/services/auth'
import { cn } from '@/lib/utils'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const redirectTo = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({})
  const [authError, setAuthError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [successMsg, setSuccessMsg] = useState('')
  const [forgotOpen, setForgotOpen] = useState(false)

  const validate = () => {
    const next: { email?: string; password?: string } = {}
    if (!email.trim()) next.email = 'Email address is required.'
    else if (!EMAIL_RE.test(email.trim())) next.email = 'Enter a valid email address.'
    if (!password) next.password = 'Password is required.'
    setFieldErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setAuthError('')
    setSuccessMsg('')
    if (!validate()) return

    setSubmitting(true)
    try {
      await login({ email: email.trim(), password, rememberMe })
      setSuccessMsg('Signed in successfully. Redirecting to workspace…')
      setTimeout(() => navigate(redirectTo, { replace: true }), 450)
    } catch (err) {
      if (err instanceof AuthError) {
        setAuthError(err.message)
      } else {
        setAuthError('Unable to reach the authentication service. Please try again.')
      }
      setSubmitting(false)
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col justify-center overflow-hidden bg-bg px-4 py-10 sm:px-6">
      {/* Subtle ambient background accent matching Overview */}
      <div className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2">
        <div className="h-72 w-[36rem] rounded-full bg-brand/10 blur-3xl" />
      </div>

      <div className="relative mx-auto w-full max-w-[420px] animate-fadeUp">
        {/* Branding header */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="flex items-center gap-2.5">
            <span className="brand-gradient flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-card">
              <Zap className="h-5 w-5" fill="currentColor" />
            </span>
            <span className="font-display text-xl font-extrabold tracking-tight text-ink">
              ContentFlow <span className="text-brand">AI</span>
            </span>
          </div>
          <Badge className="mt-3 bg-brand-soft text-brand-strong">
            <Lock className="h-3 w-3" />
            Private Admin Workspace
          </Badge>
        </div>

        <Card className="p-6 shadow-pop sm:p-8">
          <div className="mb-6">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink">
              Welcome back
            </h1>
            <p className="mt-1.5 text-sm text-muted">
              Sign in to manage your news publishing, connected websites, and AI message automation.
            </p>
          </div>

          {authError && (
            <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-3 text-sm text-danger">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          {successMsg && (
            <div role="status" className="mb-5 flex items-start gap-2.5 rounded-xl border border-success/30 bg-success/10 px-3.5 py-3 text-sm text-success">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <Field label="Admin email">
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <Input
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="admin@dailyhorizon.news"
                  value={email}
                  disabled={submitting || !!successMsg}
                  aria-invalid={!!fieldErrors.email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    if (fieldErrors.email) setFieldErrors((f) => ({ ...f, email: undefined }))
                    if (authError) setAuthError('')
                  }}
                  className={cn('!pl-9', fieldErrors.email && 'border-danger focus:border-danger focus:ring-danger/20')}
                />
              </div>
              {fieldErrors.email && (
                <span role="alert" className="mt-1 block text-xs text-danger">
                  {fieldErrors.email}
                </span>
              )}
            </Field>

            <Field label="Password">
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <Input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  disabled={submitting || !!successMsg}
                  aria-invalid={!!fieldErrors.password}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    if (fieldErrors.password) setFieldErrors((f) => ({ ...f, password: undefined }))
                    if (authError) setAuthError('')
                  }}
                  className={cn('!pl-9 !pr-10', fieldErrors.password && 'border-danger focus:border-danger focus:ring-danger/20')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted transition-colors hover:bg-subtle hover:text-ink"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {fieldErrors.password && (
                <span role="alert" className="mt-1 block text-xs text-danger">
                  {fieldErrors.password}
                </span>
              )}
            </Field>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-muted hover:text-ink">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  disabled={submitting || !!successMsg}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-line accent-[rgb(var(--brand))]"
                />
                <span>Remember me</span>
              </label>

              <button
                type="button"
                onClick={() => setForgotOpen(true)}
                className="text-sm font-medium text-brand hover:underline"
              >
                Forgot password?
              </button>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={submitting}
              disabled={!!successMsg}
              className="mt-2 w-full"
            >
              {submitting ? 'Signing in…' : successMsg ? 'Signed in' : 'Sign In'}
            </Button>
          </form>

          {isMockAuth && (
            <p className="mt-4 rounded-lg bg-subtle px-3 py-2 text-center text-[11px] text-muted">
              UI Preview Mode: enter any valid email and a 6+ character password (use <code className="font-mono">wrong</code> to preview invalid credentials).
            </p>
          )}
        </Card>

        <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-xs text-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-success" />
          Protected single-admin workspace · ContentFlow AI
        </p>
      </div>

      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Password recovery"
        description="Single-admin workspace access"
        footer={<Button variant="primary" onClick={() => setForgotOpen(false)}>Got it</Button>}
      >
        <div className="space-y-3 text-sm text-muted">
          <p>
            This ContentFlow AI workspace is configured for single-admin access. Public self-service password resets are disabled.
          </p>
          <p>
            Once the NestJS authentication backend is connected, admin password resets can be triggered via CLI or your configured admin recovery email.
          </p>
        </div>
      </Modal>
    </div>
  )
}
