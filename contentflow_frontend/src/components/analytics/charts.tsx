import { Card } from '@/components/ui/primitives'
import type { ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export const COLORS = { facebook: '#1877F2', instagram: '#E1306C', linkedin: '#0A66C2', brand: '#6366F1', accent: '#F59E0B', success: '#10B981' }

interface TipProps { active?: boolean; payload?: { name: string; value: number; color: string; dataKey: string }[]; label?: string }
export function ChartTooltip({ active, payload, label }: TipProps) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-pop">
      <p className="mb-1 font-semibold">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-muted"><span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span className="capitalize">{p.name}</span><span className="ml-auto pl-4 font-semibold text-ink">{p.value.toLocaleString()}</span></p>
      ))}
    </div>
  )
}

export function StatCard({ label, value, delta, icon: Icon, tone = 'brand', hint }: { label: string; value: ReactNode; delta?: number; icon: LucideIcon; tone?: 'brand' | 'warning' | 'success' | 'danger'; hint?: string }) {
  const tones = { brand: 'bg-brand-soft text-brand-strong', warning: 'bg-accent/15 text-warning', success: 'bg-success/10 text-success', danger: 'bg-danger/10 text-danger' }
  return (
    <Card className="p-5 transition-shadow hover:shadow-pop">
      <div className="flex items-start justify-between">
        <p className="text-sm font-medium text-muted">{label}</p>
        <span className={cn('flex h-9 w-9 items-center justify-center rounded-xl', tones[tone])}><Icon className="h-[18px] w-[18px]" /></span>
      </div>
      <p className="mt-2 font-display text-3xl font-extrabold tracking-tight">{value}</p>
      <div className="mt-1.5 flex items-center gap-1.5 text-xs">
        {delta !== undefined && (
          <span className={cn('inline-flex items-center font-semibold', delta >= 0 ? 'text-success' : 'text-danger')}>
            {delta >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}{Math.abs(delta)}%
          </span>
        )}
        <span className="text-muted">{hint ?? 'vs last 7 days'}</span>
      </div>
    </Card>
  )
}
