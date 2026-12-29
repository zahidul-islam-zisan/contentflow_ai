import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/overlays'
import { useAuth } from '@/store/AuthContext'
import { AuthError, isMockAuth } from '@/services/auth'
import { cn } from '@/lib/utils'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function MountainSunsetBackdrop() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1920 1080"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none fixed inset-0 h-full w-full select-none"
    >
      <defs>
        <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#a32488" />
          <stop offset="28%" stopColor="#cf368d" />
          <stop offset="52%" stopColor="#eb5497" />
          <stop offset="72%" stopColor="#f88ca5" />
          <stop offset="100%" stopColor="#ffd1b3" />
        </linearGradient>

        <radialGradient id="horizonGlow" cx="50%" cy="46%" r="36%">
          <stop offset="0%" stopColor="#ffdec0" stopOpacity="0.92" />
          <stop offset="42%" stopColor="#ff9fb0" stopOpacity="0.52" />
          <stop offset="100%" stopColor="#e43c92" stopOpacity="0" />
        </radialGradient>

        <linearGradient id="lakeGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f27ba3" />
          <stop offset="28%" stopColor="#c4458e" />
          <stop offset="68%" stopColor="#772674" />
          <stop offset="100%" stopColor="#3c1b5f" />
        </linearGradient>

        <linearGradient id="farRidgeL" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#c9498f" />
          <stop offset="100%" stopColor="#942d7c" />
        </linearGradient>

        <linearGradient id="midRidgeL" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#9d3483" />
          <stop offset="100%" stopColor="#65216b" />
        </linearGradient>

        <linearGradient id="midRidgeR" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#a23986" />
          <stop offset="100%" stopColor="#6b226d" />
        </linearGradient>

        <linearGradient id="nearSlopeL" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#732775" />
          <stop offset="100%" stopColor="#3e1d5f" />
        </linearGradient>

        <linearGradient id="nearSlopeR" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7a2978" />
          <stop offset="100%" stopColor="#3a1c5c" />
        </linearGradient>

        <linearGradient id="foreHill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3e1e63" />
          <stop offset="100%" stopColor="#252059" />
        </linearGradient>

        <linearGradient id="foreBase" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2c1d5a" />
          <stop offset="100%" stopColor="#211d52" />
        </linearGradient>
      </defs>

      {/* Sunset Sky */}
      <rect width="1920" height="720" fill="url(#skyGrad)" />
      <rect width="1920" height="720" fill="url(#horizonGlow)" />

      {/* Distant misty horizon range */}
      <path
        d="M0 470 L95 452 L195 462 L290 444 L405 466 L515 438 L645 470 L785 450 L920 474 L1065 446 L1195 468 L1340 434 L1485 464 L1625 436 L1760 458 L1920 440 L1920 720 L0 720 Z"
        fill="#ea669e"
        opacity="0.58"
      />

      {/* Far mountain ridge */}
      <path
        d="M0 415 L78 446 L158 468 L268 418 L345 385 L408 355 L465 376 L545 426 L635 454 L760 442 L855 468 L985 456 L1120 472 L1245 448 L1380 412 L1470 370 L1535 352 L1625 382 L1710 344 L1790 368 L1920 278 L1920 720 L0 720 Z"
        fill="url(#farRidgeL)"
        opacity="0.88"
      />

      {/* Secondary sunlit ridge peaks */}
      <path
        d="M0 375 L58 408 L130 438 L225 404 L305 438 L420 400 L505 442 L615 480 L765 484 L925 496 L1095 492 L1240 462 L1365 408 L1445 390 L1560 416 L1650 388 L1750 406 L1840 368 L1920 340 L1920 720 L0 720 Z"
        fill="url(#midRidgeL)"
        opacity="0.92"
      />

      {/* Right mid-mountain mass */}
      <path
        d="M1110 520 L1235 462 L1335 418 L1455 402 L1565 430 L1690 378 L1815 404 L1920 352 L1920 760 L1110 760 Z"
        fill="url(#midRidgeR)"
        opacity="0.9"
      />

      {/* Reflective Mountain Lake Valley */}
      <path d="M0 540 L1920 540 L1920 1080 L0 1080 Z" fill="url(#lakeGrad)" />

      {/* Subtle lake sunset sheen */}
      <ellipse cx="980" cy="645" rx="340" ry="70" fill="#f98cae" opacity="0.22" />
      <ellipse cx="965" cy="705" rx="280" ry="42" fill="#e65c97" opacity="0.18" />

      {/* Left steep shoreline mountain */}
      <path
        d="M0 448 L92 478 L195 524 L315 568 L412 586 L496 632 L580 656 L660 698 L720 745 L792 805 L815 860 L0 860 Z"
        fill="url(#nearSlopeL)"
      />

      {/* Right steep shoreline mountain */}
      <path
        d="M1920 432 L1785 486 L1655 538 L1530 572 L1435 612 L1328 638 L1240 676 L1145 734 L1065 802 L1020 860 L1920 860 Z"
        fill="url(#nearSlopeR)"
      />

      {/* Inner valley peninsula reflection left */}
      <path
        d="M0 640 L140 662 L275 688 L420 706 L535 732 L630 768 L740 822 L800 880 L0 880 Z"
        fill="#5b226c"
        opacity="0.88"
      />

      {/* Inner valley peninsula reflection right */}
      <path
        d="M1920 622 L1760 656 L1600 688 L1455 714 L1320 748 L1200 792 L1095 852 L1045 890 L1920 890 Z"
        fill="#532067"
        opacity="0.9"
      />

      {/* Far pine silhouette layer (left) */}
      <path
        d="M0 1080 L0 795 L18 762 L32 798 L48 748 L64 794 L82 768 L98 806 L118 756 L136 802 L152 778 L168 812 L190 770 L206 814 L224 786 L242 820 L262 782 L278 824 L298 796 L316 832 L338 804 L354 838 L374 812 L392 848 L412 820 L432 856 L454 826 L474 862 L494 842 L516 876 L540 854 L564 888 L590 868 L616 902 L644 880 L674 912 L706 892 L740 924 L780 906 L825 938 L875 928 L930 956 L985 950 L1055 964 L1120 936 L1180 946 L1235 908 L1280 928 L1315 882 L1348 914 L1382 868 L1412 904 L1445 856 L1474 896 L1504 846 L1532 886 L1560 832 L1588 874 L1616 818 L1644 862 L1672 806 L1700 848 L1730 794 L1758 836 L1788 784 L1816 826 L1848 776 L1876 818 L1904 764 L1920 798 L1920 1080 Z"
        fill="#3e1e63"
      />

      {/* Deep foreground evergreen hill (left & right curving) */}
      <path
        d="M0 890 Q280 865 560 918 Q840 970 1120 960 Q1480 945 1920 875 L1920 1080 L0 1080 Z"
        fill="url(#foreHill)"
      />

      {/* Foreground pine tree spikes */}
      <path
        d="M0 1080 L0 880 L22 838 L42 886 L66 826 L88 884 L112 850 L132 894 L158 842 L180 896 L206 862 L228 906 L254 854 L276 908 L302 872 L328 918 L356 882 L382 924 L412 892 L438 932 L468 904 L496 944 L528 922 L560 956 L600 940 L640 972 L695 964 L760 982 L1190 982 L1255 954 L1305 970 L1352 926 L1388 958 L1428 908 L1462 946 L1496 894 L1528 936 L1560 880 L1590 924 L1622 868 L1652 914 L1684 856 L1712 902 L1744 842 L1774 892 L1806 832 L1834 880 L1866 822 L1896 870 L1920 826 L1920 1080 Z"
        fill="url(#foreBase)"
      />
    </svg>
  )
}

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const fromLoc = (
    location.state as {
      from?: { pathname?: string; search?: string; hash?: string }
    } | null
  )?.from
  const redirectTo = fromLoc?.pathname
    ? `${fromLoc.pathname}${fromLoc.search ?? ''}${fromLoc.hash ?? ''}`
    : '/'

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

  const handleReset = () => {
    if (submitting || successMsg) return
    setEmail('')
    setPassword('')
    setFieldErrors({})
    setAuthError('')
    setSuccessMsg('')
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setAuthError('')
    setSuccessMsg('')
    if (!validate()) return

    setSubmitting(true)
    try {
      await login({ email: email.trim(), password, rememberMe })
      setSuccessMsg('Signed in successfully. Redirecting…')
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
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#211d52] px-4 py-10 sm:px-6">
      <MountainSunsetBackdrop />

      {/* Centered Frosted Glass Login Card */}
      <div className="relative z-10 w-full max-w-[390px] animate-fadeUp">
        <div
          className={cn(
            'relative rounded-[20px] border border-white/60 bg-white/15 px-8 pb-10 pt-11',
            'shadow-[0_24px_60px_rgba(24,14,56,0.38)] ring-1 ring-inset ring-white/25',
            'backdrop-blur-[14px] sm:px-9',
          )}
        >
          {/* Top-right square glass clear button */}
          <button
            type="button"
            onClick={handleReset}
            aria-label="Clear login form"
            title="Clear form"
            className="absolute right-4 top-4 flex h-7 w-7 items-center justify-center rounded-[6px] border border-white/75 text-white/90 transition-colors hover:bg-white/20 focus-visible:outline-white"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>

          <img
            src="/logo.png"
            alt="ContentFlow Automation"
            className="mx-auto mb-3 h-14 w-auto rounded-xl object-contain shadow-[0_8px_24px_rgba(18,12,48,0.35)] ring-1 ring-white/40"
          />

          <h1 className="mb-9 text-center font-display text-[28px] font-bold tracking-tight text-[#191547]">
            Login
          </h1>

          {authError && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2 rounded-xl border border-red-900/20 bg-white/65 px-3 py-2.5 text-xs font-medium text-red-900 backdrop-blur-sm"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
              <span>{authError}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="mb-5 flex items-start gap-2 rounded-xl border border-emerald-900/20 bg-white/65 px-3 py-2.5 text-xs font-medium text-emerald-950 backdrop-blur-sm"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-6">
            {/* Email underlined input */}
            <div>
              <div className="relative flex items-center">
                <input
                  id="login-email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="Email"
                  aria-label="Admin email"
                  value={email}
                  disabled={submitting || !!successMsg}
                  aria-invalid={!!fieldErrors.email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    if (fieldErrors.email) setFieldErrors((f) => ({ ...f, email: undefined }))
                    if (authError) setAuthError('')
                  }}
                  className={cn(
                    'login-glass-input w-full border-0 border-b border-[#24194a]/45 pb-2.5 pr-9 pt-1 text-[15px] font-medium text-[#191547]',
                    'placeholder:text-[#2a1d52]/80 transition-colors focus:border-[#191547] focus:outline-none',
                    'disabled:opacity-60',
                    fieldErrors.email && 'border-red-800/80 focus:border-red-900',
                  )}
                />
                <Mail
                  className="pointer-events-none absolute right-0.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#24194a]/75"
                  strokeWidth={1.75}
                />
              </div>
              {fieldErrors.email && (
                <span role="alert" className="mt-1.5 block text-xs font-semibold text-[#5e0c25]">
                  {fieldErrors.email}
                </span>
              )}
            </div>

            {/* Password underlined input */}
            <div>
              <div className="relative flex items-center">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  placeholder="Password"
                  aria-label="Password"
                  value={password}
                  disabled={submitting || !!successMsg}
                  aria-invalid={!!fieldErrors.password}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    if (fieldErrors.password) setFieldErrors((f) => ({ ...f, password: undefined }))
                    if (authError) setAuthError('')
                  }}
                  className={cn(
                    'login-glass-input w-full border-0 border-b border-[#24194a]/45 pb-2.5 pr-16 pt-1 text-[15px] font-medium text-[#191547]',
                    'placeholder:text-[#2a1d52]/80 transition-colors focus:border-[#191547] focus:outline-none',
                    'disabled:opacity-60',
                    fieldErrors.password && 'border-red-800/80 focus:border-red-900',
                  )}
                />
                <div className="absolute right-0.5 top-1/2 flex -translate-y-1/2 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="rounded p-0.5 text-[#24194a]/70 transition-colors hover:text-[#191547] focus-visible:outline-white"
                  >
                    {showPassword ? (
                      <EyeOff className="h-[17px] w-[17px]" strokeWidth={1.75} />
                    ) : (
                      <Eye className="h-[17px] w-[17px]" strokeWidth={1.75} />
                    )}
                  </button>
                  <Lock
                    className="pointer-events-none h-[18px] w-[18px] text-[#24194a]/75"
                    strokeWidth={1.75}
                  />
                </div>
              </div>
              {fieldErrors.password && (
                <span role="alert" className="mt-1.5 block text-xs font-semibold text-[#5e0c25]">
                  {fieldErrors.password}
                </span>
              )}
            </div>

            {/* Remember me & Forgot Password */}
            <div className="flex items-center justify-between gap-2 pt-0.5 text-[13px] text-[#1f1642]">
              <label className="inline-flex cursor-pointer items-center gap-2 select-none hover:text-[#120d2d]">
                <span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    disabled={submitting || !!successMsg}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="peer sr-only"
                  />
                  <span
                    className={cn(
                      'flex h-4 w-4 items-center justify-center rounded-[4px] border border-white/80 bg-white/85 transition-colors',
                      'peer-checked:bg-white peer-focus-visible:ring-2 peer-focus-visible:ring-white/75',
                    )}
                  >
                    {rememberMe && <Check className="h-3 w-3 text-[#513478]" strokeWidth={3} />}
                  </span>
                </span>
                <span className="font-medium">Remember me</span>
              </label>

              <button
                type="button"
                onClick={() => setForgotOpen(true)}
                className="font-medium text-[#1f1642] transition-opacity hover:underline hover:opacity-80 focus-visible:outline-white"
              >
                Forget Password
              </button>
            </div>

            {/* Deep purple primary Login button */}
            <button
              type="submit"
              disabled={submitting || !!successMsg}
              className={cn(
                'mt-2 flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#513478] py-3 text-[15px] font-semibold text-white',
                'shadow-[0_8px_20px_rgba(37,18,68,0.35)] transition-all hover:bg-[#412764] active:scale-[0.99]',
                'focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-70',
              )}
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? 'Logging in…' : successMsg ? 'Signed in' : 'Login'}
            </button>
          </form>

          {isMockAuth && (
            <p className="mt-4 rounded-lg bg-white/30 px-3 py-2 text-center text-[11px] font-medium text-[#1f1642] backdrop-blur-sm">
              UI Preview Mode: enter any valid email and 6+ char password (use{' '}
              <code className="font-mono font-semibold">wrong</code> to test error state).
            </p>
          )}

          {/* Single-admin workspace footer (no public registration) */}
          <p className="mt-6 text-center text-[13px] font-medium text-[#1f1642]">
            ContentFlow Automation · <span className="font-bold text-[#140e38]">Admin Workspace</span>
          </p>
        </div>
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
            This ContentFlow Automation workspace is configured for single-admin access. Public self-service password resets are disabled.
          </p>
          <p>
            Admin password resets can be triggered via CLI or your configured admin recovery email on the backend.
          </p>
        </div>
      </Modal>
    </div>
  )
}
