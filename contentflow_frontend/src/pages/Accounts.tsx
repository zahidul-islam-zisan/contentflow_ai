import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Link2,
  RefreshCw,
  ShieldCheck,
  Unlink,
  Users,
} from 'lucide-react'
import {
  Avatar,
  Badge,
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  PageHeader,
  PlatformIcon,
  Skeleton,
} from '@/components/ui/primitives'
import { ConfirmDialog, Modal } from '@/components/ui/overlays'
import { getApiErrorMessage } from '@/features/content/hooks/useContentList'
import type {
  SocialAccountPlatform,
  SocialAccountRecord,
} from '@/features/publishing/types'
import { isMockMode } from '@/services/api-client'
import { socialAccountsService } from '@/services/social-accounts.service'
import { useApp } from '@/store/AppContext'
import type { Platform } from '@/types'
import { cn, compact, fmtDate, platformMeta } from '@/lib/utils'

const accountDefaults: Record<
  Platform,
  { name: string; handle: string; followers: number; externalId: string }
> = {
  facebook: {
    name: 'Daily Horizon News',
    handle: '@dailyhorizonnews',
    followers: 128400,
    externalId: 'fb_page_10483921',
  },
  instagram: {
    name: 'Daily Horizon',
    handle: '@dailyhorizon.news',
    followers: 84200,
    externalId: 'ig_biz_20918472',
  },
  linkedin: {
    name: 'Daily Horizon Media',
    handle: 'company/daily-horizon',
    followers: 21700,
    externalId: 'li_org_88392011',
  },
}

const perms: Record<Platform, string[]> = {
  facebook: [
    'Publish posts to your Page',
    'Read Page insights',
    'Manage Page content',
  ],
  instagram: [
    'Publish photos and carousels',
    'Read account insights',
    'Manage comments',
  ],
  linkedin: [
    'Share updates as your organization',
    'Read post analytics',
    'Read organization profile',
  ],
}

const toApiPlatform = (p: Platform): SocialAccountPlatform =>
  p.toUpperCase() as SocialAccountPlatform

export default function Accounts() {
  const { accounts: mockAccounts, setAccount, toast } = useApp()
  const [searchParams, setSearchParams] = useSearchParams()
  const [liveAccounts, setLiveAccounts] = useState<SocialAccountRecord[]>([])
  const [loading, setLoading] = useState(!isMockMode)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [connecting, setConnecting] = useState<Platform | null>(null)
  const [saving, setSaving] = useState(false)
  const [oauthBusy, setOauthBusy] = useState(false)
  const [syncingId, setSyncingId] = useState<string | null>(null)
  const [disc, setDisc] = useState<{
    platform: Platform
    recordId?: string
  } | null>(null)

  // Connect form inputs (live mode)
  const [displayName, setDisplayName] = useState('')
  const [handle, setHandle] = useState('')
  const [externalAccountId, setExternalAccountId] = useState('')
  const [accessToken, setAccessToken] = useState('')

  const loadLive = useCallback(async () => {
    if (isMockMode) return
    setLoading(true)
    setLoadError(null)
    try {
      const rows = await socialAccountsService.list()
      setLiveAccounts(rows)
    } catch (err) {
      setLoadError(
        getApiErrorMessage(err, 'Failed to load connected social accounts.'),
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadLive()
  }, [loadLive])

  useEffect(() => {
    const oauthStatus = searchParams.get('oauth')
    if (!oauthStatus) return
    const provider = searchParams.get('provider') ?? 'account'
    if (oauthStatus === 'success') {
      toast(`${provider.toUpperCase()} connected via OAuth.`)
      void loadLive()
    } else if (oauthStatus === 'error') {
      toast(
        searchParams.get('reason') ?? `OAuth connection failed for ${provider}.`,
        'error',
      )
    }
    setSearchParams({}, { replace: true })
  }, [searchParams, setSearchParams, toast, loadLive])

  const handleStartOAuth = async (platform: Platform) => {
    const provider = platform === 'linkedin' ? 'linkedin' : 'meta'
    setOauthBusy(true)
    try {
      const res = await socialAccountsService.getOAuthUrl(provider)
      window.location.assign(res.authorizeUrl)
    } catch (err) {
      toast(
        getApiErrorMessage(
          err,
          `OAuth is not configured for ${platformMeta[platform].label}. Paste an access token manually instead.`,
        ),
        'error',
      )
    } finally {
      setOauthBusy(false)
    }
  }

  const openConnect = (platform: Platform, existing?: SocialAccountRecord) => {
    const def = accountDefaults[platform]
    setDisplayName(existing?.displayName ?? def.name)
    setHandle(existing?.handle ?? def.handle)
    setExternalAccountId(existing?.externalAccountId ?? def.externalId)
    setAccessToken('')
    setConnecting(platform)
  }

  const slots: Array<{
    platform: Platform
    status: 'connected' | 'disconnected' | 'expired'
    name?: string
    handle?: string
    followers?: number
    connectedAt?: string
    lastError?: string | null
    record?: SocialAccountRecord
  }> = isMockMode
    ? mockAccounts.map((a) => ({ ...a }))
    : (['facebook', 'instagram', 'linkedin'] as Platform[]).map((platform) => {
        const record = liveAccounts.find(
          (r) => r.platform === toApiPlatform(platform),
        )
        if (!record) {
          return { platform, status: 'disconnected' as const }
        }
        const status: 'connected' | 'disconnected' | 'expired' =
          record.status === 'CONNECTED'
            ? 'connected'
            : record.status === 'EXPIRED' || record.status === 'ERROR'
              ? 'expired'
              : 'disconnected'
        return {
          platform,
          status,
          name: record.displayName,
          handle: record.handle ?? undefined,
          followers: record.followersCount ?? 0,
          connectedAt: record.connectedAt ?? undefined,
          lastError: record.lastError,
          record,
        }
      })

  const authorize = async () => {
    if (!connecting) return
    const p = connecting
    setSaving(true)

    if (isMockMode) {
      setTimeout(() => {
        setAccount(p, {
          status: 'connected',
          name: accountDefaults[p].name,
          handle: accountDefaults[p].handle,
          followers: accountDefaults[p].followers,
          connectedAt: new Date().toISOString(),
        })
        toast(`${platformMeta[p].label} connected successfully.`)
        setSaving(false)
        setConnecting(null)
      }, 600)
      return
    }

    try {
      const existing = liveAccounts.find(
        (r) => r.platform === toApiPlatform(p),
      )
      if (existing) {
        await socialAccountsService.reconnect(existing.id, {
          accessToken: accessToken.trim() || undefined,
          scopes: perms[p],
        })
        if (
          displayName.trim() !== existing.displayName ||
          (handle.trim() || null) !== existing.handle
        ) {
          await socialAccountsService.update(existing.id, {
            displayName: displayName.trim() || existing.displayName,
            handle: handle.trim() || null,
          })
        }
      } else {
        await socialAccountsService.connect({
          platform: toApiPlatform(p),
          externalAccountId:
            externalAccountId.trim() || accountDefaults[p].externalId,
          displayName: displayName.trim() || accountDefaults[p].name,
          handle: handle.trim() || null,
          followersCount: accountDefaults[p].followers,
          accessToken: accessToken.trim() || undefined,
          scopes: perms[p],
        })
      }
      await loadLive()
      toast(`${platformMeta[p].label} connected successfully.`)
      setConnecting(null)
    } catch (err) {
      toast(
        getApiErrorMessage(err, `Failed to connect ${platformMeta[p].label}.`),
        'error',
      )
    } finally {
      setSaving(false)
    }
  }

  const handleSync = async (slot: (typeof slots)[number]) => {
    if (isMockMode || !slot.record) {
      toast(`${platformMeta[slot.platform].label} data refreshed.`, 'info')
      return
    }
    setSyncingId(slot.record.id)
    try {
      await socialAccountsService.update(slot.record.id, {
        status: 'CONNECTED',
      })
      await loadLive()
      toast(`${platformMeta[slot.platform].label} synced with server.`)
    } catch (err) {
      toast(getApiErrorMessage(err, 'Failed to sync account.'), 'error')
    } finally {
      setSyncingId(null)
    }
  }

  const handleDisconnect = async () => {
    if (!disc) return
    if (isMockMode || !disc.recordId) {
      setAccount(disc.platform, {
        status: 'disconnected',
        name: undefined,
        handle: undefined,
        followers: undefined,
      })
      toast(`${platformMeta[disc.platform].label} disconnected.`, 'info')
      return
    }
    try {
      await socialAccountsService.disconnect(disc.recordId)
      await loadLive()
      toast(`${platformMeta[disc.platform].label} disconnected.`, 'info')
    } catch (err) {
      toast(getApiErrorMessage(err, 'Failed to disconnect account.'), 'error')
    }
  }

  const connected = slots.filter((a) => a.status === 'connected').length

  if (loading) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Social Accounts"
          text="Loading connected publishing destinations…"
        />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-72 rounded-2xl" />
          ))}
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div>
        <PageHeader
          title="Social Accounts"
          text="Connect accounts to publish directly from ContentFlow."
        />
        <Card>
          <ErrorState
            title="Could not load social accounts"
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
        title="Social Accounts"
        text={`${connected} of ${slots.length} platforms connected. Connect accounts to publish directly from ContentFlow.`}
      />
      {slots.some((a) => a.status === 'expired') && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
          <p>
            <strong className="text-danger">Action needed.</strong> One of your
            accounts needs reconnection. Scheduled posts to this platform will
            fail until you reconnect.
          </p>
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {slots.map((a) => {
          const m = platformMeta[a.platform]
          const ok = a.status === 'connected'
          const exp = a.status === 'expired'
          return (
            <Card
              key={a.platform}
              className={cn(
                'flex flex-col overflow-hidden',
                exp && 'border-danger/40',
              )}
            >
              <div
                className="h-1.5"
                style={{
                  background: ok
                    ? m.color
                    : exp
                      ? 'rgb(var(--danger))'
                      : 'rgb(var(--line))',
                }}
              />
              <div className="flex flex-1 flex-col p-5">
                <div className="flex items-start justify-between">
                  <PlatformIcon platform={a.platform} size={44} />
                  {ok ? (
                    <Badge className="bg-success/10 text-success">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Connected
                    </Badge>
                  ) : exp ? (
                    <Badge className="bg-danger/10 text-danger">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Reconnect needed
                    </Badge>
                  ) : (
                    <Badge className="bg-subtle text-muted">Not connected</Badge>
                  )}
                </div>
                <h3 className="mt-4 font-display text-lg font-bold">
                  {m.label}
                </h3>
                {a.status === 'disconnected' ? (
                  <p className="mt-1 flex-1 text-sm text-muted">
                    {a.name
                      ? `Previously connected as ${a.name}. Reconnect to resume publishing.`
                      : `Connect your ${m.label} ${a.platform === 'linkedin' ? 'Company Page' : 'account'} to schedule and publish news posts.`}
                  </p>
                ) : (
                  <div className="mt-3 flex-1">
                    <div className="flex items-center gap-3 rounded-xl bg-subtle p-3">
                      <Avatar name={a.name ?? 'DH'} size={40} tone={m.color} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {a.name}
                        </p>
                        <p className="truncate text-xs text-muted">
                          {a.handle ?? a.record?.externalAccountId}
                        </p>
                      </div>
                    </div>
                    <dl className="mt-3 space-y-1.5 text-sm">
                      <div className="flex justify-between">
                        <dt className="flex items-center gap-1.5 text-muted">
                          <Users className="h-3.5 w-3.5" />
                          Followers
                        </dt>
                        <dd className="font-medium">
                          {compact(a.followers ?? 0)}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-muted">Connected since</dt>
                        <dd className="font-medium">
                          {a.connectedAt
                            ? fmtDate(a.connectedAt, {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })
                            : '—'}
                        </dd>
                      </div>
                    </dl>
                    {exp && (
                      <p className="mt-3 text-xs text-danger">
                        {a.lastError ||
                          'Your authorization expired. Reconnect to resume publishing.'}
                      </p>
                    )}
                  </div>
                )}
                <div className="mt-5 flex gap-2">
                  {a.status === 'disconnected' && (
                    <Button
                      variant="primary"
                      icon={Link2}
                      className="w-full"
                      onClick={() => openConnect(a.platform, a.record)}
                    >
                      {a.record ? `Reconnect ${m.label}` : `Connect ${m.label}`}
                    </Button>
                  )}
                  {exp && (
                    <>
                      <Button
                        variant="primary"
                        icon={RefreshCw}
                        className="flex-1"
                        onClick={() => openConnect(a.platform, a.record)}
                      >
                        Reconnect
                      </Button>
                      <Button
                        icon={Unlink}
                        onClick={() =>
                          setDisc({
                            platform: a.platform,
                            recordId: a.record?.id,
                          })
                        }
                        aria-label="Disconnect"
                      />
                    </>
                  )}
                  {ok && (
                    <>
                      <Button
                        icon={RefreshCw}
                        className="flex-1"
                        loading={!!a.record && syncingId === a.record.id}
                        onClick={() => void handleSync(a)}
                      >
                        Sync
                      </Button>
                      <Button
                        icon={Unlink}
                        onClick={() =>
                          setDisc({
                            platform: a.platform,
                            recordId: a.record?.id,
                          })
                        }
                      >
                        Disconnect
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          )
        })}
      </div>

      <Card className="mt-6 flex items-start gap-3 p-5">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" />
        <div className="text-sm">
          <p className="font-semibold">Your credentials stay safe</p>
          <p className="mt-0.5 text-muted">
            {isMockMode
              ? 'Demo Mode: connections here are simulated locally.'
              : 'Tokens provided here are sealed with AES-256-GCM encryption on the backend before storage and are never returned to the browser. Live Meta/LinkedIn OAuth redirects arrive in the external integrations phase.'}
          </p>
        </div>
      </Card>

      <Modal
        open={!!connecting}
        onClose={() => !saving && setConnecting(null)}
        title={connecting ? `Connect ${platformMeta[connecting].label}` : ''}
        description={
          isMockMode
            ? 'ContentFlow AI is requesting permission to:'
            : 'Save account metadata (and optional OAuth access token) to connect this publishing destination.'
        }
        footer={
          <>
            <Button onClick={() => setConnecting(null)} disabled={saving}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={saving}
              onClick={() => void authorize()}
            >
              {saving ? 'Connecting…' : 'Connect account'}
            </Button>
          </>
        }
      >
        {connecting && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl bg-subtle p-3">
              <PlatformIcon platform={connecting} size={36} />
              <p className="text-sm">
                Target platform:{' '}
                <strong>{platformMeta[connecting].label}</strong>
              </p>
            </div>
            {!isMockMode && (
              <div className="space-y-3">
                <Button
                  icon={ExternalLink}
                  className="w-full"
                  loading={oauthBusy}
                  onClick={() => void handleStartOAuth(connecting)}
                >
                  Continue with {connecting === 'linkedin' ? 'LinkedIn' : 'Meta'} OAuth
                </Button>
                <p className="text-center text-[11px] text-muted">
                  Or connect directly with your Page/Account ID and encrypted token below:
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Display Name *">
                  <Input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={accountDefaults[connecting].name}
                  />
                </Field>
                <Field label="Handle (optional)">
                  <Input
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    placeholder={accountDefaults[connecting].handle}
                  />
                </Field>
                <Field label="External Page / Account ID *">
                  <Input
                    value={externalAccountId}
                    disabled={liveAccounts.some(
                      (r) => r.platform === toApiPlatform(connecting),
                    )}
                    onChange={(e) => setExternalAccountId(e.target.value)}
                    placeholder={accountDefaults[connecting].externalId}
                  />
                </Field>
                <Field
                  label="Access Token (optional)"
                  hint="Encrypted server-side with AES-256-GCM"
                >
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={accessToken}
                    onChange={(e) => setAccessToken(e.target.value)}
                    placeholder="Paste token or leave blank"
                  />
                </Field>
                </div>
              </div>
            )}
            <ul className="space-y-2">
              {perms[connecting].map((p) => (
                <li key={p} className="flex items-center gap-2 text-sm">
                  <CheckCircle2 className="h-4 w-4 text-success" />
                  {p}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>
      <ConfirmDialog
        open={!!disc}
        onClose={() => setDisc(null)}
        danger
        title={disc ? `Disconnect ${platformMeta[disc.platform].label}?` : ''}
        confirmLabel="Disconnect"
        text="Scheduled posts to this platform will no longer publish until you reconnect."
        onConfirm={() => void handleDisconnect()}
      />
    </div>
  )
}
