import { Clock, Globe, Lock, Search } from 'lucide-react'
import { thumbGradient, fmtDate } from '@/lib/utils'

export interface ArticlePreviewData {
  title: string; body: string; excerpt: string; category: string; slug: string; tags: string[]
  siteName: string; siteUrl: string; date?: string; imageSeed: string
}

/** Browser-framed mock of how the article will look on the destination website. */
export function WebArticlePreview({ a }: { a: ArticlePreviewData }) {
  const host = a.siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')
  const paras = (a.body || a.excerpt).split(/\n{2,}/).filter(Boolean)
  const mins = Math.max(1, Math.round(a.body.split(/\s+/).length / 220))
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
      <div className="flex items-center gap-2 border-b border-line bg-subtle px-3 py-2">
        <span className="flex gap-1.5" aria-hidden><i className="h-2.5 w-2.5 rounded-full bg-danger/60" /><i className="h-2.5 w-2.5 rounded-full bg-accent/70" /><i className="h-2.5 w-2.5 rounded-full bg-success/60" /></span>
        <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md bg-surface px-2.5 py-1 text-xs text-muted"><Lock className="h-3 w-3 shrink-0 text-success" /><span className="truncate">{host}/{a.slug || 'article-slug'}</span></div>
      </div>
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <span className="flex items-center gap-2 font-display text-sm font-extrabold"><Globe className="h-4 w-4 text-brand" />{a.siteName}</span>
        <span className="flex items-center gap-4 text-xs text-muted"><span className="hidden sm:inline">Latest</span><span className="hidden sm:inline">Sections</span><Search className="h-3.5 w-3.5" /></span>
      </div>
      <article className="mx-auto max-w-2xl px-5 py-6">
        <p className="text-xs font-bold uppercase tracking-wider text-brand">{a.category || 'News'}</p>
        <h1 className="mt-2 font-display text-2xl font-extrabold leading-tight sm:text-3xl">{a.title || 'Untitled article'}</h1>
        {a.excerpt && <p className="mt-3 text-base leading-relaxed text-muted">{a.excerpt}</p>}
        <p className="mt-4 flex flex-wrap items-center gap-x-3 text-xs text-muted"><span>By Daily Horizon Desk</span><span>·</span><span>{fmtDate(a.date ?? new Date().toISOString(), { month: 'long', day: 'numeric', year: 'numeric' })}</span><span className="flex items-center gap-1"><Clock className="h-3 w-3" />{mins} min read</span></p>
        <div className="mt-5 h-48 w-full rounded-lg sm:h-60" style={{ background: thumbGradient(a.imageSeed) }} role="img" aria-label="Featured image" />
        <div className="mt-5 space-y-4 text-[15px] leading-7">{paras.map((p, i) => <p key={i}>{p}</p>)}</div>
        {a.tags.length > 0 && <div className="mt-6 flex flex-wrap gap-2 border-t border-line pt-4">{a.tags.map((t) => <span key={t} className="rounded-full bg-subtle px-2.5 py-1 text-xs text-muted">#{t}</span>)}</div>}
      </article>
    </div>
  )
}
