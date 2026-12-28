import { richTextToPlainText } from '@/features/content/lib/rich-text'
import type { RichTextDocument } from '@/features/content/types'
import type {
  PublishingJobRecord,
  PublishingStatusApi,
} from './types'

export function extractJobTitle(job: PublishingJobRecord): string {
  const s = job.payloadSnapshot
  if (s && typeof s.title === 'string' && s.title.trim()) return s.title.trim()
  return job.contentVariant?.title?.trim() || job.content.title
}

export function extractJobBodyText(job: PublishingJobRecord): string {
  const s = job.payloadSnapshot
  if (!s) return ''
  if (typeof s.caption === 'string' && s.caption.trim()) return s.caption.trim()
  if (s.body && typeof s.body === 'object' && 'type' in s.body) {
    return richTextToPlainText(s.body as RichTextDocument).trim()
  }
  if (typeof s.body === 'string') return s.body.trim()
  if (typeof s.description === 'string') return s.description.trim()
  return ''
}

export function extractJobExcerpt(job: PublishingJobRecord): string {
  const s = job.payloadSnapshot
  if (s && typeof s.description === 'string' && s.description.trim()) {
    return s.description.trim()
  }
  if (s && typeof s.caption === 'string' && s.caption.trim()) {
    return s.caption.trim().slice(0, 200)
  }
  const body = extractJobBodyText(job)
  return body.slice(0, 200)
}

export function extractJobSlug(job: PublishingJobRecord): string {
  const s = job.payloadSnapshot
  if (s && typeof s.slug === 'string' && s.slug.trim()) return s.slug.trim()
  return job.content.slug ?? job.contentId.slice(0, 8)
}

export function extractJobCategory(job: PublishingJobRecord): string {
  const s = job.payloadSnapshot
  if (s && typeof s.category === 'string' && s.category.trim()) {
    return s.category.trim()
  }
  return 'News'
}

export function extractJobTags(job: PublishingJobRecord): string[] {
  const s = job.payloadSnapshot
  if (s && Array.isArray(s.hashtags)) {
    return s.hashtags.filter((x): x is string => typeof x === 'string')
  }
  return []
}

export function extractJobTargetName(job: PublishingJobRecord): string {
  if (job.websiteIntegration) return job.websiteIntegration.name
  if (job.socialAccount) return job.socialAccount.displayName
  return job.platform
}

export function mapPublishingStatusToLegacyWebStatus(
  status: PublishingStatusApi,
): 'draft' | 'scheduled' | 'publishing' | 'published' | 'failed' {
  switch (status) {
    case 'SCHEDULED':
    case 'QUEUED':
      return 'scheduled'
    case 'PUBLISHING':
      return 'publishing'
    case 'PUBLISHED':
      return 'published'
    case 'FAILED':
      return 'failed'
    default:
      return 'draft'
  }
}

export function toLocalDateTimeInput(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 3600_000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
