import { useCallback, useEffect, useRef, useState } from 'react'
import { mediaService, type UploadMediaFileInput } from '@/services/media.service'
import { getApiErrorMessage } from './useContentList'
import type {
  CreateMediaAssetInput,
  ListMediaAssetsParams,
  MediaAsset,
  PaginationMeta,
} from '../types'

const DEFAULT_META: PaginationMeta = {
  total: 0,
  page: 1,
  limit: 20,
  totalPages: 1,
}

export function useMediaAssets(
  initialParams: ListMediaAssetsParams = { page: 1, limit: 24 },
) {
  const [params, setParams] = useState<ListMediaAssetsParams>(initialParams)
  const [items, setItems] = useState<MediaAsset[]>([])
  const [meta, setMeta] = useState<PaginationMeta>(DEFAULT_META)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reqIdRef = useRef(0)

  const fetchList = useCallback(async (query: ListMediaAssetsParams) => {
    const reqId = ++reqIdRef.current
    setLoading(true)
    setError(null)
    try {
      const res = await mediaService.list(query)
      if (reqId !== reqIdRef.current) return
      setItems(res.items)
      setMeta(res.meta)
    } catch (err) {
      if (reqId !== reqIdRef.current) return
      setError(getApiErrorMessage(err, 'Failed to load media library.'))
    } finally {
      if (reqId === reqIdRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchList(params)
  }, [params, fetchList])

  const reload = useCallback(() => fetchList(params), [fetchList, params])

  const updateParams = useCallback(
    (patch: Partial<ListMediaAssetsParams>, resetPage = true) => {
      setParams((prev) => ({
        ...prev,
        ...patch,
        page: patch.page ?? (resetPage ? 1 : prev.page ?? 1),
      }))
    },
    [],
  )

  const uploadAsset = useCallback(
    async (input: UploadMediaFileInput): Promise<MediaAsset> => {
      setBusy(true)
      try {
        const asset = await mediaService.upload(input)
        await fetchList(params)
        return asset
      } finally {
        setBusy(false)
      }
    },
    [fetchList, params],
  )

  const registerAsset = useCallback(
    async (input: CreateMediaAssetInput): Promise<MediaAsset> => {
      setBusy(true)
      try {
        const asset = await mediaService.register(input)
        await fetchList(params)
        return asset
      } finally {
        setBusy(false)
      }
    },
    [fetchList, params],
  )

  const removeAsset = useCallback(
    async (id: string): Promise<void> => {
      setBusy(true)
      try {
        await mediaService.remove(id)
        await fetchList(params)
      } finally {
        setBusy(false)
      }
    },
    [fetchList, params],
  )

  return {
    items,
    meta,
    params,
    loading,
    busy,
    error,
    setParams,
    updateParams,
    reload,
    uploadAsset,
    registerAsset,
    removeAsset,
  }
}
