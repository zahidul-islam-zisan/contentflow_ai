import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '@/services/api-client'
import { contentService } from '@/services/content.service'
import type {
  Content,
  ContentDetail,
  CreateContentInput,
  ListContentParams,
  PaginationMeta,
} from '../types'

const DEFAULT_META: PaginationMeta = {
  total: 0,
  page: 1,
  limit: 20,
  totalPages: 1,
}

export function getApiErrorMessage(err: unknown, fallback = 'Operation failed.'): string {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error && err.message) return err.message
  return fallback
}

export function useContentList(initialParams: ListContentParams = { page: 1, limit: 12 }) {
  const [params, setParams] = useState<ListContentParams>(initialParams)
  const [items, setItems] = useState<Content[]>([])
  const [meta, setMeta] = useState<PaginationMeta>(DEFAULT_META)
  const [loading, setLoading] = useState(true)
  const [mutatingId, setMutatingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reqIdRef = useRef(0)

  const fetchList = useCallback(async (query: ListContentParams) => {
    const reqId = ++reqIdRef.current
    setLoading(true)
    setError(null)
    try {
      const res = await contentService.list(query)
      if (reqId !== reqIdRef.current) return
      setItems(res.items)
      setMeta(res.meta)
    } catch (err) {
      if (reqId !== reqIdRef.current) return
      setError(getApiErrorMessage(err, 'Failed to load content list.'))
    } finally {
      if (reqId === reqIdRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchList(params)
  }, [params, fetchList])

  const reload = useCallback(() => fetchList(params), [fetchList, params])

  const updateParams = useCallback(
    (patch: Partial<ListContentParams>, resetPage = true) => {
      setParams((prev) => ({
        ...prev,
        ...patch,
        page: patch.page ?? (resetPage ? 1 : prev.page ?? 1),
      }))
    },
    [],
  )

  const createContent = useCallback(
    async (input: CreateContentInput): Promise<ContentDetail> => {
      const created = await contentService.create(input)
      await fetchList(params)
      return created
    },
    [fetchList, params],
  )

  const archiveContent = useCallback(
    async (id: string): Promise<Content> => {
      setMutatingId(id)
      try {
        const archived = await contentService.archive(id)
        await fetchList(params)
        return archived
      } finally {
        setMutatingId(null)
      }
    },
    [fetchList, params],
  )

  const restoreContent = useCallback(
    async (id: string): Promise<Content> => {
      setMutatingId(id)
      try {
        const restored = await contentService.restore(id)
        await fetchList(params)
        return restored
      } finally {
        setMutatingId(null)
      }
    },
    [fetchList, params],
  )

  return {
    items,
    meta,
    params,
    loading,
    mutatingId,
    error,
    setParams,
    updateParams,
    reload,
    createContent,
    archiveContent,
    restoreContent,
  }
}
