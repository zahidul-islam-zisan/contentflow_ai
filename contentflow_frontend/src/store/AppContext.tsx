import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ChannelConfig, Conversation, KnowledgeItem, MediaAsset, NotificationItem, Post, Settings, SocialAccount, WebTask, Website } from '@/types'
import { initialChannels, initialConversations, initialKnowledge, initialWebTasks, initialWebsites } from '@/data/automation'
import { initialAccounts, initialMedia, initialNotifications, initialPosts, initialSettings } from '@/data/mock'
import { uid } from '@/lib/utils'

function usePersisted<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem('cf:' + key)
      if (!raw) return initial
      const parsed = JSON.parse(raw)
      // merge defaults so newly added settings fields exist for returning users
      return initial && typeof initial === 'object' && !Array.isArray(initial) ? ({ ...initial, ...parsed } as T) : (parsed as T)
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try { localStorage.setItem('cf:' + key, JSON.stringify(v)) } catch { /* ignore */ }
  }, [key, v])
  return [v, setV] as const
}

export interface Toast { id: string; message: string; tone: 'success' | 'error' | 'info'; action?: { label: string; run: () => void } }

interface Ctx {
  posts: Post[]
  addPost: (p: Omit<Post, 'id' | 'createdAt' | 'updatedAt'>) => Post
  updatePost: (id: string, patch: Partial<Post>) => void
  deletePost: (id: string) => void
  duplicatePost: (id: string) => void
  restorePost: (p: Post) => void
  accounts: SocialAccount[]
  setAccount: (platform: SocialAccount['platform'], patch: Partial<SocialAccount>) => void
  settings: Settings
  setSettings: (patch: Partial<Settings>) => void
  notifications: NotificationItem[]
  markAllRead: () => void
  websites: Website[]
  setWebsites: React.Dispatch<React.SetStateAction<Website[]>>
  webTasks: WebTask[]
  setWebTasks: React.Dispatch<React.SetStateAction<WebTask[]>>
  channels: ChannelConfig[]
  setChannels: React.Dispatch<React.SetStateAction<ChannelConfig[]>>
  conversations: Conversation[]
  setConversations: React.Dispatch<React.SetStateAction<Conversation[]>>
  knowledge: KnowledgeItem[]
  setKnowledge: React.Dispatch<React.SetStateAction<KnowledgeItem[]>>
  media: MediaAsset[]
  addMedia: (m: Omit<MediaAsset, 'id'>) => void
  removeMedia: (id: string) => void
  toasts: Toast[]
  toast: (message: string, tone?: Toast['tone'], action?: Toast['action']) => void
  dismissToast: (id: string) => void
  scheduleOpen: boolean
  scheduleDefaults?: Partial<Post>
  openSchedule: (defaults?: Partial<Post>) => void
  closeSchedule: () => void
  resetDemo: () => void
}

const AppCtx = createContext<Ctx | null>(null)
export const useApp = () => {
  const c = useContext(AppCtx)
  if (!c) throw new Error('useApp outside provider')
  return c
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [posts, setPosts] = usePersisted<Post[]>('posts', initialPosts)
  const [accounts, setAccounts] = usePersisted('accounts', initialAccounts)
  const [settings, setSettingsState] = usePersisted('settings', initialSettings)
  const [notifications, setNotifications] = usePersisted('notifs', initialNotifications)
  const [media, setMedia] = usePersisted('media', initialMedia)
  const [websites, setWebsites] = usePersisted('websites', initialWebsites)
  const [webTasks, setWebTasks] = usePersisted('webtasks', initialWebTasks)
  const [channels, setChannels] = usePersisted('channels', initialChannels)
  const [conversations, setConversations] = usePersisted('convs', initialConversations)
  const [knowledge, setKnowledge] = usePersisted('kb', initialKnowledge)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [scheduleDefaults, setScheduleDefaults] = useState<Partial<Post>>()

  const dismissToast = useCallback((id: string) => setToasts((t) => t.filter((x) => x.id !== id)), [])
  const toast = useCallback((message: string, tone: Toast['tone'] = 'success', action?: Toast['action']) => {
    const id = uid()
    setToasts((t) => [...t.slice(-3), { id, message, tone, action }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000)
  }, [])

  // theme
  useEffect(() => {
    const apply = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
      document.documentElement.classList.toggle('dark', dark)
    }
    apply()
    const mq = matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [settings.theme])

  const value = useMemo<Ctx>(() => ({
    posts,
    addPost: (p) => {
      const now = new Date().toISOString()
      const post: Post = { ...p, id: uid(), createdAt: now, updatedAt: now }
      setPosts((s) => [post, ...s])
      return post
    },
    updatePost: (id, patch) => setPosts((s) => s.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p))),
    deletePost: (id) => setPosts((s) => s.filter((p) => p.id !== id)),
    restorePost: (p) => setPosts((s) => [p, ...s]),
    duplicatePost: (id) =>
      setPosts((s) => {
        const o = s.find((p) => p.id === id)
        if (!o) return s
        const now = new Date().toISOString()
        return [{ ...o, id: uid(), headline: o.headline + ' (Copy)', status: 'draft', scheduledAt: undefined, publishedAt: undefined, metrics: undefined, error: undefined, createdAt: now, updatedAt: now }, ...s]
      }),
    accounts,
    setAccount: (platform, patch) => setAccounts((s) => s.map((a) => (a.platform === platform ? { ...a, ...patch } : a))),
    settings,
    setSettings: (patch) => setSettingsState((s) => ({ ...s, ...patch })),
    notifications,
    markAllRead: () => setNotifications((n) => n.map((x) => ({ ...x, read: true }))),
    websites, setWebsites, webTasks, setWebTasks, channels, setChannels, conversations, setConversations, knowledge, setKnowledge,
    media,
    addMedia: (m) => setMedia((s) => [{ ...m, id: uid() }, ...s]),
    removeMedia: (id) => setMedia((s) => s.filter((m) => m.id !== id)),
    toasts, toast, dismissToast,
    scheduleOpen, scheduleDefaults,
    openSchedule: (d) => { setScheduleDefaults(d); setScheduleOpen(true) },
    closeSchedule: () => setScheduleOpen(false),
    resetDemo: () => {
      setPosts(initialPosts); setAccounts(initialAccounts); setSettingsState(initialSettings)
      setNotifications(initialNotifications); setMedia(initialMedia)
      setWebsites(initialWebsites); setWebTasks(initialWebTasks); setChannels(initialChannels); setConversations(initialConversations); setKnowledge(initialKnowledge)
    },
  }), [posts, accounts, settings, notifications, media, websites, webTasks, channels, conversations, knowledge, toasts, toast, dismissToast, scheduleOpen, scheduleDefaults,
    setPosts, setAccounts, setSettingsState, setNotifications, setMedia, setWebsites, setWebTasks, setChannels, setConversations, setKnowledge])

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
}
