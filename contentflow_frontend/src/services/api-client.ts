const RAW_ENV_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)
    ?.trim()
    .replace(/\/+$/, '') ?? ''

export const isMockMode =
  import.meta.env.VITE_USE_MOCK_AUTH === 'true' || !RAW_ENV_BASE

export function resolveApiBaseUrl(rawBase: string): string {
  if (!rawBase) return '/api/v1'
  return rawBase.endsWith('/api/v1') ? rawBase : `${rawBase}/api/v1`
}

export const API_BASE_URL = resolveApiBaseUrl(RAW_ENV_BASE)

export function resolveMediaUrl(url: string): string {
  if (!url) return url
  if (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('data:') ||
    url.startsWith('blob:')
  ) {
    return url
  }
  if (url.startsWith('/') && /^https?:\/\//i.test(API_BASE_URL)) {
    try {
      return `${new URL(API_BASE_URL).origin}${url}`
    } catch {
      return url
    }
  }
  return url
}

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const strippedPath = normalizedPath.startsWith('/api/v1/')
    ? normalizedPath.slice('/api/v1'.length)
    : normalizedPath === '/api/v1'
      ? ''
      : normalizedPath
  return `${API_BASE_URL}${strippedPath}`
}

export function buildQueryString(
  params?: Record<string, string | number | boolean | undefined | null>,
): string {
  if (!params) return ''
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    search.set(key, String(value))
  }
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

/* --------------------- In-Memory Token & Refresh Sync --------------------- */

let inMemoryAccessToken: string | null = null
let inFlightRefresh: Promise<string | null> | null = null
let onUnauthorizedCallback: (() => void) | null = null

export const getAccessToken = (): string | null => inMemoryAccessToken

export const setAccessToken = (token: string | null): void => {
  inMemoryAccessToken = token
}

export const setUnauthorizedHandler = (handler: (() => void) | null): void => {
  onUnauthorizedCallback = handler
}

export class ApiError extends Error {
  status: number
  details?: string[]
  code?: string

  constructor(
    message: string,
    status = 500,
    details?: string[],
    code?: string,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.details = details
    this.code = code
  }
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  let message = `Request failed (${res.status}).`
  let details: string[] | undefined
  let code: string | undefined

  try {
    const payload = (await res.json()) as {
      message?: string | string[]
      error?: string
      statusCode?: number
    }
    if (Array.isArray(payload.message)) {
      details = payload.message
      message = payload.message[0] ?? message
    } else if (typeof payload.message === 'string' && payload.message.trim()) {
      message = payload.message
    }
    if (typeof payload.error === 'string') {
      code = payload.error
    }
  } catch {
    // Keep status fallback when response has non-JSON body
  }

  return new ApiError(message, res.status, details, code)
}

/**
 * Performs a single-flight refresh request so concurrent 401 responses never
 * trigger duplicate token rotation requests on the backend.
 */
export async function refreshSessionToken(): Promise<string | null> {
  if (inFlightRefresh) return inFlightRefresh

  inFlightRefresh = (async () => {
    try {
      const res = await fetch(buildApiUrl('/auth/refresh'), {
        method: 'POST',
        credentials: 'include',
      })
      if (!res.ok) {
        setAccessToken(null)
        return null
      }
      const data = (await res.json()) as { accessToken?: string }
      const nextToken = data.accessToken ?? null
      setAccessToken(nextToken)
      return nextToken
    } catch {
      setAccessToken(null)
      return null
    } finally {
      inFlightRefresh = null
    }
  })()

  return inFlightRefresh
}

export interface ApiRequestOptions extends RequestInit {
  /** Skip automatic 401 refresh retry (used by auth endpoints themselves). */
  skipAuthRefresh?: boolean
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const { skipAuthRefresh = false, headers: rawHeaders, ...init } = options

  const send = async (): Promise<Response> => {
    const headers = new Headers(rawHeaders)
    const isFormData =
      typeof FormData !== 'undefined' && init.body instanceof FormData
    if (!headers.has('Content-Type') && init.body !== undefined && !isFormData) {
      headers.set('Content-Type', 'application/json')
    }
    if (inMemoryAccessToken && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${inMemoryAccessToken}`)
    }

    return fetch(buildApiUrl(path), {
      ...init,
      headers,
      credentials: 'include',
    })
  }

  let res = await send()

  if (res.status === 401 && !skipAuthRefresh) {
    const refreshedToken = await refreshSessionToken()
    if (refreshedToken) {
      res = await send()
    } else {
      onUnauthorizedCallback?.()
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res)
  }

  if (res.status === 204) return undefined as T

  const text = await res.text()
  if (!text) return undefined as T
  return JSON.parse(text) as T
}

export const apiClient = {
  get: <T>(path: string, options?: ApiRequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'GET' }),

  post: <T>(path: string, body?: unknown, options?: ApiRequestOptions) =>
    apiRequest<T>(path, {
      ...options,
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),

  postForm: <T>(path: string, formData: FormData, options?: ApiRequestOptions) =>
    apiRequest<T>(path, {
      ...options,
      method: 'POST',
      body: formData,
    }),

  patch: <T>(path: string, body?: unknown, options?: ApiRequestOptions) =>
    apiRequest<T>(path, {
      ...options,
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),

  delete: <T = void>(path: string, options?: ApiRequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'DELETE' }),
}
