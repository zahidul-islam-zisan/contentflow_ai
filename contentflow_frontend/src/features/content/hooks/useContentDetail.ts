import { useCallback, useEffect, useRef, useState } from 'react'
import { contentService } from '@/services/content.service'
import { contentVariantService } from '@/services/content-variant.service'
import { contentVersionService } from '@/services/content-version.service'
import { mediaService } from '@/services/media.service'
import { getApiErrorMessage } from './useContentList'
import type {
  AttachMediaInput,
  ContentDetail,
  ContentMedia,
  ContentVariant,
  ContentVersion,
  CreateContentVariantsInput,
  CreateContentVersionInput,
  RegenerateVariantInput,
  UpdateContentInput,
  UpdateVariantInput,
} from '../types'

export function useContentDetail(contentId?: string) {
  const [content, setContent] = useState<ContentDetail | null>(null)
  const [versions, setVersions] = useState<ContentVersion[]>([])
  const [allMediaLinks, setAllMediaLinks] = useState<ContentMedia[]>([])
  const [loading, setLoading] = useState(Boolean(contentId))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reqIdRef = useRef(0)

  const load = useCallback(async (id: string) => {
    const reqId = ++reqIdRef.current
    setLoading(true)
    setError(null)
    try {
      const [detail, versionHistory, mediaList] = await Promise.all([
        contentService.getById(id),
        contentVersionService.list(id),
        mediaService.listForContent(id),
      ])
      if (reqId !== reqIdRef.current) return
      setContent(detail)
      setVersions(versionHistory)
      setAllMediaLinks(mediaList)
    } catch (err) {
      if (reqId !== reqIdRef.current) return
      setError(getApiErrorMessage(err, 'Failed to load content details.'))
      setContent(null)
    } finally {
      if (reqId === reqIdRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!contentId) {
      setContent(null)
      setVersions([])
      setAllMediaLinks([])
      setLoading(false)
      setError(null)
      return
    }
    void load(contentId)
  }, [contentId, load])

  const withSaving = useCallback(
    async <T>(fn: () => Promise<T>): Promise<T> => {
      setSaving(true)
      try {
        return await fn()
      } finally {
        setSaving(false)
      }
    },
    [],
  )

  const updateContent = useCallback(
    async (input: UpdateContentInput): Promise<ContentDetail> => {
      if (!contentId) throw new Error('No content selected.')
      return withSaving(async () => {
        const updated = await contentService.update(contentId, input)
        const history = await contentVersionService.list(contentId)
        setContent(updated)
        setVersions(history)
        return updated
      })
    },
    [contentId, withSaving],
  )

  const archiveContent = useCallback(async () => {
    if (!contentId) throw new Error('No content selected.')
    return withSaving(async () => {
      const res = await contentService.archive(contentId)
      await load(contentId)
      return res
    })
  }, [contentId, load, withSaving])

  const restoreContent = useCallback(async () => {
    if (!contentId) throw new Error('No content selected.')
    return withSaving(async () => {
      const res = await contentService.restore(contentId)
      await load(contentId)
      return res
    })
  }, [contentId, load, withSaving])

  const createVersion = useCallback(
    async (input: CreateContentVersionInput): Promise<ContentDetail> => {
      if (!contentId) throw new Error('No content selected.')
      return withSaving(async () => {
        const updated = await contentVersionService.create(contentId, input)
        const history = await contentVersionService.list(contentId)
        setContent(updated)
        setVersions(history)
        return updated
      })
    },
    [contentId, withSaving],
  )

  const restoreVersion = useCallback(
    async (versionId: string): Promise<ContentDetail> => {
      if (!contentId) throw new Error('No content selected.')
      return withSaving(async () => {
        const updated = await contentVersionService.restore(contentId, versionId)
        const history = await contentVersionService.list(contentId)
        setContent(updated)
        setVersions(history)
        return updated
      })
    },
    [contentId, withSaving],
  )

  const createVariants = useCallback(
    async (input: CreateContentVariantsInput): Promise<ContentVariant[]> => {
      if (!contentId) throw new Error('No content selected.')
      return withSaving(async () => {
        const created = await contentVariantService.create(contentId, input)
        await load(contentId)
        return created
      })
    },
    [contentId, load, withSaving],
  )

  const updateVariant = useCallback(
    async (variantId: string, input: UpdateVariantInput): Promise<ContentVariant> => {
      if (!contentId) throw new Error('No content selected.')
      return withSaving(async () => {
        const updated = await contentVariantService.update(
          contentId,
          variantId,
          input,
        )
        setContent((prev) =>
          prev
            ? {
                ...prev,
                variants: prev.variants.map((v) =>
                  v.id === variantId ? updated : v,
                ),
              }
            : prev,
        )
        return updated
      })
    },
    [contentId, withSaving],
  )

  const archiveVariant = useCallback(
    async (variantId: string): Promise<ContentVariant> => {
      if (!contentId) throw new Error('No content selected.')
      return withSaving(async () => {
        const archived = await contentVariantService.archive(contentId, variantId)
        setContent((prev) =>
          prev
            ? {
                ...prev,
                variants: prev.variants.map((v) =>
                  v.id === variantId ? archived : v,
                ),
              }
            : prev,
        )
        return archived
      })
    },
    [contentId, withSaving],
  )

  const regenerateVariant = useCallback(
    async (
      variantId: string,
      input: RegenerateVariantInput = {},
    ): Promise<ContentVariant> => {
      if (!contentId) throw new Error('No content selected.')
      return withSaving(async () => {
        const replacement = await contentVariantService.regenerate(
          contentId,
          variantId,
          input,
        )
        await load(contentId)
        return replacement
      })
    },
    [contentId, load, withSaving],
  )

  const attachMedia = useCallback(
    async (input: AttachMediaInput): Promise<ContentMedia> => {
      if (!contentId) throw new Error('No content selected.')
      return withSaving(async () => {
        const link = await mediaService.attachToTarget(contentId, input)
        await load(contentId)
        return link
      })
    },
    [contentId, load, withSaving],
  )

  const detachMedia = useCallback(
    async (mediaLinkId: string): Promise<void> => {
      if (!contentId) throw new Error('No content selected.')
      return withSaving(async () => {
        await mediaService.detach(contentId, mediaLinkId)
        await load(contentId)
      })
    },
    [contentId, load, withSaving],
  )

  return {
    content,
    versions,
    allMediaLinks,
    loading,
    saving,
    error,
    reload: () => (contentId ? load(contentId) : Promise.resolve()),
    updateContent,
    archiveContent,
    restoreContent,
    createVersion,
    restoreVersion,
    createVariants,
    updateVariant,
    archiveVariant,
    regenerateVariant,
    attachMedia,
    detachMedia,
  }
}
