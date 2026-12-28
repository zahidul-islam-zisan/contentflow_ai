import type { AutoLog, ChannelConfig, Conversation, KnowledgeItem, KCategory, IndexStatus } from '@/types'
import { olderLogs } from '@/data/automation'

const STOP = new Set(['the', 'and', 'for', 'you', 'your', 'how', 'can', 'what', 'are', 'with', 'this', 'that', 'have', 'does', 'from', 'about', 'there', 'would', 'like', 'want', 'please', 'hello'])
const tokens = (s: string) => s.toLowerCase().split(/[^a-z0-9\u0980-\u09FF]+/).filter((w) => w.length > 2 && !STOP.has(w))

/** Frontend-only stand-in for retrieval + Gemini. Replace with a backend call later. */
export function suggestReply(question: string, kb: KnowledgeItem[], cfg?: ChannelConfig, variant = 0) {
  const q = new Set(tokens(question))
  const scored = kb.filter((i) => i.status === 'indexed')
    .map((i) => {
      const t = tokens(`${i.title} ${i.content}`)
      const titleHits = tokens(i.title).filter((w) => q.has(w)).length
      return { i, score: t.filter((w) => q.has(w)).length + titleHits * 2 }
    })
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 2)
  if (!scored.length) return { text: cfg?.fallback ?? 'Thanks for your message. A team member will reply shortly.', sources: [] as string[], confidence: 0.32 }
  const top = scored[0].i
  const openers = ['Thanks for reaching out! ', 'Happy to help! ', 'Good question. ']
  const closers = [' Is there anything else I can help with?', ' Let me know if you’d like more details.', '']
  const text = `${openers[variant % 3]}${top.content}${closers[variant % 3]}`
  return { text, sources: scored.map((s) => s.i.title), confidence: Math.min(0.97, 0.6 + scored[0].score * 0.05) }
}

export function buildLogs(conversations: Conversation[]): AutoLog[] {
  const logs: AutoLog[] = []
  for (const c of conversations) {
    const ms = c.messages
    ms.forEach((msg, idx) => {
      if (msg.from !== 'customer') return
      // find the reply that follows (before next customer message group ends)
      let reply = ms.slice(idx + 1).find((r) => r.from !== 'customer')
      const next = ms.findIndex((r, j) => j > idx && r.from === 'customer')
      if (reply && next !== -1 && ms.indexOf(reply) > next) reply = undefined
      let status: AutoLog['status']
      if (!reply) { if (idx !== ms.length - 1 && ms[idx + 1]?.from === 'customer') return; status = c.status === 'escalated' ? 'escalated' : 'pending' } else status = reply.pending ? 'pending' : reply.failed ? 'failed' : reply.from === 'human' ? 'human' : c.status === 'escalated' ? 'escalated' : 'auto'
      logs.push({
        id: `${c.id}-${msg.id}`, conversationId: c.id, customer: c.customer, channel: c.channel, incoming: msg.text,
        reply: reply?.text ?? '—', mode: reply?.mode ?? 'automatic', status, at: reply?.at ?? msg.at, sources: reply?.sources ?? [], confidence: reply?.confidence ?? 0.5,
      })
    })
  }
  return [...logs, ...olderLogs].sort((a, b) => +new Date(b.at) - +new Date(a.at))
}

export const indexMeta: Record<IndexStatus, { label: string; cls: string }> = {
  pending: { label: 'Pending', cls: 'bg-subtle text-muted' },
  processing: { label: 'Processing', cls: 'bg-accent/15 text-warning' },
  indexed: { label: 'Indexed', cls: 'bg-success/10 text-success' },
  failed: { label: 'Failed', cls: 'bg-danger/10 text-danger' },
}
export const kCategoryMeta: Record<KCategory, string> = { business: 'Business info', product: 'Products & services', faq: 'FAQ', document: 'Document', text: 'Note' }

export const logMeta: Record<AutoLog['status'], { label: string; cls: string }> = {
  auto: { label: 'Automatically replied', cls: 'bg-success/10 text-success' },
  pending: { label: 'Pending approval', cls: 'bg-accent/15 text-warning' },
  human: { label: 'Human replied', cls: 'bg-brand-soft text-brand-strong' },
  escalated: { label: 'Escalated to human', cls: 'bg-danger/10 text-danger' },
  failed: { label: 'Failed', cls: 'bg-danger/10 text-danger' },
}
