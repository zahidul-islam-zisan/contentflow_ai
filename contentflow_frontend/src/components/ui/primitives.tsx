import { forwardRef, useId, useState, type ButtonHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { Facebook, Instagram, Linkedin, Inbox, AlertTriangle, type LucideIcon } from 'lucide-react'
import type { Platform, Status } from '@/types'
import { cn, platformMeta, statusMeta, thumbGradient } from '@/lib/utils'

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft'
type BtnSize = 'sm' | 'md' | 'lg' | 'icon'
const variants: Record<BtnVariant, string> = {
  primary: 'bg-brand text-[rgb(var(--on-brand))] hover:bg-brand-strong hover:text-white shadow-card',
  secondary: 'bg-surface border border-line text-ink hover:bg-subtle',
  ghost: 'text-muted hover:bg-subtle hover:text-ink',
  danger: 'bg-danger text-white hover:opacity-90',
  soft: 'bg-brand-soft text-brand-strong hover:opacity-80',
}
const sizes: Record<BtnSize, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5', md: 'h-9 px-4 text-sm gap-2', lg: 'h-11 px-5 text-sm gap-2', icon: 'h-9 w-9 justify-center',
}

interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: BtnVariant; size?: BtnSize; icon?: LucideIcon; loading?: boolean }
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button(
  { variant = 'secondary', size = 'md', icon: Icon, loading, className, children, disabled, ...rest }, ref) {
  return (
    <button ref={ref} disabled={disabled || loading} {...rest}
      className={cn('inline-flex items-center justify-center whitespace-nowrap rounded-lg font-medium transition-all active:scale-[.98] disabled:opacity-50 disabled:pointer-events-none', variants[variant], sizes[size], className)}>
      {loading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : Icon && <Icon className="h-4 w-4 shrink-0" />}
      {children}
    </button>
  )
})

export const Card = ({ className, children, ...r }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) => (
  <div {...r} className={cn('min-w-0 rounded-2xl border border-line bg-surface shadow-card', className)}>{children}</div>
)

export const CardHeader = ({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) => (
  <div className="flex items-start justify-between gap-3 px-5 pt-5">
    <div className="min-w-0">
      <h3 className="font-display text-[15px] font-bold text-ink">{title}</h3>
      {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
    </div>
    {action}
  </div>
)

export const Badge = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium', className)}>{children}</span>
)

export const StatusBadge = ({ status }: { status: Status }) => {
  const m = statusMeta[status]
  return <Badge className={m.cls}><span className={cn('h-1.5 w-1.5 rounded-full', m.dot)} />{m.label}</Badge>
}

const pIcons = { facebook: Facebook, instagram: Instagram, linkedin: Linkedin }
export const PlatformIcon = ({ platform, size = 28 }: { platform: Platform; size?: number }) => {
  const Icon = pIcons[platform]
  const m = platformMeta[platform]
  return (
    <span title={m.label} className="inline-flex shrink-0 items-center justify-center rounded-lg" style={{ width: size, height: size, background: m.bg, color: m.color }}>
      <Icon style={{ width: size * 0.55, height: size * 0.55 }} />
    </span>
  )
}
export const PlatformStack = ({ platforms, size = 24 }: { platforms: Platform[]; size?: number }) => (
  <div className="flex -space-x-1.5">
    {platforms.map((p) => <span key={p} className="rounded-lg ring-2 ring-surface"><PlatformIcon platform={p} size={size} /></span>)}
  </div>
)

export const Thumb = ({ id, label, className }: { id: string; label?: string; className?: string }) => (
  <div className={cn('flex shrink-0 items-end overflow-hidden rounded-lg p-1.5', className)} style={{ background: thumbGradient(id) }} aria-hidden>
    {label && <span className="max-w-full truncate rounded bg-black/35 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">{label}</span>}
  </div>
)

export const Avatar = ({ name, size = 32, tone }: { name: string; size?: number; tone?: string }) => (
  <span className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.38, background: tone || 'linear-gradient(135deg,#4f46e5,#db2777)' }}>
    {name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
  </span>
)

export const Skeleton = ({ className }: { className?: string }) => <div className={cn('skeleton', className)} />

export const EmptyState = ({ icon: Icon = Inbox, title, text, action }: { icon?: LucideIcon; title: string; text: string; action?: ReactNode }) => (
  <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
    <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand"><Icon className="h-6 w-6" /></span>
    <h3 className="font-display text-base font-bold">{title}</h3>
    <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
)

export const ErrorState = ({ title = 'Something went wrong', text, onRetry }: { title?: string; text: string; onRetry?: () => void }) => (
  <EmptyState icon={AlertTriangle} title={title} text={text} action={onRetry && <Button variant="primary" onClick={onRetry}>Try again</Button>} />
)

export const Field = ({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) => {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1.5 block text-xs font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
}
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...r }, ref) {
  return <input ref={ref} {...r} className={cn('input', className)} />
})
export const Textarea = ({ className, ...r }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...r} className={cn('input resize-y leading-relaxed', className)} />
export const Select = ({ className, children, ...r }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select {...r} className={cn('input appearance-none truncate bg-no-repeat !pr-8', className)}
    style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' fill='none' stroke='%238a90a8' stroke-width='2' viewBox='0 0 24 24'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")", backgroundPosition: 'right 10px center' }}>
    {children}
  </select>
)

export const Toggle = ({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) => (
  <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
    className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors', checked ? 'bg-brand' : 'bg-line')}>
    <span className={cn('absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform', checked && 'translate-x-5')} />
  </button>
)

export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div role="tablist" className={cn('inline-flex max-w-full flex-wrap gap-1 rounded-xl bg-subtle p-1', className)}>
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cn('inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-all',
            value === t.id ? 'bg-surface text-ink shadow-card' : 'text-muted hover:text-ink')}>
          {t.label}
        </button>
      ))}
    </div>
  )
}

export const Tooltip = ({ text, children }: { text: string; children: ReactNode }) => {
  const id = useId()
  const [show, setShow] = useState(false)
  return (
    <span className="relative inline-flex" onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)} onFocus={() => setShow(true)} onBlur={() => setShow(false)} aria-describedby={show ? id : undefined}>
      {children}
      {show && text && <span id={id} role="tooltip" className="pointer-events-none absolute left-1/2 top-full z-50 mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-[11px] font-medium text-bg shadow-pop">{text}</span>}
    </span>
  )
}

export const IconButton = ({ icon: Icon, label, className, ...r }: { icon: LucideIcon; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) => (
  <Tooltip text={label}>
    <button aria-label={label} {...r} className={cn('inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-subtle hover:text-ink disabled:opacity-40', className)}>
      <Icon className="h-4 w-4" />
    </button>
  </Tooltip>
)

export const SegmentedIcons = <T extends string>({ items, value, onChange }: { items: { id: T; icon: LucideIcon; label: string }[]; value: T; onChange: (v: T) => void }) => (
  <div className="inline-flex rounded-lg border border-line bg-surface p-0.5">
    {items.map(({ id, icon: I, label }) => (
      <button key={id} aria-label={label} aria-pressed={value === id} onClick={() => onChange(id)}
        className={cn('flex h-8 w-8 items-center justify-center rounded-md transition-colors', value === id ? 'bg-brand-soft text-brand-strong' : 'text-muted hover:text-ink')}>
        <I className="h-4 w-4" />
      </button>
    ))}
  </div>
)

export const PageHeader = ({ title, text, actions }: { title: string; text?: string; actions?: ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h2 className="font-display text-2xl font-extrabold tracking-tight">{title}</h2>
      {text && <p className="mt-1 text-sm text-muted">{text}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
)
