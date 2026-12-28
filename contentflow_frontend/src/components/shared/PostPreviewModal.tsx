import { useState } from 'react'
import { Heart, MessageCircle, Share2, ThumbsUp, Globe, MoreHorizontal, Repeat2, Send } from 'lucide-react'
import { Modal } from '@/components/ui/overlays'
import { Avatar, PlatformIcon, StatusBadge, Tabs, Thumb } from '@/components/ui/primitives'
import type { Platform, Post } from '@/types'
import { fmtDateTime, platformMeta } from '@/lib/utils'
import { useApp } from '@/store/AppContext'

export function PostPreviewModal({ post, onClose }: { post: Post | null; onClose: () => void }) {
  const [tab, setTab] = useState<Platform | null>(null)
  const { accounts } = useApp()
  if (!post) return null
  const platform = tab && post.platforms.includes(tab) ? tab : post.platforms[0]
  const acc = accounts.find((a) => a.platform === platform)
  const name = acc?.name ?? 'Daily Horizon'
  return (
    <Modal open={!!post} onClose={() => { onClose(); setTab(null) }} title="Post preview" description={`${post.type} · ${post.category}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Tabs value={platform} onChange={setTab} tabs={post.platforms.map((p) => ({ id: p, label: <><PlatformIcon platform={p} size={18} />{platformMeta[p].label}</> }))} />
        <StatusBadge status={post.status} />
      </div>
      <div className="overflow-hidden rounded-xl border border-line">
        <div className="flex items-center gap-3 p-3.5">
          <Avatar name={name} size={38} />
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{name}</p><p className="flex items-center gap-1 text-xs text-muted">{fmtDateTime(post.scheduledAt || post.publishedAt || post.createdAt)} <Globe className="h-3 w-3" /></p></div>
          <MoreHorizontal className="h-4 w-4 text-muted" />
        </div>
        <p className="px-3.5 pb-3 text-sm leading-relaxed"><strong>{post.headline}</strong><br />{post.summary}</p>
        <Thumb id={post.id} label={post.category} className="h-48 w-full rounded-none" />
        <div className="flex items-center justify-around border-t border-line py-2 text-xs font-medium text-muted">
          {platform === 'instagram' ? <><span className="flex items-center gap-1.5"><Heart className="h-4 w-4" />Like</span><span className="flex items-center gap-1.5"><MessageCircle className="h-4 w-4" />Comment</span><span className="flex items-center gap-1.5"><Send className="h-4 w-4" />Send</span></>
            : platform === 'linkedin' ? <><span className="flex items-center gap-1.5"><ThumbsUp className="h-4 w-4" />Like</span><span className="flex items-center gap-1.5"><MessageCircle className="h-4 w-4" />Comment</span><span className="flex items-center gap-1.5"><Repeat2 className="h-4 w-4" />Repost</span></>
            : <><span className="flex items-center gap-1.5"><ThumbsUp className="h-4 w-4" />Like</span><span className="flex items-center gap-1.5"><MessageCircle className="h-4 w-4" />Comment</span><span className="flex items-center gap-1.5"><Share2 className="h-4 w-4" />Share</span></>}
        </div>
      </div>
      <p className="mt-3 text-xs text-muted">Preview is an approximation of how the post will appear on {platformMeta[platform].label}.</p>
    </Modal>
  )
}
