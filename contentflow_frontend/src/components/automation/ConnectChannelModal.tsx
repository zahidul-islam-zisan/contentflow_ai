import { useEffect, useState } from 'react'
import { CheckCircle2, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react'
import { Modal } from '@/components/ui/overlays'
import { Button, Field, Input } from '@/components/ui/primitives'
import { ChannelIcon, channelMeta } from '@/components/shared/widgets'
import { isMockMode } from '@/services/api-client'
import { messagingService } from '@/services/messaging.service'
import type {
  MessagingChannelDto,
  MessagingPlatform,
} from '@/features/automation/types'
import type { Channel } from '@/types'
import { cn } from '@/lib/utils'

export interface ConnectResult {
  displayName: string
  phone?: string
  accountId: string
  accountRef: string
}

const options: Record<Channel, (ConnectResult & { label: string })[]> = {
  whatsapp: [
    { label: 'Daily Horizon Support', displayName: 'Daily Horizon Support', phone: '+880 1712 ••• 482', accountId: 'WABA ••••7731', accountRef: 'Meta Business · Daily Horizon Media Ltd.' },
    { label: 'Horizon Sales', displayName: 'Horizon Sales', phone: '+880 1819 ••• 205', accountId: 'WABA ••••4410', accountRef: 'Meta Business · Daily Horizon Media Ltd.' },
  ],
  messenger: [
    { label: 'Daily Horizon News', displayName: 'Daily Horizon News', accountId: 'Page ID 1048••••3921', accountRef: 'facebook.com/dailyhorizonnews' },
    { label: 'Horizon Tech', displayName: 'Horizon Tech', accountId: 'Page ID 2290••••1187', accountRef: 'facebook.com/horizontech' },
  ],
}
const perms: Record<Channel, string[]> = {
  whatsapp: ['Manage WhatsApp Business messaging', 'Read and send messages on your behalf', 'Manage message templates'],
  messenger: ['Manage and access Page conversations', 'Send messages as your Page', 'Read Page profile information'],
}

export interface ConnectChannelModalProps {
  channel: Channel
  open: boolean
  onClose: () => void
  onDone?: (r: ConnectResult) => void
  onConnected?: (channel: MessagingChannelDto) => void
  existingChannel?: MessagingChannelDto | null
  reconnect?: boolean
}

export function ConnectChannelModal(props: ConnectChannelModalProps) {
  if (isMockMode) {
    return (
      <MockConnectChannelModal
        channel={props.channel}
        open={props.open}
        onClose={props.onClose}
        onDone={props.onDone ?? (() => props.onClose())}
        reconnect={props.reconnect}
      />
    )
  }
  return <LiveConnectChannelModal {...props} />
}

/* ----------------------------- Live API Modal ---------------------------- */

function LiveConnectChannelModal({
  channel,
  open,
  onClose,
  onConnected,
  existingChannel,
  reconnect,
}: ConnectChannelModalProps) {
  const isWA = channel === 'whatsapp'
  const platformEnum: MessagingPlatform = isWA ? 'WHATSAPP' : 'MESSENGER'
  const [displayName, setDisplayName] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [externalAccountId, setExternalAccountId] = useState('')
  const [accessToken, setAccessToken] = useState('')
  const [verifyToken, setVerifyToken] = useState('')
  const [showToken, setShowToken] = useState(false)
  const [showVerify, setShowVerify] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setShowToken(false)
    setShowVerify(false)
    setAccessToken('')
    setVerifyToken('')
    setDisplayName(existingChannel?.displayName ?? '')
    setPhoneNumber(existingChannel?.phoneNumber ?? '')
    setExternalAccountId(existingChannel?.externalAccountId ?? '')
  }, [open, existingChannel, channel])

  const isReconnect = Boolean(reconnect && existingChannel)

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setError(null)

    if (!isReconnect) {
      if (!displayName.trim()) {
        setError(
          isWA
            ? 'Business display name is required.'
            : 'Facebook Page name is required.',
        )
        return
      }
      if (!externalAccountId.trim()) {
        setError(
          isWA
            ? 'WhatsApp Business Account / Phone ID is required.'
            : 'Facebook Page ID is required.',
        )
        return
      }
    }

    setSaving(true)
    try {
      let saved: MessagingChannelDto
      if (isReconnect && existingChannel) {
        saved = await messagingService.reconnectChannel(existingChannel.id, {
          ...(accessToken.trim() ? { accessToken: accessToken.trim() } : {}),
          ...(verifyToken.trim() ? { verifyToken: verifyToken.trim() } : {}),
        })
      } else {
        saved = await messagingService.connectChannel({
          channel: platformEnum,
          displayName: displayName.trim(),
          externalAccountId: externalAccountId.trim(),
          phoneNumber: isWA ? phoneNumber.trim() || null : null,
          accessToken: accessToken.trim() || null,
          verifyToken: verifyToken.trim() || null,
          isAutomationEnabled: false,
          replyMode: 'MANUAL',
          handoverEnabled: true,
          confidenceThreshold: 0.75,
          businessHoursEnabled: false,
          businessHoursTimezone: 'Asia/Dhaka',
          outOfScopePolicy: 'FALLBACK',
        })
      }
      onConnected?.(saved)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to save messaging channel.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) onClose()
      }}
      title={`${isReconnect ? 'Reconnect' : 'Connect'} ${isWA ? 'WhatsApp Business' : 'Facebook Messenger'}`}
      description={
        isReconnect
          ? 'Rotate optional tokens or re-activate this channel connection.'
          : 'Register your channel in ContentFlow Automation. Tokens are encrypted with AES-256-GCM on the server and are optional for local testing.'
      }
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={saving}
            onClick={() => void handleSubmit()}
          >
            {isReconnect ? 'Reconnect channel' : 'Connect channel'}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="flex items-center gap-3 rounded-xl bg-subtle/60 p-3">
          <ChannelIcon channel={channel} size={36} />
          <div className="min-w-0 text-xs">
            <p className="font-semibold text-ink">
              {isWA ? 'WhatsApp Business Cloud API' : 'Facebook Messenger Page'}
            </p>
            <p className="text-muted">
              {isReconnect
                ? `${existingChannel?.displayName} (${existingChannel?.externalAccountId})`
                : 'Starts in Manual Approval mode for safety until you switch to Automatic.'}
            </p>
          </div>
        </div>

        {!isReconnect && (
          <>
            <Field label={isWA ? 'Business display name' : 'Facebook Page name'}>
              <Input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={
                  isWA ? 'Newsroom Desk WhatsApp' : 'Daily Horizon News Page'
                }
                autoFocus
              />
            </Field>

            {isWA && (
              <Field
                label="Phone number"
                hint="Include country code (e.g. +8801711000000)."
              >
                <Input
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+8801711000000"
                />
              </Field>
            )}

            <Field
              label={
                isWA ? 'External Account / Phone Number ID' : 'Facebook Page ID'
              }
              hint={
                isWA
                  ? 'Unique WABA or Phone Number ID (used to match webhooks).'
                  : 'Unique Meta Page ID (used to match webhooks).'
              }
            >
              <Input
                value={externalAccountId}
                onChange={(e) => setExternalAccountId(e.target.value)}
                placeholder={isWA ? 'waba_phone_998877' : 'page_10483921'}
              />
            </Field>
          </>
        )}

        <Field
          label="Access token (optional)"
          hint="Encrypted at rest on the backend. Leave blank for local inbox simulation."
        >
          <div className="relative">
            <Input
              type={showToken ? 'text' : 'password'}
              value={accessToken}
              onChange={(e) => setAccessToken(e.target.value)}
              placeholder={
                isReconnect && existingChannel?.hasAccessToken
                  ? 'Stored securely — enter new token to rotate'
                  : 'EAAG…'
              }
              className="!pr-10"
              autoComplete="off"
            />
            <button
              type="button"
              onClick={() => setShowToken((v) => !v)}
              aria-label={showToken ? 'Hide access token' : 'Show access token'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
            >
              {showToken ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </Field>

        <Field
          label="Webhook verify token (optional)"
          hint="Used when Meta verifies your webhook endpoint in Step 3."
        >
          <div className="relative">
            <Input
              type={showVerify ? 'text' : 'password'}
              value={verifyToken}
              onChange={(e) => setVerifyToken(e.target.value)}
              placeholder={
                isReconnect && existingChannel?.hasVerifyToken
                  ? 'Stored securely — enter new token to rotate'
                  : 'verify_secret_token'
              }
              className="!pr-10"
              autoComplete="off"
            />
            <button
              type="button"
              onClick={() => setShowVerify((v) => !v)}
              aria-label={showVerify ? 'Hide verify token' : 'Show verify token'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
            >
              {showVerify ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </Field>

        <p className="flex items-start gap-2 rounded-lg bg-subtle p-3 text-xs text-muted">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
          Credentials are never returned in plain text after saving. You can
          disconnect or rotate tokens at any time.
        </p>

        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}

/* ----------------------------- Mock Demo Modal --------------------------- */

function MockConnectChannelModal({
  channel,
  open,
  onClose,
  onDone,
  reconnect,
}: {
  channel: Channel
  open: boolean
  onClose: () => void
  onDone: (r: ConnectResult) => void
  reconnect?: boolean
}) {
  const [step, setStep] = useState(0)
  const [pick, setPick] = useState(0)
  const [busy, setBusy] = useState(false)
  const m = channelMeta[channel]
  useEffect(() => {
    if (open) {
      setStep(0)
      setPick(0)
      setBusy(false)
    }
  }, [open])

  const next = (to: number) => {
    setBusy(true)
    setTimeout(() => {
      setBusy(false)
      setStep(to)
    }, 900)
  }
  const steps = [
    'Sign in',
    channel === 'whatsapp' ? 'Choose number' : 'Choose Page',
    'Permissions',
  ]

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${reconnect ? 'Reconnect' : 'Connect'} ${channel === 'whatsapp' ? 'WhatsApp Business' : 'Facebook Messenger'}`}
      description={
        channel === 'whatsapp'
          ? 'Demo of the Meta Embedded Signup flow.'
          : 'Demo of the Facebook Page connection flow.'
      }
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {step === 0 && (
            <Button variant="primary" loading={busy} onClick={() => next(1)}>
              Continue with Facebook
            </Button>
          )}
          {step === 1 && (
            <Button variant="primary" loading={busy} onClick={() => next(2)}>
              Continue
            </Button>
          )}
          {step === 2 && (
            <Button
              variant="primary"
              loading={busy}
              onClick={() => {
                setBusy(true)
                setTimeout(() => {
                  setBusy(false)
                  onDone(options[channel][pick])
                }, 1000)
              }}
            >
              Authorize & connect
            </Button>
          )}
        </>
      }
    >
      <ol className="mb-5 flex items-center gap-2" aria-label="Progress">
        {steps.map((s, i) => (
          <li key={s} className="flex flex-1 items-center gap-2">
            <span
              className={cn(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                i < step
                  ? 'bg-success text-white'
                  : i === step
                    ? 'bg-brand text-[rgb(var(--on-brand))]'
                    : 'bg-subtle text-muted',
              )}
            >
              {i < step ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
            </span>
            <span
              className={cn(
                'hidden text-xs font-medium sm:block',
                i === step ? 'text-ink' : 'text-muted',
              )}
            >
              {s}
            </span>
            {i < 2 && <span className="h-px flex-1 bg-line" />}
          </li>
        ))}
      </ol>
      {busy && step < 2 ? (
        <div className="flex flex-col items-center gap-3 py-10 text-sm text-muted">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
          Contacting Meta…
        </div>
      ) : step === 0 ? (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <ChannelIcon channel={channel} size={56} />
          <p className="text-sm">
            Sign in with Facebook to link your{' '}
            {channel === 'whatsapp'
              ? 'WhatsApp Business Account'
              : 'Facebook Page'}{' '}
            to ContentFlow Automation.
          </p>
          <p className="max-w-sm text-xs text-muted">
            In production this opens Meta’s secure popup. ContentFlow never sees
            your password.
          </p>
        </div>
      ) : step === 1 ? (
        <div role="radiogroup" className="space-y-2">
          {options[channel].map((o, i) => (
            <button
              key={o.label}
              role="radio"
              aria-checked={pick === i}
              onClick={() => setPick(i)}
              className={cn(
                'flex w-full items-center gap-3 rounded-xl border p-3 text-left',
                pick === i
                  ? 'border-brand bg-brand-soft ring-1 ring-brand'
                  : 'border-line hover:bg-subtle',
              )}
            >
              <ChannelIcon channel={channel} size={36} />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{o.label}</span>
                <span className="block truncate text-xs text-muted">
                  {o.phone ?? o.accountRef} · {o.accountId}
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm">ContentFlow Automation is requesting permission to:</p>
          <ul className="space-y-2">
            {perms[channel].map((p) => (
              <li key={p} className="flex items-center gap-2 text-sm">
                <CheckCircle2 className="h-4 w-4 text-success" />
                {p}
              </li>
            ))}
          </ul>
          <p className="flex items-start gap-2 rounded-lg bg-subtle p-3 text-xs text-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
            You can revoke access any time. Tokens will be stored encrypted in
            the backend phase. Connecting{' '}
            <strong className="text-ink">{options[channel][pick].label}</strong>{' '}
            as {m.label}.
          </p>
        </div>
      )}
    </Modal>
  )
}
