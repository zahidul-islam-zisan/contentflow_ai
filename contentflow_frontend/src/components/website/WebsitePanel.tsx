import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarClock, Eye, Pencil, Rocket, Save, X } from 'lucide-react'
import { Badge, Button, Card, Field, Input, Select, Tabs, Textarea } from '@/components/ui/primitives'
import { InfoTip } from '@/components/shared/widgets'
import { WebArticlePreview } from './WebArticlePreview'
import type { Website } from '@/types'
import { thumbGradient } from '@/lib/utils'

export interface WebFields { headline: string; article: string; summary: string; metaTitle: string; metaDesc: string; keywords: string[]; slug: string; focusKw: string; category: string; wtags: string[] }
const cats = ['News', 'Politics', 'Economy', 'Business', 'Technology', 'Sports', 'Health', 'Education', 'Transport', 'Weather', 'Culture', 'Local']
export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0980-\u09FF]+/g, '-').replace(/^-|-$/g, '').slice(0, 70)

export function WebsitePanel({ out, patch, site, onDraft, onPublish, onSchedule }: {
  out: WebFields; patch: (p: Partial<WebFields>) => void; site?: Website; onDraft: () => void; onPublish: () => void; onSchedule: () => void
}) {
  const nav = useNavigate()
  const [mode, setMode] = useState<'edit' | 'preview'>('edit')
  const [tag, setTag] = useState('')
  const host = (site?.url ?? 'https://yoursite.com').replace(/\/$/, '')
  const kwInTitle = !!out.focusKw && out.headline.toLowerCase().includes(out.focusKw.toLowerCase())
  const kwInMeta = !!out.focusKw && out.metaDesc.toLowerCase().includes(out.focusKw.toLowerCase())

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-3">
        <Tabs value={mode} onChange={setMode} tabs={[{ id: 'edit', label: <><Pencil className="h-4 w-4" />Edit content</> }, { id: 'preview', label: <><Eye className="h-4 w-4" />Preview article</> }]} />
        <div className="flex flex-wrap items-center gap-2">
          {site ? <Badge className="bg-subtle text-muted">{site.name}</Badge> : <Badge className="bg-danger/10 text-danger">No website connected</Badge>}
          <Button size="sm" icon={Save} onClick={onDraft}>Save as draft</Button>
          <Button size="sm" icon={CalendarClock} onClick={onSchedule}>Schedule</Button>
          <Button size="sm" variant="primary" icon={Rocket} onClick={onPublish}>Publish now</Button>
        </div>
      </div>

      {mode === 'preview' ? (
        <div className="p-4"><WebArticlePreview a={{ title: out.headline, body: out.article, excerpt: out.summary, category: out.category, slug: out.slug, tags: out.wtags, siteName: site?.name ?? 'Your website', siteUrl: host, imageSeed: out.slug || 'x' }} /></div>
      ) : (
        <div className="grid gap-5 p-5 lg:grid-cols-[1fr_300px]">
          <div className="space-y-4">
            <Field label="Article title" hint={`${out.headline.length} characters`}><Input className="font-display text-base font-bold" value={out.headline} onChange={(e) => patch({ headline: e.target.value })} /></Field>
            <Field label="Article body"><Textarea rows={10} value={out.article} onChange={(e) => patch({ article: e.target.value })} /></Field>
            <Field label="Excerpt" hint={`${out.summary.length}/200 characters · shown on listing pages`}><Textarea rows={2} value={out.summary} onChange={(e) => patch({ summary: e.target.value })} /></Field>
            <div className="rounded-xl border border-line p-4">
              <p className="mb-3 text-sm font-semibold">SEO</p>
              <div className="space-y-4">
                <Field label="SEO title" hint={`${out.metaTitle.length}/60 characters`}><Input value={out.metaTitle} onChange={(e) => patch({ metaTitle: e.target.value })} className={out.metaTitle.length > 60 ? 'border-warning' : ''} /></Field>
                <Field label="Meta description" hint={`${out.metaDesc.length}/160 characters`}><Textarea rows={2} value={out.metaDesc} onChange={(e) => patch({ metaDesc: e.target.value })} /></Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block"><span className="mb-1.5 flex items-center text-xs font-semibold">Focus keyword<InfoTip text="The main phrase you want this article to rank for." /></span><Input value={out.focusKw} onChange={(e) => patch({ focusKw: e.target.value })} />
                    <span className="mt-1 block text-xs text-muted">{kwInTitle ? '✓ In title' : '✗ Not in title'} · {kwInMeta ? '✓ In description' : '✗ Not in description'}</span></label>
                  <label className="block"><span className="mb-1.5 flex items-center text-xs font-semibold">URL slug<InfoTip text="The readable part of the article’s web address." /></span><Input value={out.slug} onChange={(e) => patch({ slug: slugify(e.target.value) })} />
                    <span className="mt-1 block truncate text-xs text-muted">{host}/{out.slug || '…'}</span></label>
                </div>
              </div>
            </div>
          </div>
          <div className="space-y-4">
            <Field label="Featured image">
              <div className="flex h-36 items-end rounded-lg p-2.5" style={{ background: thumbGradient(out.slug || 'x') }}><span className="rounded bg-black/40 px-2 py-0.5 text-[11px] text-white">Auto-generated · 1200×630</span></div>
              <Button className="mt-2 w-full" size="sm" onClick={() => nav(`/media?headline=${encodeURIComponent(out.headline)}`)}>Design in Media Library</Button>
            </Field>
            <Field label="Category"><Select value={cats.includes(out.category) ? out.category : 'News'} onChange={(e) => patch({ category: e.target.value })}>{cats.map((c) => <option key={c}>{c}</option>)}</Select></Field>
            <div>
              <span className="mb-1.5 block text-xs font-semibold">Tags</span>
              <div className="flex flex-wrap gap-2">
                {out.wtags.map((t) => <Badge key={t} className="bg-brand-soft py-1 text-brand-strong">{t}<button aria-label={`Remove ${t}`} onClick={() => patch({ wtags: out.wtags.filter((x) => x !== t) })}><X className="h-3 w-3" /></button></Badge>)}
              </div>
              <form className="mt-2" onSubmit={(e) => { e.preventDefault(); const v = slugify(tag); if (v && !out.wtags.includes(v)) patch({ wtags: [...out.wtags, v] }); setTag('') }}>
                <Input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Add a tag and press Enter" aria-label="Add tag" />
              </form>
            </div>
          </div>
        </div>
      )}
    </Card>
  )
}

