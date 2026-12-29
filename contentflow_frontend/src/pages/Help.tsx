import { useState } from 'react'
import { BookOpen, ChevronDown, LifeBuoy, Mail, MessageSquare, Sparkles } from 'lucide-react'
import { Button, Card, CardHeader, Field, Input, PageHeader, Select, Textarea } from '@/components/ui/primitives'
import { useApp } from '@/store/AppContext'
import { cn } from '@/lib/utils'

const faqs = [
  ['How does AI content generation work?', 'You provide a topic or source text, choose a tone, language and length, and ContentFlow Automation drafts a news article, summary, SEO fields and platform-specific captions. You can edit everything before saving.'],
  ['Can I schedule posts for several platforms at once?', 'Yes. When scheduling, select any combination of Facebook, Instagram and LinkedIn. Each platform keeps its own caption and hashtags.'],
  ['What happens if a post fails to publish?', 'Failed posts appear in the Publishing Queue with the reason. Reconnect the account if needed, then click Retry.'],
  ['Does ContentFlow Automation fact-check articles?', 'AI drafts should always be reviewed by an editor. Use the readability and SEO panels as guidance, and verify all facts before publishing.'],
  ['Which languages are supported?', 'English and Bangla are available in this version, with more languages planned.'],
]

export default function Help() {
  const { toast } = useApp()
  const [open, setOpen] = useState<number | null>(0)
  const [f, setF] = useState({ topic: 'General question', msg: '' })
  const [err, setErr] = useState('')
  const send = () => {
    if (f.msg.trim().length < 10) return setErr('Please describe your question in at least 10 characters.')
    setErr(''); setF({ ...f, msg: '' }); toast('Message sent. Our team replies within 1 business day.')
  }
  return (
    <div>
      <PageHeader title="Help & Support" text="Find answers or get in touch with our team." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {[{ i: BookOpen, t: 'Documentation', d: 'Guides for every feature.' }, { i: Sparkles, t: 'AI writing tips', d: 'Get better drafts from prompts.' }, { i: MessageSquare, t: 'Live chat', d: 'Mon–Fri, 9am–6pm (GMT+6).' }].map((c) => (
          <button key={c.t} onClick={() => toast(`${c.t} will be available at launch.`, 'info')} className="rounded-2xl border border-line bg-surface p-5 text-left shadow-card transition-shadow hover:shadow-pop">
            <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand"><c.i className="h-5 w-5" /></span>
            <p className="font-display font-bold">{c.t}</p><p className="text-sm text-muted">{c.d}</p>
          </button>))}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3"><CardHeader title="Frequently asked questions" />
          <ul className="mt-3 divide-y divide-line">{faqs.map(([q, a], i) => (
            <li key={q}><button onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold hover:bg-subtle/50">{q}<ChevronDown className={cn('h-4 w-4 shrink-0 text-muted transition-transform', open === i && 'rotate-180')} /></button>
              {open === i && <p className="animate-fadeUp px-5 pb-4 text-sm text-muted">{a}</p>}</li>))}</ul></Card>
        <Card className="lg:col-span-2"><CardHeader title="Contact support" subtitle="We usually reply within a day." />
          <div className="space-y-4 p-5">
            <Field label="Topic"><Select value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })}><option>General question</option><option>Billing</option><option>Bug report</option><option>Feature request</option></Select></Field>
            <Field label="Message"><Textarea rows={5} value={f.msg} onChange={(e) => setF({ ...f, msg: e.target.value })} placeholder="How can we help?" /></Field>
            {err && <p role="alert" className="text-sm text-danger">{err}</p>}
            <Button variant="primary" icon={Mail} className="w-full" onClick={send}>Send message</Button>
          </div>
          <p className="flex items-center gap-2 border-t border-line px-5 py-3 text-xs text-muted"><LifeBuoy className="h-4 w-4" />support@contentflow.ai</p></Card>
      </div>
    </div>
  )
}
