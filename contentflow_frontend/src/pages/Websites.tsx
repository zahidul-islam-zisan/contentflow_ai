import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  CalendarClock,
  CalendarX,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Pencil,
  Plug,
  PlugZap,
  Plus,
  RotateCcw,
  Rocket,
  Search,
  Trash2,
  Unplug,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  PageHeader,
  Select,
  Skeleton,
  Tabs,
  Toggle,
} from '@/components/ui/primitives'
import { ConfirmDialog, Modal } from '@/components/ui/overlays'
import {
  InfoTip,
  Pagination,
  SiteIcon,
  WebStatusBadge,
  usePagination,
} from '@/components/shared/widgets'
import {
  WebsiteModal,
  toCreateWebsiteInput,
  type WebsiteFormPayload,
} from '@/components/website/WebsiteModal'
import { WebArticlePreview } from '@/components/website/WebArticlePreview'
import { getApiErrorMessage } from '@/features/content/hooks/useContentList'
import {
  extractJobBodyText,
  extractJobCategory,
  extractJobExcerpt,
  extractJobSlug,
  extractJobTags,
  extractJobTitle,
  mapPublishingStatusToLegacyWebStatus,
  toLocalDateTimeInput,
} from '@/features/publishing/job-helpers'
import {
  PUBLISHING_UPDATED_EVENT,
  notifyPublishingUpdated,
  type PublishingJobRecord,
  type WebsiteAuthTypeApi,
  type WebsiteIntegrationRecord,
} from '@/features/publishing/types'
import { isMockMode } from '@/services/api-client'
import { publishingService } from '@/services/publishing.service'
import { websiteIntegrationsService } from '@/services/website-integrations.service'
import { useApp } from '@/store/AppContext'
import type { WebStatus, WebTask, Website } from '@/types'
import { cn, fmtDate, fmtDateTime, fmtTime, timeAgo, uid } from '@/lib/utils'

type Tab = 'sites' | 'queue' | 'history'

const siteStatus = {
  CONNECTED: {
    label: 'Connected',
    cls: 'bg-success/10 text-success',
    icon: CheckCircle2,
  },
  ERROR: {
    label: 'Connection error',
    cls: 'bg-danger/10 text-danger',
    icon: AlertTriangle,
  },
  EXPIRED: {
    label: 'Expired',
    cls: 'bg-danger/10 text-danger',
    icon: AlertTriangle,
  },
  DISCONNECTED: {
    label: 'Disconnected',
    cls: 'bg-subtle text-muted',
    icon: Unplug,
  },
}

function mockWebsiteToRecord(w: Website): WebsiteIntegrationRecord {
  const authMap: Record<NonNullable<Website['authType']>, WebsiteAuthTypeApi> = {
    'Bearer token': 'BEARER_TOKEN',
    'API key header': 'API_KEY_HEADER',
    'Basic auth': 'BASIC_AUTH',
  }
  return {
    id: w.id,
    userId: 'demo',
    name: w.name,
    siteUrl: w.url,
    type: w.type === 'wordpress' ? 'WORDPRESS' : 'CUSTOM_API',
    status:
      w.status === 'connected'
        ? 'CONNECTED'
        : w.status === 'error'
          ? 'ERROR'
          : 'DISCONNECTED',
    isPublishingActive: w.publishing === 'active',
    defaultCategory: w.defaultCategory,
    wpUsername: w.username ?? null,
    authType: w.authType ? authMap[w.authType] : null,
    apiBaseUrl: w.apiBase ?? null,
    publishEndpoint: w.endpoint ?? null,
    hasCredentials: true,
    connectedAt: w.connectedAt ?? null,
    lastSyncAt: w.lastSync ?? null,
    lastError: w.error ?? null,
    createdAt: w.connectedAt ?? new Date().toISOString(),
    updatedAt: w.lastSync ?? new Date().toISOString(),
  }
}

function authLabel(authType: WebsiteAuthTypeApi | null): string {
  switch (authType) {
    case 'BEARER_TOKEN':
      return 'Bearer token'
    case 'API_KEY_HEADER':
      return 'API key header'
    case 'BASIC_AUTH':
      return 'Basic auth'
    case 'NONE':
      return 'None'
    default:
      return '—'
  }
}

export default function Websites() {
  const {
    websites: mockWebsites,
    setWebsites,
    webTasks: mockWebTasks,
    setWebTasks,
    settings,
    setSettings,
    toast,
  } = useApp()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>('sites')
  const [modal, setModal] = useState<{
    open: boolean
    editing: WebsiteIntegrationRecord | null
  }>({ open: false, editing: null })
  const [savingSite, setSavingSite] = useState(false)
  const [testing, setTesting] = useState<string | null>(null)
  const [disc, setDisc] = useState<WebsiteIntegrationRecord | null>(null)
  const [rm, setRm] = useState<WebsiteIntegrationRecord | null>(null)

  const [liveSites, setLiveSites] = useState<WebsiteIntegrationRecord[]>([])
  const [liveJobs, setLiveJobs] = useState<PublishingJobRecord[]>([])
  const [loading, setLoading] = useState(!isMockMode)
  const [loadError, setLoadError] = useState<string | null>(null)

  const loadLive = useCallback(async () => {
    if (isMockMode) return
    setLoading(true)
    setLoadError(null)
    try {
      const [sitesRes, jobsRes] = await Promise.all([
        websiteIntegrationsService.list(),
        publishingService.listJobs({
          targetType: 'WEBSITE_INTEGRATION',
          limit: 100,
          sortBy: 'updatedAt',
        }),
      ])
      setLiveSites(sitesRes)
      setLiveJobs(jobsRes.items)
    } catch (err) {
      setLoadError(
        getApiErrorMessage(err, 'Failed to load website integrations.'),
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadLive()
  }, [loadLive])

  useEffect(() => {
    if (isMockMode) return
    const handler = () => void loadLive()
    window.addEventListener(PUBLISHING_UPDATED_EVENT, handler)
    return () => window.removeEventListener(PUBLISHING_UPDATED_EVENT, handler)
  }, [loadLive])

  useEffect(() => {
    if (params.get('new')) {
      setModal({ open: true, editing: null })
      setParams({}, { replace: true })
    }
  }, [params, setParams])

  const sites: WebsiteIntegrationRecord[] = isMockMode
    ? mockWebsites.map(mockWebsiteToRecord)
    : liveSites

  const connectedSites = sites.filter((w) => w.status === 'CONNECTED')
  const siteName = (id: string) =>
    sites.find((w) => w.id === id)?.name ?? 'Removed website'

  const queueCount = isMockMode
    ? mockWebTasks.filter((t) => t.status !== 'published').length
    : liveJobs.filter(
        (j) => j.status !== 'PUBLISHED' && j.status !== 'CANCELLED',
      ).length

  const testConn = async (w: WebsiteIntegrationRecord) => {
    setTesting(w.id)
    if (isMockMode) {
      setTimeout(() => {
        setTesting(null)
        if (w.status === 'ERROR') {
          toast(
            `${w.name}: authentication failed (401). Update the credentials.`,
            'error',
          )
        } else {
          setWebsites((s) =>
            s.map((x) =>
              x.id === w.id ? { ...x, lastSync: new Date().toISOString() } : x,
            ),
          )
          toast(`${w.name}: connection is healthy.`)
        }
      }, 900)
      return
    }
    try {
      const res = await websiteIntegrationsService.testConnection(w.id)
      await loadLive()
      toast(res.message, res.success ? 'success' : 'error')
    } catch (err) {
      toast(getApiErrorMessage(err, 'Connection test failed.'), 'error')
    } finally {
      setTesting(null)
    }
  }

  const handleSaveSite = async (payload: WebsiteFormPayload) => {
    setSavingSite(true)
    if (isMockMode) {
      const now = new Date().toISOString()
      const legacyAuth: Website['authType'] =
        payload.authType === 'API_KEY_HEADER'
          ? 'API key header'
          : payload.authType === 'BASIC_AUTH'
            ? 'Basic auth'
            : 'Bearer token'
      const next: Website = {
        id: payload.existingId ?? uid(),
        name: payload.name,
        url: payload.siteUrl,
        type: payload.type === 'WORDPRESS' ? 'wordpress' : 'custom',
        status: 'connected',
        publishing: 'active',
        lastSync: now,
        connectedAt: now,
        username: payload.wpUsername,
        apiBase: payload.apiBaseUrl,
        authType: payload.type === 'CUSTOM_API' ? legacyAuth : undefined,
        endpoint: payload.publishEndpoint,
        defaultCategory: payload.defaultCategory,
      }
      setWebsites((s) =>
        payload.existingId
          ? s.map((x) => (x.id === payload.existingId ? next : x))
          : [...s, next],
      )
      setSavingSite(false)
      setModal({ open: false, editing: null })
      toast(
        payload.existingId
          ? `${payload.name} updated.`
          : `${payload.name} connected.`,
      )
      return
    }

    try {
      if (payload.existingId) {
        await websiteIntegrationsService.update(payload.existingId, {
          name: payload.name,
          siteUrl: payload.siteUrl,
          type: payload.type,
          defaultCategory: payload.defaultCategory,
          ...(payload.type === 'WORDPRESS'
            ? {
                wpUsername: payload.wpUsername,
                ...(payload.applicationPassword
                  ? { applicationPassword: payload.applicationPassword }
                  : {}),
              }
            : {
                authType: payload.authType,
                apiBaseUrl: payload.apiBaseUrl,
                publishEndpoint: payload.publishEndpoint,
                ...(payload.apiToken ? { apiToken: payload.apiToken } : {}),
              }),
        })
      } else {
        await websiteIntegrationsService.create(toCreateWebsiteInput(payload))
      }
      await loadLive()
      setModal({ open: false, editing: null })
      toast(
        payload.existingId
          ? `${payload.name} updated.`
          : `${payload.name} connected.`,
      )
    } catch (err) {
      toast(
        getApiErrorMessage(err, 'Failed to save website integration.'),
        'error',
      )
    } finally {
      setSavingSite(false)
    }
  }

  const handleTogglePublishing = async (
    w: WebsiteIntegrationRecord,
    nextActive: boolean,
  ) => {
    if (w.status !== 'CONNECTED') {
      toast('Fix the connection before enabling publishing.', 'error')
      return
    }
    if (isMockMode) {
      setWebsites((x) =>
        x.map((y) =>
          y.id === w.id
            ? { ...y, publishing: nextActive ? 'active' : 'paused' }
            : y,
        ),
      )
      toast(
        nextActive ? 'Publishing resumed.' : 'Publishing paused.',
        'info',
      )
      return
    }
    try {
      await websiteIntegrationsService.update(w.id, {
        isPublishingActive: nextActive,
      })
      await loadLive()
      toast(nextActive ? 'Publishing resumed.' : 'Publishing paused.', 'info')
    } catch (err) {
      toast(getApiErrorMessage(err, 'Failed to update publishing state.'), 'error')
    }
  }

  const handleDisconnect = async () => {
    if (!disc) return
    if (isMockMode) {
      setWebsites((s) =>
        s.map((x) =>
          x.id === disc.id
            ? { ...x, status: 'disconnected', publishing: 'paused', lastSync: undefined }
            : x,
        ),
      )
      toast(`${disc.name} disconnected.`, 'info')
      return
    }
    try {
      await websiteIntegrationsService.disconnect(disc.id)
      await loadLive()
      toast(`${disc.name} disconnected.`, 'info')
    } catch (err) {
      toast(getApiErrorMessage(err, 'Failed to disconnect website.'), 'error')
    }
  }

  const handleRemove = async () => {
    if (!rm) return
    if (isMockMode) {
      setWebsites((s) => s.filter((x) => x.id !== rm.id))
      setWebTasks((t) =>
        t.filter((x) => x.websiteId !== rm.id || x.status === 'published'),
      )
      toast('Website removed.', 'info')
      return
    }
    try {
      await websiteIntegrationsService.remove(rm.id)
      await loadLive()
      toast('Website removed.', 'info')
    } catch (err) {
      toast(
        getApiErrorMessage(
          err,
          'Could not remove website (it may have publishing history).',
        ),
        'error',
      )
    }
  }

  if (loading) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Website Integration"
          text="Loading connected websites and publishing tasks…"
        />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div>
        <PageHeader
          title="Website Integration"
          text="Publish articles directly to your own websites."
        />
        <Card>
          <ErrorState
            title="Could not load website integrations"
            text={loadError}
            onRetry={() => void loadLive()}
          />
        </Card>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Website Integration"
        text="Publish AI-generated or manual articles directly to your own websites."
        actions={
          <Button
            variant="primary"
            icon={Plus}
            onClick={() => setModal({ open: true, editing: null })}
          >
            Add website
          </Button>
        }
      />
      <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        tabs={[
          {
            id: 'sites',
            label: (
              <>
                <Globe className="h-4 w-4" />
                Integrations
              </>
            ),
          },
          {
            id: 'queue',
            label: (
              <>
                <CalendarClock className="h-4 w-4" />
                Publishing queue{' '}
                <span className="rounded-full bg-subtle px-1.5 text-xs">
                  {queueCount}
                </span>
              </>
            ),
          },
          {
            id: 'history',
            label: (
              <>
                <CheckCircle2 className="h-4 w-4" />
                History
              </>
            ),
          },
        ]}
      />

      {tab === 'sites' && (
        <div className="space-y-6">
          {sites.length === 0 ? (
            <Card>
              <EmptyState
                icon={Globe}
                title="No websites connected"
                text="Connect a WordPress site or a custom REST API to publish articles in one click."
                action={
                  <Button
                    variant="primary"
                    icon={Plug}
                    onClick={() => setModal({ open: true, editing: null })}
                  >
                    Connect website
                  </Button>
                }
              />
            </Card>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {sites.map((w) => {
                const s = siteStatus[w.status]
                return (
                  <Card
                    key={w.id}
                    className={cn(
                      'flex flex-col p-5',
                      w.status === 'ERROR' && 'border-danger/40',
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <SiteIcon size={44} />
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate font-display text-base font-bold">
                          {w.name}
                        </h3>
                        <p className="truncate text-sm text-muted">
                          {w.siteUrl}
                        </p>
                      </div>
                      <Badge className={s.cls}>
                        <s.icon className="h-3.5 w-3.5" />
                        {s.label}
                      </Badge>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-subtle p-3.5 text-sm">
                      <div>
                        <dt className="text-xs text-muted">Platform</dt>
                        <dd className="font-medium">
                          {w.type === 'WORDPRESS'
                            ? 'WordPress REST API'
                            : 'Custom REST API'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">
                          Last successful sync
                        </dt>
                        <dd className="font-medium">
                          {w.lastSyncAt ? timeAgo(w.lastSyncAt) : 'Never'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">
                          {w.type === 'WORDPRESS'
                            ? 'Username'
                            : 'Authentication'}
                        </dt>
                        <dd className="font-medium">
                          {w.type === 'WORDPRESS'
                            ? (w.wpUsername ?? '—')
                            : authLabel(w.authType)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">Credentials</dt>
                        <dd className="font-mono text-xs tracking-widest">
                          {w.hasCredentials ? '••••••••••••' : 'None'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">Publishing</dt>
                        <dd className="mt-0.5 flex items-center gap-2">
                          <Toggle
                            label={`Publishing for ${w.name}`}
                            checked={
                              w.isPublishingActive && w.status === 'CONNECTED'
                            }
                            onChange={(v) => void handleTogglePublishing(w, v)}
                          />
                          <span className="text-xs">
                            {w.isPublishingActive && w.status === 'CONNECTED'
                              ? 'Active'
                              : 'Paused'}
                          </span>
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">Default category</dt>
                        <dd className="font-medium">{w.defaultCategory}</dd>
                      </div>
                    </dl>
                    {w.lastError && w.status === 'ERROR' && (
                      <p
                        role="alert"
                        className="mt-3 flex items-start gap-2 rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger"
                      >
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {w.lastError}
                      </p>
                    )}
                    <div className="mt-4 flex flex-wrap gap-2">
                      {w.status === 'DISCONNECTED' ? (
                        <Button
                          variant="primary"
                          icon={Plug}
                          onClick={() => setModal({ open: true, editing: w })}
                        >
                          Reconnect website
                        </Button>
                      ) : (
                        <>
                          <Button
                            icon={PlugZap}
                            loading={testing === w.id}
                            onClick={() => void testConn(w)}
                          >
                            Test connection
                          </Button>
                          <Button
                            icon={Pencil}
                            onClick={() => setModal({ open: true, editing: w })}
                          >
                            Edit configuration
                          </Button>
                          <Button icon={Unplug} onClick={() => setDisc(w)}>
                            Disconnect
                          </Button>
                        </>
                      )}
                      <IconButton
                        icon={Trash2}
                        label="Remove website"
                        className="ml-auto hover:text-danger"
                        onClick={() => setRm(w)}
                      />
                    </div>
                  </Card>
                )
              })}
              <button
                type="button"
                onClick={() => setModal({ open: true, editing: null })}
                className="flex min-h-[200px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line text-muted transition-colors hover:border-brand hover:text-brand"
              >
                <Plus className="h-6 w-6" />
                <span className="text-sm font-semibold">
                  Add another website
                </span>
                <span className="text-xs">WordPress or custom REST API</span>
              </button>
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="lg:col-span-2">
              <CardHeader
                title="Publishing preferences"
                subtitle="Defaults for website publishing."
              />
              <div className="space-y-4 p-5">
                <Field label="Default website">
                  <Select
                    value={settings.defaultWebsiteId}
                    onChange={(e) => {
                      setSettings({ defaultWebsiteId: e.target.value })
                      toast('Default website updated.', 'info')
                    }}
                  >
                    {connectedSites.length === 0 && (
                      <option value="">No connected websites</option>
                    )}
                    {connectedSites.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="When I publish an article">
                  <Select
                    value={settings.defaultPublishBehavior}
                    onChange={(e) => {
                      setSettings({
                        defaultPublishBehavior: e.target
                          .value as typeof settings.defaultPublishBehavior,
                      })
                      toast('Preference saved.', 'info')
                    }}
                  >
                    <option value="publish">Publish immediately</option>
                    <option value="schedule">Schedule for later</option>
                    <option value="draft">Save as draft on my site</option>
                  </Select>
                </Field>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium">
                    Auto-generate SEO fields
                    <InfoTip text="Meta title, description, focus keyword and slug are generated with every article." />
                  </span>
                  <Toggle
                    label="Auto SEO"
                    checked={settings.seoAutoMeta}
                    onChange={(v) => setSettings({ seoAutoMeta: v })}
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium">
                    Auto-generate URL slug
                  </span>
                  <Toggle
                    label="Auto slug"
                    checked={settings.seoAutoSlug}
                    onChange={(v) => setSettings({ seoAutoSlug: v })}
                  />
                </div>
              </div>
            </Card>
            <Card className="lg:col-span-3">
              <CardHeader
                title="Recent publishing activity"
                subtitle="Latest website publishing events."
              />
              <ul className="mt-2 divide-y divide-line">
                {(isMockMode
                  ? [...mockWebTasks]
                      .filter(
                        (t) =>
                          t.status === 'published' ||
                          t.status === 'failed' ||
                          t.status === 'publishing',
                      )
                      .sort(
                        (a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt),
                      )
                      .slice(0, 5)
                      .map((t) => ({
                        id: t.id,
                        title: t.title,
                        site: siteName(t.websiteId),
                        updatedAt: t.updatedAt,
                        status: t.status,
                      }))
                  : [...liveJobs]
                      .filter(
                        (j) =>
                          j.status === 'PUBLISHED' ||
                          j.status === 'FAILED' ||
                          j.status === 'PUBLISHING',
                      )
                      .slice(0, 5)
                      .map((j) => ({
                        id: j.id,
                        title: extractJobTitle(j),
                        site:
                          j.websiteIntegration?.name ??
                          siteName(j.websiteIntegrationId ?? ''),
                        updatedAt: j.updatedAt,
                        status: mapPublishingStatusToLegacyWebStatus(j.status),
                      }))
                ).map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center gap-3 px-5 py-3"
                  >
                    <span
                      className={cn(
                        'h-2 w-2 shrink-0 rounded-full',
                        item.status === 'failed'
                          ? 'bg-danger'
                          : item.status === 'publishing'
                            ? 'bg-accent'
                            : 'bg-success',
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {item.title}
                      </p>
                      <p className="text-xs text-muted">
                        {item.site} · {timeAgo(item.updatedAt)}
                      </p>
                    </div>
                    <WebStatusBadge status={item.status} />
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      )}
      {tab === 'queue' && (
        <QueueTab
          sites={sites}
          liveJobs={liveJobs}
          onRefresh={loadLive}
          siteName={siteName}
        />
      )}
      {tab === 'history' && (
        <HistoryTab sites={sites} liveJobs={liveJobs} siteName={siteName} />
      )}

      <WebsiteModal
        open={modal.open}
        editing={modal.editing}
        submitting={savingSite}
        onClose={() => !savingSite && setModal({ open: false, editing: null })}
        onSave={handleSaveSite}
      />
      <ConfirmDialog
        open={!!disc}
        onClose={() => setDisc(null)}
        danger
        title={`Disconnect ${disc?.name}?`}
        confirmLabel="Disconnect"
        text="Scheduled articles for this website will fail until you reconnect."
        onConfirm={() => void handleDisconnect()}
      />
      <ConfirmDialog
        open={!!rm}
        onClose={() => setRm(null)}
        danger
        title={`Remove ${rm?.name}?`}
        confirmLabel="Remove"
        text="The integration will be deleted. Published articles stay on your website."
        onConfirm={() => void handleRemove()}
      />
    </div>
  )
}

function toWebTaskFromJob(job: PublishingJobRecord): WebTask {
  return {
    id: job.id,
    title: extractJobTitle(job),
    websiteId: job.websiteIntegrationId ?? '',
    status: mapPublishingStatusToLegacyWebStatus(job.status),
    scheduledAt: job.scheduledAt ?? undefined,
    publishedAt: job.publishedAt ?? undefined,
    updatedAt: job.updatedAt,
    slug: extractJobSlug(job),
    excerpt: extractJobExcerpt(job),
    body: extractJobBodyText(job),
    category: extractJobCategory(job),
    tags: extractJobTags(job),
    url: job.externalPostUrl ?? undefined,
    error: job.errorMessage ?? undefined,
  }
}

function QueueTab({
  sites,
  liveJobs,
  onRefresh,
  siteName,
}: {
  sites: WebsiteIntegrationRecord[]
  liveJobs: PublishingJobRecord[]
  onRefresh: () => Promise<void>
  siteName: (id: string) => string
}) {
  const { webTasks: mockTasks, setWebTasks, toast } = useApp()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<WebStatus | 'all'>('all')
  const [site, setSite] = useState('all')
  const [edit, setEdit] = useState<WebTask | null>(null)
  const [when, setWhen] = useState('')
  const [cancel, setCancel] = useState<WebTask | null>(null)
  const [del, setDel] = useState<WebTask | null>(null)
  const [preview, setPreview] = useState<WebTask | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const allTasks: WebTask[] = useMemo(
    () =>
      isMockMode
        ? mockTasks
        : liveJobs
            .filter((j) => j.status !== 'CANCELLED')
            .map(toWebTaskFromJob),
    [mockTasks, liveJobs],
  )

  const rows = useMemo(
    () =>
      allTasks
        .filter(
          (t) =>
            t.status !== 'published' &&
            (status === 'all' || t.status === status) &&
            (site === 'all' || t.websiteId === site) &&
            (!q || t.title.toLowerCase().includes(q.toLowerCase())),
        )
        .sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)),
    [allTasks, q, status, site],
  )
  const pg = usePagination(rows, 6, `${q}|${status}|${site}`)

  const patchMock = (id: string, p: Partial<WebTask>) =>
    setWebTasks((s) =>
      s.map((t) =>
        t.id === id ? { ...t, ...p, updatedAt: new Date().toISOString() } : t,
      ),
    )

  const publish = async (t: WebTask) => {
    const w = sites.find((x) => x.id === t.websiteId)
    if (!w || w.status !== 'CONNECTED') {
      toast(
        `${siteName(t.websiteId)} isn’t connected. Fix the connection first.`,
        'error',
      )
      return
    }
    if (isMockMode) {
      patchMock(t.id, { status: 'publishing', error: undefined })
      setTimeout(() => {
        patchMock(t.id, {
          status: 'published',
          publishedAt: new Date().toISOString(),
          scheduledAt: undefined,
          url: `${w.siteUrl}/${t.slug}`,
        })
        toast(`“${t.title.slice(0, 40)}…” is live on ${w.name}.`)
      }, 900)
      return
    }
    setBusyId(t.id)
    try {
      if (t.status === 'failed') {
        await publishingService.retryJob(t.id)
      }
      await publishingService.publishNow(t.id)
      await onRefresh()
      notifyPublishingUpdated()
      toast(`“${t.title.slice(0, 40)}…” published to ${w.name}.`)
    } catch (err) {
      toast(getApiErrorMessage(err, 'Publishing failed.'), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const saveSchedule = async () => {
    if (!edit) return
    if (new Date(when).getTime() < Date.now()) {
      toast('Choose a time in the future.', 'error')
      return
    }
    const iso = new Date(when).toISOString()
    if (isMockMode) {
      patchMock(edit.id, {
        status: 'scheduled',
        scheduledAt: iso,
        error: undefined,
      })
      setEdit(null)
      toast('Schedule updated.')
      return
    }
    setBusyId(edit.id)
    try {
      await publishingService.updateJob(edit.id, {
        status: 'SCHEDULED',
        scheduledAt: iso,
      })
      await onRefresh()
      notifyPublishingUpdated()
      setEdit(null)
      toast('Schedule updated.')
    } catch (err) {
      toast(getApiErrorMessage(err, 'Failed to update schedule.'), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const confirmCancel = async () => {
    if (!cancel) return
    if (isMockMode) {
      patchMock(cancel.id, { status: 'draft', scheduledAt: undefined })
      toast('Schedule cancelled. Moved to drafts.', 'info')
      return
    }
    try {
      await publishingService.cancelJob(cancel.id)
      await onRefresh()
      notifyPublishingUpdated()
      toast('Website publishing task cancelled.', 'info')
    } catch (err) {
      toast(getApiErrorMessage(err, 'Failed to cancel task.'), 'error')
    }
  }

  const confirmDelete = async () => {
    if (!del) return
    if (isMockMode) {
      setWebTasks((s) => s.filter((t) => t.id !== del.id))
      toast('Task deleted.', 'info')
      return
    }
    try {
      await publishingService.removeJob(del.id)
      await onRefresh()
      notifyPublishingUpdated()
      toast('Task deleted.', 'info')
    } catch (err) {
      toast(getApiErrorMessage(err, 'Failed to delete task.'), 'error')
    }
  }

  const counts = (s: WebStatus | 'all') =>
    allTasks.filter(
      (t) => t.status !== 'published' && (s === 'all' || t.status === s),
    ).length

  return (
    <div>
      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input
            className="!pl-9"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search article titles…"
            aria-label="Search queue"
          />
        </div>
        <Select
          className="w-auto"
          value={status}
          onChange={(e) => setStatus(e.target.value as WebStatus | 'all')}
          aria-label="Status filter"
        >
          <option value="all">All statuses ({counts('all')})</option>
          {(['draft', 'scheduled', 'publishing', 'failed'] as WebStatus[]).map(
            (s) => (
              <option key={s} value={s}>
                {s[0].toUpperCase() + s.slice(1)} ({counts(s)})
              </option>
            ),
          )}
        </Select>
        <Select
          className="w-auto"
          value={site}
          onChange={(e) => setSite(e.target.value)}
          aria-label="Website filter"
        >
          <option value="all">All websites</option>
          {sites.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </Select>
      </Card>
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title="No website tasks"
            text="Create an article in AI Content Studio and publish or schedule it to a connected website to queue it here."
          />
        ) : (
          <>
            <div className="hidden grid-cols-[1fr_150px_150px_110px_130px_190px] gap-4 border-b border-line bg-subtle/50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted xl:grid">
              <span>Article</span>
              <span>Website</span>
              <span>Scheduled</span>
              <span>Status</span>
              <span>Updated</span>
              <span className="text-right">Actions</span>
            </div>
            <ul className="divide-y divide-line">
              {pg.slice.map((t) => (
                <li
                  key={t.id}
                  className="grid items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-subtle/50 xl:grid-cols-[1fr_150px_150px_110px_130px_190px]"
                >
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-sm font-semibold">
                      {t.title}
                    </p>
                    {t.error && (
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-danger">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        {t.error}
                      </p>
                    )}
                  </div>
                  <span className="flex items-center gap-1.5 text-sm text-muted">
                    <Globe className="h-3.5 w-3.5" />
                    {siteName(t.websiteId)}
                  </span>
                  <span className="flex items-center gap-1.5 text-sm">
                    {t.scheduledAt ? (
                      <>
                        <Clock className="h-3.5 w-3.5 text-muted" />
                        {fmtDate(t.scheduledAt)}, {fmtTime(t.scheduledAt)}
                      </>
                    ) : (
                      <span className="text-muted">Not scheduled</span>
                    )}
                  </span>
                  <span>
                    <WebStatusBadge status={t.status} />
                  </span>
                  <span className="text-sm text-muted">
                    {timeAgo(t.updatedAt)}
                  </span>
                  <div className="flex items-center gap-1 xl:justify-end">
                    {t.status === 'failed' ? (
                      <Button
                        size="sm"
                        variant="primary"
                        icon={RotateCcw}
                        loading={busyId === t.id}
                        onClick={() => void publish(t)}
                      >
                        Retry
                      </Button>
                    ) : t.status === 'publishing' ? (
                      <Button size="sm" loading disabled>
                        Publishing
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        icon={Rocket}
                        loading={busyId === t.id}
                        onClick={() => void publish(t)}
                      >
                        Publish now
                      </Button>
                    )}
                    <IconButton
                      icon={CalendarClock}
                      label="Edit schedule"
                      disabled={t.status === 'publishing'}
                      onClick={() => {
                        setEdit(t)
                        setWhen(toLocalDateTimeInput(t.scheduledAt))
                      }}
                    />
                    <IconButton
                      icon={Eye}
                      label="Preview article"
                      onClick={() => setPreview(t)}
                    />
                    {t.status === 'scheduled' ? (
                      <IconButton
                        icon={CalendarX}
                        label="Cancel schedule"
                        onClick={() => setCancel(t)}
                      />
                    ) : (
                      <IconButton
                        icon={Trash2}
                        label="Delete task"
                        className="hover:text-danger"
                        disabled={t.status === 'publishing'}
                        onClick={() => setDel(t)}
                      />
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <Pagination {...pg} onChange={pg.setPage} />
          </>
        )}
      </Card>

      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        title="Edit schedule"
        description={edit?.title}
        footer={
          <>
            <Button onClick={() => setEdit(null)}>Cancel</Button>
            <Button
              variant="primary"
              loading={!!edit && busyId === edit.id}
              onClick={() => void saveSchedule()}
            >
              Save schedule
            </Button>
          </>
        }
      >
        <Field label="Publish at">
          <Input
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
          />
        </Field>
      </Modal>
      <ConfirmDialog
        open={!!cancel}
        onClose={() => setCancel(null)}
        title="Cancel scheduled publishing?"
        confirmLabel="Cancel schedule"
        text="The article publishing task will be cancelled and will not be published."
        danger
        onConfirm={() => void confirmCancel()}
      />
      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        title="Delete this task?"
        confirmLabel="Delete"
        danger
        text="The queued article will be removed. This doesn’t affect your website."
        onConfirm={() => void confirmDelete()}
      />
      <ArticleModal
        task={preview}
        sites={sites}
        onClose={() => setPreview(null)}
        siteName={siteName}
      />
    </div>
  )
}

function ArticleModal({
  task,
  sites,
  onClose,
  siteName,
}: {
  task: WebTask | null
  sites: WebsiteIntegrationRecord[]
  onClose: () => void
  siteName: (id: string) => string
}) {
  if (!task) return null
  const w = sites.find((x) => x.id === task.websiteId)
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title="Article preview"
      description={`How it appears on ${siteName(task.websiteId)}`}
    >
      <WebArticlePreview
        a={{
          title: task.title,
          body: task.body,
          excerpt: task.excerpt,
          category: task.category,
          slug: task.slug,
          tags: task.tags,
          siteName: siteName(task.websiteId),
          siteUrl: w?.siteUrl ?? 'https://example.com',
          date: task.publishedAt ?? task.scheduledAt,
          imageSeed: task.id,
        }}
      />
    </Modal>
  )
}

function HistoryTab({
  sites,
  liveJobs,
  siteName,
}: {
  sites: WebsiteIntegrationRecord[]
  liveJobs: PublishingJobRecord[]
  siteName: (id: string) => string
}) {
  const { webTasks: mockTasks, toast } = useApp()
  const [q, setQ] = useState('')
  const [preview, setPreview] = useState<WebTask | null>(null)

  const allPublished: WebTask[] = useMemo(
    () =>
      isMockMode
        ? mockTasks.filter((t) => t.status === 'published')
        : liveJobs
            .filter((j) => j.status === 'PUBLISHED')
            .map(toWebTaskFromJob),
    [mockTasks, liveJobs],
  )

  const rows = useMemo(
    () =>
      allPublished
        .filter((t) => !q || t.title.toLowerCase().includes(q.toLowerCase()))
        .sort(
          (a, b) => +new Date(b.publishedAt ?? 0) - +new Date(a.publishedAt ?? 0),
        ),
    [allPublished, q],
  )
  const pg = usePagination(rows, 6, q)

  return (
    <div>
      <Card className="mb-4 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input
            className="!pl-9"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search published articles…"
            aria-label="Search history"
          />
        </div>
      </Card>
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="No published articles"
            text="Articles published to your websites will be listed here."
          />
        ) : (
          <>
            <div className="hidden grid-cols-[1fr_150px_130px_220px_110px_120px] gap-4 border-b border-line bg-subtle/50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted xl:grid">
              <span>Article</span>
              <span>Website</span>
              <span>Published</span>
              <span>URL</span>
              <span>Status</span>
              <span className="text-right">Action</span>
            </div>
            <ul className="divide-y divide-line">
              {pg.slice.map((t) => (
                <li
                  key={t.id}
                  className="grid items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-subtle/50 xl:grid-cols-[1fr_150px_130px_220px_110px_120px]"
                >
                  <p className="line-clamp-2 text-sm font-semibold">
                    {t.title}
                  </p>
                  <span className="text-sm text-muted">
                    {siteName(t.websiteId)}
                  </span>
                  <span className="text-sm text-muted">
                    {fmtDateTime(t.publishedAt)}
                  </span>
                  <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
                    <span className="truncate">{t.url}</span>
                    <button
                      type="button"
                      aria-label="Copy URL"
                      onClick={() => {
                        navigator.clipboard?.writeText(t.url ?? '').catch(() => {})
                        toast('URL copied.', 'info')
                      }}
                      className="shrink-0 hover:text-ink"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </span>
                  <span>
                    <WebStatusBadge status="published" />
                  </span>
                  <div className="xl:text-right">
                    <Button
                      size="sm"
                      icon={ExternalLink}
                      onClick={() => setPreview(t)}
                    >
                      View article
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <Pagination {...pg} onChange={pg.setPage} />
          </>
        )}
      </Card>
      <ArticleModal
        task={preview}
        sites={sites}
        onClose={() => setPreview(null)}
        siteName={siteName}
      />
    </div>
  )
}
