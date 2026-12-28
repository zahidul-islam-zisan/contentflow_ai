import { useEffect, useState } from 'react'
import { KeyRound } from 'lucide-react'
import { Modal } from '@/components/ui/overlays'
import { Button, Field, Input, Select } from '@/components/ui/primitives'
import { InfoTip } from '@/components/shared/widgets'
import type {
  CreateWebsiteIntegrationInput,
  WebsiteAuthTypeApi,
  WebsiteIntegrationRecord,
  WebsiteTypeApi,
} from '@/features/publishing/types'
import { isMockMode } from '@/services/api-client'
import { cn } from '@/lib/utils'

export interface WebsiteFormPayload {
  existingId?: string
  type: WebsiteTypeApi
  name: string
  siteUrl: string
  defaultCategory: string
  wpUsername?: string
  applicationPassword?: string
  authType?: WebsiteAuthTypeApi
  apiBaseUrl?: string
  publishEndpoint?: string
  apiToken?: string
}

const empty = {
  type: 'WORDPRESS' as WebsiteTypeApi,
  name: '',
  url: '',
  username: '',
  secret: '',
  apiBase: '',
  authType: 'BEARER_TOKEN' as WebsiteAuthTypeApi,
  endpoint: '/v1/articles',
  defaultCategory: 'News',
}

const validUrl = (u: string) => {
  try {
    const x = new URL(u)
    return x.protocol === 'https:' || x.protocol === 'http:'
  } catch {
    return false
  }
}

export function WebsiteModal({
  open,
  onClose,
  editing,
  submitting = false,
  onSave,
}: {
  open: boolean
  onClose: () => void
  editing: WebsiteIntegrationRecord | null
  submitting?: boolean
  onSave: (payload: WebsiteFormPayload) => Promise<void> | void
}) {
  const [f, setF] = useState(empty)
  const [err, setErr] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) return
    setErr({})
    setF(
      editing
        ? {
            type: editing.type,
            name: editing.name,
            url: editing.siteUrl,
            username: editing.wpUsername ?? '',
            secret: '',
            apiBase: editing.apiBaseUrl ?? editing.siteUrl,
            authType: editing.authType ?? 'BEARER_TOKEN',
            endpoint: editing.publishEndpoint ?? '/v1/articles',
            defaultCategory: editing.defaultCategory,
          }
        : empty,
    )
  }, [open, editing])

  const set = <K extends keyof typeof empty>(k: K, v: (typeof empty)[K]) => {
    setF((s) => ({ ...s, [k]: v }))
    setErr((e) => ({ ...e, [k]: '' }))
  }
  const wp = f.type === 'WORDPRESS'

  const validate = () => {
    const e: Record<string, string> = {}
    if (!f.name.trim()) e.name = 'Give this website a name.'
    if (wp) {
      if (!validUrl(f.url)) {
        e.url = 'Enter a valid URL, e.g. https://yoursite.com'
      }
      if (!f.username.trim()) e.username = 'Username is required.'
      if (!editing && !f.secret.trim()) {
        e.secret = 'Application password is required.'
      }
    } else {
      if (!validUrl(f.apiBase)) e.apiBase = 'Enter a valid API base URL.'
      if (!f.endpoint.startsWith('/')) {
        e.endpoint = 'Endpoint must start with “/”.'
      }
      if (!editing && f.authType !== 'NONE' && !f.secret.trim()) {
        e.secret = 'A key or token is required for this auth method.'
      }
    }
    setErr(e)
    return !Object.keys(e).length
  }

  const submit = async () => {
    if (!validate()) return
    const payload: WebsiteFormPayload = {
      existingId: editing?.id,
      type: f.type,
      name: f.name.trim(),
      siteUrl: (wp ? f.url : f.apiBase).trim().replace(/\/+$/, ''),
      defaultCategory: f.defaultCategory.trim() || 'News',
      ...(wp
        ? {
            wpUsername: f.username.trim(),
            applicationPassword: f.secret.trim() || undefined,
          }
        : {
            authType: f.authType,
            apiBaseUrl: f.apiBase.trim().replace(/\/+$/, ''),
            publishEndpoint: f.endpoint.trim(),
            apiToken: f.secret.trim() || undefined,
          }),
    }
    await onSave(payload)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={editing ? `Edit ${editing.name}` : 'Connect a website'}
      description="Publish articles straight to your own WordPress site or custom REST API."
      footer={
        <>
          <Button onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={submitting}
            onClick={() => void submit()}
          >
            {editing ? 'Save changes' : 'Connect website'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {!editing && (
          <div
            role="radiogroup"
            aria-label="Connection method"
            className="grid gap-3 sm:grid-cols-2"
          >
            {(
              [
                [
                  'WORDPRESS',
                  'WordPress REST API',
                  'Connect with a username and Application Password.',
                ],
                [
                  'CUSTOM_API',
                  'Custom Website REST API',
                  'Use your own endpoint with an API key or token.',
                ],
              ] as const
            ).map(([id, t, d]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={f.type === id}
                onClick={() => set('type', id)}
                className={cn(
                  'rounded-xl border p-4 text-left transition-all',
                  f.type === id
                    ? 'border-brand bg-brand-soft ring-1 ring-brand'
                    : 'border-line hover:bg-subtle',
                )}
              >
                <p className="text-sm font-semibold">{t}</p>
                <p className="mt-0.5 text-xs text-muted">{d}</p>
              </button>
            ))}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Website name">
            <Input
              value={f.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="Daily Horizon"
              aria-invalid={!!err.name}
            />
            {err.name && (
              <span role="alert" className="mt-1 block text-xs text-danger">
                {err.name}
              </span>
            )}
          </Field>
          <Field label="Default category">
            <Input
              value={f.defaultCategory}
              onChange={(e) => set('defaultCategory', e.target.value)}
              placeholder="News"
            />
          </Field>
          {wp ? (
            <>
              <Field label="Website URL" className="sm:col-span-2">
                <Input
                  value={f.url}
                  onChange={(e) => set('url', e.target.value)}
                  placeholder="https://yourwebsite.com"
                  aria-invalid={!!err.url}
                />
                {err.url && (
                  <span role="alert" className="mt-1 block text-xs text-danger">
                    {err.url}
                  </span>
                )}
              </Field>
              <Field label="Username">
                <Input
                  value={f.username}
                  onChange={(e) => set('username', e.target.value)}
                  autoComplete="off"
                  aria-invalid={!!err.username}
                />
                {err.username && (
                  <span role="alert" className="mt-1 block text-xs text-danger">
                    {err.username}
                  </span>
                )}
              </Field>
              <label className="block">
                <span className="mb-1.5 flex items-center text-xs font-semibold">
                  Application Password
                  <InfoTip text="Create one in WordPress → Users → Profile → Application Passwords. Never use your login password." />
                </span>
                <Input
                  type="password"
                  value={f.secret}
                  onChange={(e) => set('secret', e.target.value)}
                  autoComplete="new-password"
                  placeholder={
                    editing
                      ? '•••• •••• •••• stored securely'
                      : 'xxxx xxxx xxxx xxxx'
                  }
                  aria-invalid={!!err.secret}
                />
                {err.secret ? (
                  <span role="alert" className="mt-1 block text-xs text-danger">
                    {err.secret}
                  </span>
                ) : (
                  editing && (
                    <span className="mt-1 block text-xs text-muted">
                      Leave blank to keep the current password.
                    </span>
                  )
                )}
              </label>
            </>
          ) : (
            <>
              <Field label="API base URL" className="sm:col-span-2">
                <Input
                  value={f.apiBase}
                  onChange={(e) => set('apiBase', e.target.value)}
                  placeholder="https://api.yoursite.com"
                  aria-invalid={!!err.apiBase}
                />
                {err.apiBase && (
                  <span role="alert" className="mt-1 block text-xs text-danger">
                    {err.apiBase}
                  </span>
                )}
              </Field>
              <Field label="Authentication type">
                <Select
                  value={f.authType}
                  onChange={(e) =>
                    set('authType', e.target.value as WebsiteAuthTypeApi)
                  }
                >
                  <option value="BEARER_TOKEN">Bearer token</option>
                  <option value="API_KEY_HEADER">API key header</option>
                  <option value="BASIC_AUTH">Basic auth</option>
                  <option value="NONE">None</option>
                </Select>
              </Field>
              {f.authType !== 'NONE' && (
                <label className="block">
                  <span className="mb-1.5 flex items-center text-xs font-semibold">
                    API key / Bearer token
                    <InfoTip text="Encrypted with AES-256-GCM on the server and never returned again after saving." />
                  </span>
                  <Input
                    type="password"
                    value={f.secret}
                    onChange={(e) => set('secret', e.target.value)}
                    autoComplete="new-password"
                    placeholder={
                      editing ? '•••••••• stored securely' : 'Paste your key'
                    }
                    aria-invalid={!!err.secret}
                  />
                  {err.secret ? (
                    <span
                      role="alert"
                      className="mt-1 block text-xs text-danger"
                    >
                      {err.secret}
                    </span>
                  ) : (
                    editing && (
                      <span className="mt-1 block text-xs text-muted">
                        Leave blank to keep the current key.
                      </span>
                    )
                  )}
                </label>
              )}
              <Field
                label="Publishing endpoint"
                className="sm:col-span-2"
                hint="Articles are sent as JSON with POST to this path."
              >
                <Input
                  value={f.endpoint}
                  onChange={(e) => set('endpoint', e.target.value)}
                  placeholder="/v1/articles"
                  aria-invalid={!!err.endpoint}
                />
                {err.endpoint && (
                  <span role="alert" className="mt-1 block text-xs text-danger">
                    {err.endpoint}
                  </span>
                )}
              </Field>
            </>
          )}
        </div>
        <p className="flex items-start gap-2 text-xs text-muted">
          <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {isMockMode
            ? 'Credentials are masked and never saved in browser storage.'
            : 'Credentials are sealed using AES-256-GCM encryption on the backend and are never exposed again in API responses.'}
        </p>
      </div>
    </Modal>
  )
}

export function toCreateWebsiteInput(
  payload: WebsiteFormPayload,
): CreateWebsiteIntegrationInput {
  return {
    name: payload.name,
    siteUrl: payload.siteUrl,
    type: payload.type,
    isPublishingActive: true,
    defaultCategory: payload.defaultCategory,
    ...(payload.type === 'WORDPRESS'
      ? {
          wpUsername: payload.wpUsername,
          applicationPassword: payload.applicationPassword,
        }
      : {
          authType: payload.authType,
          apiBaseUrl: payload.apiBaseUrl,
          publishEndpoint: payload.publishEndpoint,
          apiToken: payload.apiToken,
        }),
  }
}
