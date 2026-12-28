import {
  ApiError,
  apiClient,
  getAccessToken,
  isMockMode,
  setAccessToken,
} from './api-client'

export interface AuthUser {
  id: string
  name: string
  email: string
  role: string
}

export interface LoginPayload {
  email: string
  password: string
  rememberMe: boolean
}

export interface AuthResponse {
  user: AuthUser
  accessToken?: string
}

export interface AuthAdapter {
  login(payload: LoginPayload): Promise<AuthResponse>
  refresh(): Promise<AuthResponse>
  logout(): Promise<void>
  getMe(): Promise<AuthUser>
}

export class AuthError extends Error {
  status: number
  constructor(message: string, status = 401) {
    super(message)
    this.name = 'AuthError'
    this.status = status
  }
}

export { getAccessToken }

function mapAuthError(err: unknown, fallback = 'Authentication failed.'): never {
  if (err instanceof AuthError) throw err
  if (err instanceof ApiError) throw new AuthError(err.message, err.status)
  throw new AuthError(fallback, 500)
}

/* -------------------------------------------------------------------------- */
/*  NestJS HTTP Auth Adapter (HttpOnly refresh cookie + in-memory access JWT) */
/* -------------------------------------------------------------------------- */

export const httpAuthAdapter: AuthAdapter = {
  async login(payload) {
    try {
      const data = await apiClient.post<AuthResponse>('/auth/login', payload, {
        skipAuthRefresh: true,
      })
      setAccessToken(data.accessToken ?? null)
      return data
    } catch (err) {
      mapAuthError(err)
    }
  },
  async refresh() {
    try {
      const data = await apiClient.post<AuthResponse>('/auth/refresh', undefined, {
        skipAuthRefresh: true,
      })
      setAccessToken(data.accessToken ?? null)
      return data
    } catch (err) {
      setAccessToken(null)
      mapAuthError(err, 'Session expired.')
    }
  },
  async logout() {
    try {
      await apiClient.post<void>('/auth/logout', undefined, {
        skipAuthRefresh: true,
      })
    } finally {
      setAccessToken(null)
    }
  },
  async getMe() {
    try {
      return await apiClient.get<AuthUser>('/auth/me', {
        skipAuthRefresh: true,
      })
    } catch (err) {
      mapAuthError(err, 'Unauthenticated.')
    }
  },
}

/* -------------------------------------------------------------------------- */
/*  Mock Auth Adapter (UI development only; never stores passwords)           */
/* -------------------------------------------------------------------------- */

const SESSION_KEY = 'cf:auth_session'

function readSession(): AuthUser | null {
  try {
    const raw =
      localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as AuthUser) : null
  } catch {
    return null
  }
}

function writeSession(user: AuthUser, rememberMe: boolean) {
  try {
    localStorage.removeItem(SESSION_KEY)
    sessionStorage.removeItem(SESSION_KEY)
    const store = rememberMe ? localStorage : sessionStorage
    store.setItem(SESSION_KEY, JSON.stringify(user))
  } catch {
    // ignore storage errors
  }
}

function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY)
    sessionStorage.removeItem(SESSION_KEY)
  } catch {
    // ignore storage errors
  }
}

export const mockAuthAdapter: AuthAdapter = {
  async login({ email, password, rememberMe }) {
    await new Promise((r) => setTimeout(r, 750))
    const normalized = email.trim().toLowerCase()

    // Allow demonstrating invalid credentials without hardcoding production secrets
    if (
      normalized.includes('invalid') ||
      password === 'wrong' ||
      password.length < 6
    ) {
      throw new AuthError('Invalid email or password. Please try again.', 401)
    }

    const user: AuthUser = {
      id: 'admin-1',
      name: 'Zahidul Islam',
      email: normalized,
      role: 'Workspace Admin',
    }
    const token = 'mock-access-token'
    setAccessToken(token)
    writeSession(user, rememberMe)
    return { user, accessToken: token }
  },

  async refresh() {
    await new Promise((r) => setTimeout(r, 200))
    const user = readSession()
    if (!user) throw new AuthError('Session expired.', 401)
    const token = 'mock-access-token'
    setAccessToken(token)
    return { user, accessToken: token }
  },

  async logout() {
    await new Promise((r) => setTimeout(r, 250))
    setAccessToken(null)
    clearSession()
  },

  async getMe() {
    await new Promise((r) => setTimeout(r, 200))
    const user = readSession()
    if (!user) throw new AuthError('Unauthenticated.', 401)
    return user
  },
}

export const authService: AuthAdapter = isMockMode
  ? mockAuthAdapter
  : httpAuthAdapter
export const isMockAuth = isMockMode
