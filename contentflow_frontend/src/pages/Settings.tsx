import { useCallback, useEffect, useState } from 'react'
import {
  Bell,
  BookOpen,
  Bot,
  Globe,
  KeyRound,
  Laptop,
  Loader2,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  Send,
  Shield,
  ShieldCheck,
  Smartphone,
  Sun,
  User,
} from 'lucide-react'
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  PageHeader,
  PlatformIcon,
  Select,
  Toggle,
} from '@/components/ui/primitives'
import { ConfirmDialog, Modal } from '@/components/ui/overlays'
import { useApp } from '@/store/AppContext'
import { useAuth } from '@/store/AuthContext'
import { isMockMode } from '@/services/api-client'
import {
  settingsService,
  type AiHandoverPolicy,
  type PublishBehavior,
  type SettingsResponseDto,
  type SocialAccountPlatform,
  type UpdateSettingsPayload,
} from '@/services/settings.service'
import { websiteIntegrationsService } from '@/services/website-integrations.service'
import type { WebsiteIntegrationRecord } from '@/features/publishing/types'
import type { AiReplyMode } from '@/features/automation/types'
import type { Platform, Settings } from '@/types'
import { cn, platformMeta } from '@/lib/utils'

type Section =
  | 'profile'
  | 'notifications'
  | 'publishing'
  | 'website'
  | 'ai'
  | 'kb'
  | 'appearance'
  | 'security'

const sections: { id: Section; label: string; icon: typeof User }[] = [
  { id: 'profile', label: 'Profile & account', icon: User },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'publishing', label: 'Content & publishing', icon: Send },
  { id: 'website', label: 'Website publishing', icon: Globe },
  { id: 'ai', label: 'AI automation', icon: Bot },
  { id: 'kb', label: 'Knowledge base', icon: BookOpen },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'security', label: 'Security', icon: Shield },
]

const Row = ({
  title,
  text,
  children,
}: {
  title: string
  text: string
  children: React.ReactNode
}) => (
  <div className="flex items-center justify-between gap-4 py-3.5">
    <div>
      <p className="text-sm font-semibold">{title}</p>
      <p className="text-xs text-muted">{text}</p>
    </div>
    {children}
  </div>
)

const IANA_TIMEZONES = [
  'Asia/Dhaka',
  'UTC',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Dubai',
  'Europe/London',
  'America/New_York',
]

export default function SettingsPage() {
  return isMockMode ? <MockSettingsPage /> : <LiveSettingsPage />
}

/* ========================================================================== */
/*                              LIVE API MODE                                 */
/* ========================================================================== */

function LiveSettingsPage() {
  const { settings: localSettings, setSettings: setLocalSettings, toast } =
    useApp()
  const { user, updateUser } = useAuth()
  const [section, setSection] = useState<Section>('profile')
  const [prefs, setPrefs] = useState<SettingsResponseDto | null>(null)
  const [websites, setWebsites] = useState<WebsiteIntegrationRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [savingProfile, setSavingProfile] = useState(false)
  const [thresholdPct, setThresholdPct] = useState(75)

  const [profileForm, setProfileForm] = useState({
    name: user?.name ?? '',
    email: user?.email ?? '',
    organizationName: '',
  })
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({})

  const load = useCallback(async () => {
    setError(null)
    try {
      const [prefRes, siteRows, me] = await Promise.all([
        settingsService.getSettings(),
        websiteIntegrationsService.list().catch(() => []),
        settingsService.getProfile().catch(() => user),
      ])
      setPrefs(prefRes)
      setWebsites(siteRows)
      setThresholdPct(Math.round(prefRes.aiConfidenceThreshold * 100))
      if (me) updateUser(me)
      setProfileForm({
        name: me?.name ?? user?.name ?? '',
        email: me?.email ?? user?.email ?? '',
        organizationName: prefRes.organizationName ?? '',
      })
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load settings.',
      )
    } finally {
      setLoading(false)
    }
  }, [updateUser]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void load()
  }, [load])

  const patchPrefs = async (
    payload: UpdateSettingsPayload,
    msg = 'Preference saved.',
  ) => {
    try {
      const updated = await settingsService.updateSettings(payload)
      setPrefs(updated)
      setThresholdPct(Math.round(updated.aiConfidenceThreshold * 100))
      toast(msg, 'info')
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to save preference.',
        'error',
      )
    }
  }

  const handleSaveProfile = async () => {
    const nextErr: Record<string, string> = {}
    if (!profileForm.name.trim()) nextErr.name = 'Name is required.'
    if (!/^\S+@\S+\.\S+$/.test(profileForm.email.trim())) {
      nextErr.email = 'Enter a valid email address.'
    }
    setProfileErrors(nextErr)
    if (Object.keys(nextErr).length > 0) return

    setSavingProfile(true)
    try {
      const [updatedUser, updatedPrefs] = await Promise.all([
        settingsService.updateProfile({
          name: profileForm.name.trim(),
          email: profileForm.email.trim(),
        }),
        settingsService.updateSettings({
          organizationName: profileForm.organizationName.trim() || null,
        }),
      ])
      updateUser(updatedUser)
      setPrefs(updatedPrefs)
      toast('Profile updated.')
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Failed to update profile.',
        'error',
      )
    } finally {
      setSavingProfile(false)
    }
  }

  const togglePlatform = (platform: SocialAccountPlatform) => {
    if (!prefs) return
    const has = prefs.defaultPlatforms.includes(platform)
    const next = has
      ? prefs.defaultPlatforms.filter((x) => x !== platform)
      : [...prefs.defaultPlatforms, platform]
    void patchPrefs({ defaultPlatforms: next })
  }

  const tzOptions =
    prefs && !IANA_TIMEZONES.includes(prefs.timezone)
      ? [prefs.timezone, ...IANA_TIMEZONES]
      : IANA_TIMEZONES

  if (loading && !prefs) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted">
        <Loader2 className="h-5 w-5 animate-spin text-brand" />
        Loading workspace settings…
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Settings"
        text="Manage your admin profile, workspace defaults, and notification preferences."
        actions={
          <Button icon={RefreshCw} loading={loading} onClick={() => void load()}>
            Refresh
          </Button>
        }
      />

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger"
        >
          <span>{error}</span>
          <Button size="sm" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[240px_1fr]">
        <nav
          aria-label="Settings sections"
          className="flex gap-1 overflow-x-auto lg:flex-col"
        >
          {sections.map((s) => (
            <button
              key={s.id}
              onClick={() => setSection(s.id)}
              aria-current={section === s.id}
              className={cn(
                'flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                section === s.id
                  ? 'bg-brand-soft text-brand-strong'
                  : 'text-muted hover:bg-subtle hover:text-ink',
              )}
            >
              <s.icon className="h-4 w-4" />
              {s.label}
            </button>
          ))}
        </nav>

        <div className="min-w-0 space-y-4">
          {section === 'profile' && (
            <Card>
              <CardHeader
                title="Profile & account"
                subtitle="Synced with your PostgreSQL admin account."
              />
              <div className="space-y-5 p-5">
                <div className="flex items-center gap-4">
                  <Avatar name={profileForm.name || 'A'} size={64} />
                  <div>
                    <p className="font-display text-base font-bold">
                      {user?.name ?? profileForm.name}
                    </p>
                    <p className="text-xs text-muted">
                      {user?.email ?? profileForm.email}
                    </p>
                    <Badge className="mt-1.5 bg-brand-soft text-brand-strong">
                      {user?.role ?? 'ADMIN'}
                    </Badge>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Full name">
                    <Input
                      value={profileForm.name}
                      onChange={(e) =>
                        setProfileForm({ ...profileForm, name: e.target.value })
                      }
                      aria-invalid={!!profileErrors.name}
                    />
                    {profileErrors.name && (
                      <span
                        role="alert"
                        className="mt-1 block text-xs text-danger"
                      >
                        {profileErrors.name}
                      </span>
                    )}
                  </Field>
                  <Field label="Email">
                    <Input
                      type="email"
                      value={profileForm.email}
                      onChange={(e) =>
                        setProfileForm({
                          ...profileForm,
                          email: e.target.value,
                        })
                      }
                      aria-invalid={!!profileErrors.email}
                    />
                    {profileErrors.email && (
                      <span
                        role="alert"
                        className="mt-1 block text-xs text-danger"
                      >
                        {profileErrors.email}
                      </span>
                    )}
                  </Field>
                  <Field label="Role">
                    <Input value={user?.role ?? 'ADMIN'} disabled />
                  </Field>
                  <Field label="Organization">
                    <Input
                      value={profileForm.organizationName}
                      onChange={(e) =>
                        setProfileForm({
                          ...profileForm,
                          organizationName: e.target.value,
                        })
                      }
                      placeholder="Your newsroom or team name"
                    />
                  </Field>
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    onClick={() =>
                      setProfileForm({
                        name: user?.name ?? '',
                        email: user?.email ?? '',
                        organizationName: prefs?.organizationName ?? '',
                      })
                    }
                  >
                    Reset
                  </Button>
                  <Button
                    variant="primary"
                    loading={savingProfile}
                    onClick={() => void handleSaveProfile()}
                  >
                    Save changes
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {section === 'notifications' && prefs && (
            <Card>
              <CardHeader
                title="Notification preferences"
                subtitle="Choose which alerts ContentFlow Automation generates for you."
              />
              <div className="divide-y divide-line px-5 pb-2">
                <Row
                  title="Post published"
                  text="Get notified when a scheduled post goes live."
                >
                  <Toggle
                    label="Post published"
                    checked={prefs.notifyPublishSuccess}
                    onChange={(v) => void patchPrefs({ notifyPublishSuccess: v })}
                  />
                </Row>
                <Row
                  title="Publishing failures"
                  text="Alert immediately when a social or website post fails."
                >
                  <Toggle
                    label="Publishing failures"
                    checked={prefs.notifyPublishFailures}
                    onChange={(v) =>
                      void patchPrefs({ notifyPublishFailures: v })
                    }
                  />
                </Row>
                <Row
                  title="Weekly digest"
                  text="Weekly summary of publishing and automation performance."
                >
                  <Toggle
                    label="Weekly digest"
                    checked={prefs.notifyWeeklyDigest}
                    onChange={(v) => void patchPrefs({ notifyWeeklyDigest: v })}
                  />
                </Row>
                <Row
                  title="New incoming messages"
                  text="Alert when customers message WhatsApp or Messenger."
                >
                  <Toggle
                    label="New incoming messages"
                    checked={prefs.notifyIncomingMessages}
                    onChange={(v) =>
                      void patchPrefs({ notifyIncomingMessages: v })
                    }
                  />
                </Row>
                <Row
                  title="Pending AI approvals"
                  text="Alert when an AI reply draft needs your approval."
                >
                  <Toggle
                    label="Pending AI approvals"
                    checked={prefs.notifyPendingApprovals}
                    onChange={(v) =>
                      void patchPrefs({ notifyPendingApprovals: v })
                    }
                  />
                </Row>
                <Row
                  title="Automation errors"
                  text="Connection problems, expired tokens and delivery errors."
                >
                  <Toggle
                    label="Automation errors"
                    checked={prefs.notifyAutomationErrors}
                    onChange={(v) =>
                      void patchPrefs({ notifyAutomationErrors: v })
                    }
                  />
                </Row>
              </div>
            </Card>
          )}

          {section === 'publishing' && prefs && (
            <Card>
              <CardHeader
                title="Content & publishing defaults"
                subtitle="Applied to new content you create."
              />
              <div className="space-y-5 p-5">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Default language">
                    <Select
                      value={prefs.defaultLanguage}
                      onChange={(e) =>
                        void patchPrefs({ defaultLanguage: e.target.value })
                      }
                    >
                      <option value="English">English</option>
                      <option value="Bangla">Bangla</option>
                    </Select>
                  </Field>
                  <Field label="Default tone">
                    <Select
                      value={prefs.defaultTone}
                      onChange={(e) =>
                        void patchPrefs({ defaultTone: e.target.value })
                      }
                    >
                      <option value="Professional">Professional</option>
                      <option value="Neutral">Neutral</option>
                      <option value="Urgent">Urgent</option>
                      <option value="Conversational">Conversational</option>
                    </Select>
                  </Field>
                  <Field label="Time zone (IANA)">
                    <Select
                      value={prefs.timezone}
                      onChange={(e) =>
                        void patchPrefs({ timezone: e.target.value })
                      }
                    >
                      {tzOptions.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <div>
                  <span className="mb-2 block text-xs font-semibold">
                    Default social platforms
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ['FACEBOOK', 'facebook', 'Facebook'],
                        ['INSTAGRAM', 'instagram', 'Instagram'],
                        ['LINKEDIN', 'linkedin', 'LinkedIn'],
                      ] as const
                    ).map(([enumVal, uiKey, label]) => {
                      const on = prefs.defaultPlatforms.includes(enumVal)
                      return (
                        <button
                          key={enumVal}
                          aria-pressed={on}
                          onClick={() => togglePlatform(enumVal)}
                          className={cn(
                            'flex items-center gap-2 rounded-lg border px-3 py-2 text-sm',
                            on
                              ? 'border-brand bg-brand-soft text-brand-strong'
                              : 'border-line hover:bg-subtle',
                          )}
                        >
                          <PlatformIcon platform={uiKey} size={22} />
                          {label}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <div className="divide-y divide-line">
                  <Row
                    title="Auto-publish approved posts"
                    text="Publish automatically at the scheduled time without a reminder."
                  >
                    <Toggle
                      label="Auto publish"
                      checked={prefs.autoPublish}
                      onChange={(v) => void patchPrefs({ autoPublish: v })}
                    />
                  </Row>
                  <Row
                    title="Best time optimization"
                    text="Use audience activity windows when suggesting schedule slots."
                  >
                    <Toggle
                      label="Best time optimization"
                      checked={prefs.bestTimeOptimization}
                      onChange={(v) =>
                        void patchPrefs({ bestTimeOptimization: v })
                      }
                    />
                  </Row>
                </div>
              </div>
            </Card>
          )}

          {section === 'website' && prefs && (
            <Card>
              <CardHeader
                title="Website publishing"
                subtitle="Defaults for publishing articles to your connected websites."
              />
              <div className="space-y-5 p-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Default website">
                    <Select
                      value={prefs.defaultWebsiteId ?? ''}
                      onChange={(e) =>
                        void patchPrefs({
                          defaultWebsiteId: e.target.value || null,
                        })
                      }
                    >
                      <option value="">None selected</option>
                      {websites.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.status})
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Default publishing behavior">
                    <Select
                      value={prefs.defaultPublishBehavior}
                      onChange={(e) =>
                        void patchPrefs({
                          defaultPublishBehavior: e.target
                            .value as PublishBehavior,
                        })
                      }
                    >
                      <option value="PUBLISH">Publish immediately</option>
                      <option value="SCHEDULE">Schedule for later</option>
                      <option value="DRAFT">Save as draft</option>
                    </Select>
                  </Field>
                </div>
                <div className="divide-y divide-line">
                  <Row
                    title="Auto-generate SEO fields"
                    text="Create SEO title, meta description and focus keyword for articles."
                  >
                    <Toggle
                      label="Auto SEO"
                      checked={prefs.seoAutoMeta}
                      onChange={(v) => void patchPrefs({ seoAutoMeta: v })}
                    />
                  </Row>
                  <Row
                    title="Auto-generate URL slug"
                    text="Build a clean, readable slug from the headline."
                  >
                    <Toggle
                      label="Auto slug"
                      checked={prefs.seoAutoSlug}
                      onChange={(v) => void patchPrefs({ seoAutoSlug: v })}
                    />
                  </Row>
                </div>
              </div>
            </Card>
          )}

          {section === 'ai' && prefs && (
            <Card>
              <CardHeader
                title="AI automation defaults"
                subtitle="Defaults applied across message automation and RAG evaluation."
              />
              <div className="space-y-5 p-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Default automation mode">
                    <Select
                      value={prefs.aiDefaultMode}
                      onChange={(e) =>
                        void patchPrefs({
                          aiDefaultMode: e.target.value as AiReplyMode,
                        })
                      }
                    >
                      <option value="MANUAL">Manual approval</option>
                      <option value="AUTOMATIC">Automatic reply</option>
                    </Select>
                  </Field>
                  <Field label="AI response tone">
                    <Select
                      value={prefs.aiDefaultTone}
                      onChange={(e) =>
                        void patchPrefs({ aiDefaultTone: e.target.value })
                      }
                    >
                      <option value="Friendly & professional">
                        Friendly & professional
                      </option>
                      <option value="Journalistic">Journalistic</option>
                      <option value="Formal">Formal</option>
                      <option value="Concise">Concise</option>
                    </Select>
                  </Field>
                  <Field label="Human handover behavior">
                    <Select
                      value={prefs.aiHandoverPolicy}
                      onChange={(e) =>
                        void patchPrefs({
                          aiHandoverPolicy: e.target.value as AiHandoverPolicy,
                        })
                      }
                    >
                      <option value="LOW_CONFIDENCE">
                        When confidence is low
                      </option>
                      <option value="KEYWORDS">
                        When customer asks for a person
                      </option>
                      <option value="ALWAYS">Always ask a human first</option>
                    </Select>
                  </Field>
                  <Field
                    label={`Confidence threshold · ${thresholdPct}%`}
                    hint="Release slider to save to database."
                  >
                    <input
                      aria-label="Confidence threshold"
                      type="range"
                      min={30}
                      max={95}
                      step={5}
                      value={thresholdPct}
                      onChange={(e) => setThresholdPct(+e.target.value)}
                      onMouseUp={() =>
                        void patchPrefs({
                          aiConfidenceThreshold: Number(
                            (thresholdPct / 100).toFixed(2),
                          ),
                        })
                      }
                      onTouchEnd={() =>
                        void patchPrefs({
                          aiConfidenceThreshold: Number(
                            (thresholdPct / 100).toFixed(2),
                          ),
                        })
                      }
                      className="mt-2 w-full accent-[rgb(var(--brand))]"
                    />
                  </Field>
                </div>
                <p className="rounded-lg bg-subtle p-3 text-xs text-muted">
                  Per-channel overrides live under AI Automation → WhatsApp
                  Automation and Facebook Messenger.
                </p>
              </div>
            </Card>
          )}

          {section === 'kb' && prefs && (
            <Card>
              <CardHeader
                title="Knowledge base"
                subtitle="Indexing and maintenance preferences."
              />
              <div className="divide-y divide-line px-5 pb-2">
                <Row
                  title="Re-index automatically after edits"
                  text="Rebuild searchable chunks immediately whenever a source is updated."
                >
                  <Toggle
                    label="Auto re-index"
                    checked={prefs.kbAutoReindex}
                    onChange={(v) => void patchPrefs({ kbAutoReindex: v })}
                  />
                </Row>
                <Row
                  title="Stale knowledge reminder"
                  text="Remind me to review prices, hours and policies periodically."
                >
                  <Toggle
                    label="Stale reminder"
                    checked={prefs.kbStaleReminder}
                    onChange={(v) => void patchPrefs({ kbStaleReminder: v })}
                  />
                </Row>
              </div>
            </Card>
          )}

          {section === 'appearance' && (
            <Card>
              <CardHeader
                title="Theme"
                subtitle="Stored locally in this browser."
              />
              <div className="grid gap-3 p-5 sm:grid-cols-3">
                {(
                  [
                    ['light', 'Light', Sun],
                    ['dark', 'Dark', Moon],
                    ['system', 'System', Monitor],
                  ] as const
                ).map(([id, label, I]) => (
                  <button
                    key={id}
                    aria-pressed={localSettings.theme === id}
                    onClick={() => setLocalSettings({ theme: id })}
                    className={cn(
                      'rounded-xl border p-4 text-left transition-all',
                      localSettings.theme === id
                        ? 'border-brand ring-2 ring-brand/30'
                        : 'border-line hover:bg-subtle',
                    )}
                  >
                    <div
                      className={cn(
                        'mb-3 flex h-16 items-end gap-1 rounded-lg p-2',
                        id === 'dark'
                          ? 'bg-slate-900'
                          : id === 'light'
                            ? 'bg-slate-100'
                            : 'bg-gradient-to-r from-slate-100 to-slate-900',
                      )}
                    >
                      <span className="h-8 w-3 rounded bg-indigo-500" />
                      <span className="h-5 w-3 rounded bg-indigo-300" />
                      <span className="h-10 w-3 rounded bg-indigo-400" />
                    </div>
                    <p className="flex items-center gap-2 text-sm font-semibold">
                      <I className="h-4 w-4" />
                      {label}
                    </p>
                  </button>
                ))}
              </div>
            </Card>
          )}

          {section === 'security' && (
            <Card>
              <CardHeader
                title="Security"
                subtitle="Single-admin authentication status."
              />
              <div className="space-y-4 p-5">
                <div className="flex items-start gap-3 rounded-xl border border-line bg-subtle/40 p-4">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" />
                  <div className="space-y-1 text-sm">
                    <p className="font-semibold">
                      Protected Admin Session Active
                    </p>
                    <p className="text-xs text-muted">
                      Signed in as <strong>{user?.email}</strong> ({user?.role}).
                      Access tokens stay in memory only, paired with rotating
                      HttpOnly refresh cookies hashed in PostgreSQL. Password
                      hashing uses Argon2id; third-party tokens are sealed with
                      AES-256-GCM.
                    </p>
                  </div>
                </div>
                <p className="text-xs text-muted">
                  Password rotation and active session revocation UI are planned
                  for a future security phase.
                </p>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}

/* ========================================================================== */
/*                              MOCK DEMO MODE                                */
/* ========================================================================== */

function MockSettingsPage() {
  const { settings, setSettings, toast, resetDemo, websites } = useApp()
  const [section, setSection] = useState<Section>('profile')
  const [form, setForm] = useState({ name: settings.name, email: settings.email, role: settings.role, organization: settings.organization })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pwOpen, setPwOpen] = useState(false)
  const [pw, setPw] = useState({ cur: '', next: '', conf: '' })
  const [pwErr, setPwErr] = useState('')
  const [reset, setReset] = useState(false)
  const [sessions, setSessions] = useState([{ id: 1, d: 'Chrome on Windows', loc: 'Dhaka, BD · Current session', icon: Laptop }, { id: 2, d: 'Safari on iPhone', loc: 'Dhaka, BD · 2 days ago', icon: Smartphone }])

  const saveProfile = () => {
    const e: Record<string, string> = {}
    if (!form.name.trim()) e.name = 'Name is required.'
    if (!/^\S+@\S+\.\S+$/.test(form.email)) e.email = 'Enter a valid email address.'
    setErrors(e); if (Object.keys(e).length) return
    setSettings(form); toast('Profile updated.')
  }
  const toggleP = (p: Platform) => { const has = settings.defaultPlatforms.includes(p); setSettings({ defaultPlatforms: has ? settings.defaultPlatforms.filter((x) => x !== p) : [...settings.defaultPlatforms, p] }) }
  const t = <K extends keyof Settings>(k: K) => (v: Settings[K]) => { setSettings({ [k]: v } as Partial<Settings>); toast('Preference saved.', 'info') }
  const changePw = () => {
    if (pw.cur.length < 1) return setPwErr('Enter your current password.')
    if (pw.next.length < 8) return setPwErr('New password must be at least 8 characters.')
    if (pw.next !== pw.conf) return setPwErr('Passwords do not match.')
    setPwOpen(false); setPw({ cur: '', next: '', conf: '' }); setPwErr(''); toast('Password updated (demo).')
  }

  return (
    <div>
      <PageHeader title="Settings" text="Manage your profile, preferences, and security." />
      <div className="grid items-start gap-6 lg:grid-cols-[240px_1fr]">
        <nav aria-label="Settings sections" className="flex gap-1 overflow-x-auto lg:flex-col">
          {sections.map((s) => (
            <button key={s.id} onClick={() => setSection(s.id)} aria-current={section === s.id}
              className={cn('flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors', section === s.id ? 'bg-brand-soft text-brand-strong' : 'text-muted hover:bg-subtle hover:text-ink')}>
              <s.icon className="h-4 w-4" />{s.label}
            </button>
          ))}
        </nav>

        <div className="min-w-0 space-y-4">
          {section === 'profile' && (
            <Card>
              <CardHeader title="Profile & account" subtitle="Your personal and organization information." />
              <div className="space-y-5 p-5">
                <div className="flex items-center gap-4"><Avatar name={form.name || 'U'} size={64} />
                  <div><Button size="sm" onClick={() => toast('Photo upload will be available with the backend.', 'info')}>Change photo</Button><p className="mt-1.5 text-xs text-muted">JPG or PNG, max 2 MB.</p></div></div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Full name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-invalid={!!errors.name} />{errors.name && <span role="alert" className="mt-1 block text-xs text-danger">{errors.name}</span>}</Field>
                  <Field label="Email"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} aria-invalid={!!errors.email} />{errors.email && <span role="alert" className="mt-1 block text-xs text-danger">{errors.email}</span>}</Field>
                  <Field label="Role"><Input value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} /></Field>
                  <Field label="Organization"><Input value={form.organization} onChange={(e) => setForm({ ...form, organization: e.target.value })} /></Field>
                </div>
                <div className="flex justify-end gap-2"><Button onClick={() => setForm({ name: settings.name, email: settings.email, role: settings.role, organization: settings.organization })}>Reset</Button><Button variant="primary" onClick={saveProfile}>Save changes</Button></div>
              </div>
            </Card>
          )}

          {section === 'notifications' && (
            <Card><CardHeader title="Notification preferences" subtitle="Choose what you’d like to hear about." />
              <div className="divide-y divide-line px-5 pb-2">
                <Row title="Post published" text="Get notified when a scheduled post goes live."><Toggle label="Post published" checked={settings.notifyPublished} onChange={t('notifyPublished')} /></Row>
                <Row title="Publishing failures" text="Alert me immediately if a post fails to publish."><Toggle label="Publishing failures" checked={settings.notifyFailed} onChange={t('notifyFailed')} /></Row>
                <Row title="Weekly performance report" text="A summary of reach and engagement every Monday."><Toggle label="Weekly report" checked={settings.notifyWeekly} onChange={t('notifyWeekly')} /></Row>
                <Row title="Product updates" text="New features and tips from ContentFlow Automation."><Toggle label="Product updates" checked={settings.notifyProduct} onChange={t('notifyProduct')} /></Row>
                <Row title="New incoming messages" text="Alert me when customers message WhatsApp or Messenger."><Toggle label="New incoming messages" checked={settings.notifyMessages} onChange={t('notifyMessages')} /></Row>
                <Row title="Pending AI approvals" text="Tell me when an AI reply is waiting for my approval."><Toggle label="Pending AI approvals" checked={settings.notifyApprovals} onChange={t('notifyApprovals')} /></Row>
                <Row title="Failed publishing tasks" text="Alert me when a social or website post fails to publish."><Toggle label="Failed publishing tasks" checked={settings.notifyPublishFail} onChange={t('notifyPublishFail')} /></Row>
                <Row title="Automation errors" text="Connection problems, expired tokens and delivery failures."><Toggle label="Automation errors" checked={settings.notifyAutomationErrors} onChange={t('notifyAutomationErrors')} /></Row>
              </div></Card>
          )}

          {section === 'publishing' && (
            <Card><CardHeader title="Content & publishing defaults" subtitle="Applied to new content you create." />
              <div className="space-y-5 p-5">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Default language"><Select value={settings.language} onChange={(e) => t('language')(e.target.value)}><option>English</option><option>Bangla</option></Select></Field>
                  <Field label="Default tone"><Select value={settings.defaultTone} onChange={(e) => t('defaultTone')(e.target.value)}><option>Professional</option><option>Neutral</option><option>Urgent</option><option>Conversational</option></Select></Field>
                  <Field label="Time zone"><Select value={settings.timezone} onChange={(e) => t('timezone')(e.target.value)}><option>Asia/Dhaka (GMT+6)</option><option>UTC</option><option>Asia/Kolkata (GMT+5:30)</option><option>Europe/London</option></Select></Field>
                </div>
                <div><span className="mb-2 block text-xs font-semibold">Default platforms</span>
                  <div className="flex flex-wrap gap-2">{(Object.keys(platformMeta) as Platform[]).map((p) => (
                    <button key={p} aria-pressed={settings.defaultPlatforms.includes(p)} onClick={() => toggleP(p)} className={cn('flex items-center gap-2 rounded-lg border px-3 py-2 text-sm', settings.defaultPlatforms.includes(p) ? 'border-brand bg-brand-soft text-brand-strong' : 'border-line hover:bg-subtle')}><PlatformIcon platform={p} size={22} />{platformMeta[p].label}</button>))}</div></div>
                <div className="divide-y divide-line">
                  <Row title="Auto-publish approved posts" text="Publish automatically at the scheduled time without a reminder."><Toggle label="Auto publish" checked={settings.autoPublish} onChange={t('autoPublish')} /></Row>
                  <Row title="Suggest best posting times" text="Use audience activity to recommend schedule slots."><Toggle label="Best time" checked={settings.bestTime} onChange={t('bestTime')} /></Row>
                </div>
              </div></Card>
          )}

          {section === 'website' && (
            <Card><CardHeader title="Website publishing" subtitle="Defaults for publishing articles to your websites." />
              <div className="space-y-5 p-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Default website"><Select value={settings.defaultWebsiteId} onChange={(e) => t('defaultWebsiteId')(e.target.value)}>{websites.filter((w) => w.status === 'connected').map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}{!websites.some((w) => w.status === 'connected') && <option value="">No connected website</option>}</Select></Field>
                  <Field label="Default publishing behavior"><Select value={settings.defaultPublishBehavior} onChange={(e) => t('defaultPublishBehavior')(e.target.value as Settings['defaultPublishBehavior'])}><option value="publish">Publish immediately</option><option value="schedule">Schedule for later</option><option value="draft">Save as draft on my site</option></Select></Field>
                </div>
                <div className="divide-y divide-line">
                  <Row title="Auto-generate SEO fields" text="Create SEO title, meta description and focus keyword for every article."><Toggle label="Auto SEO" checked={settings.seoAutoMeta} onChange={t('seoAutoMeta')} /></Row>
                  <Row title="Auto-generate URL slug" text="Build a clean, readable slug from the headline."><Toggle label="Auto slug" checked={settings.seoAutoSlug} onChange={t('seoAutoSlug')} /></Row>
                </div>
              </div></Card>
          )}

          {section === 'ai' && (
            <Card><CardHeader title="AI automation" subtitle="Defaults applied to newly connected messaging channels." />
              <div className="space-y-5 p-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Default automation mode"><Select value={settings.aiMode} onChange={(e) => t('aiMode')(e.target.value as Settings['aiMode'])}><option value="manual">Manual approval</option><option value="automatic">Automatic reply</option></Select></Field>
                  <Field label="AI response tone"><Select value={settings.aiTone} onChange={(e) => t('aiTone')(e.target.value)}><option>Friendly & professional</option><option>Formal</option><option>Casual</option><option>Concise</option></Select></Field>
                  <Field label="Human handover behavior"><Select value={settings.aiHandover} onChange={(e) => t('aiHandover')(e.target.value as Settings['aiHandover'])}><option value="low_confidence">When confidence is low</option><option value="keywords">When customer asks for a person</option><option value="always">Always ask a human first</option></Select></Field>
                  <Field label={`Confidence threshold · ${settings.aiThreshold}%`} hint="Replies below this level are handed to a human."><input aria-label="Confidence threshold" type="range" min={30} max={95} step={5} value={settings.aiThreshold} onChange={(e) => setSettings({ aiThreshold: +e.target.value })} onMouseUp={() => toast('Preference saved.', 'info')} className="mt-2 w-full accent-[rgb(var(--brand))]" /></Field>
                </div>
                <p className="rounded-lg bg-subtle p-3 text-xs text-muted">Per-channel overrides live under AI Automation → WhatsApp Automation and Facebook Messenger.</p>
              </div></Card>
          )}

          {section === 'kb' && (
            <Card><CardHeader title="Knowledge base" subtitle="Choose what the AI can draw on and how it stays current." />
              <div className="space-y-5 p-5">
                <div><span className="mb-2 block text-xs font-semibold">Default knowledge sources</span>
                  <div className="flex flex-wrap gap-2">{([['business', 'Business info'], ['product', 'Products & services'], ['faq', 'FAQs'], ['document', 'Documents'], ['text', 'Notes']] as const).map(([id, label]) => { const on = settings.kbSources.includes(id); return (
                    <button key={id} aria-pressed={on} onClick={() => { setSettings({ kbSources: on ? settings.kbSources.filter((x) => x !== id) : [...settings.kbSources, id] }); toast('Preference saved.', 'info') }} className={cn('rounded-lg border px-3 py-2 text-sm', on ? 'border-brand bg-brand-soft text-brand-strong' : 'border-line hover:bg-subtle')}>{label}</button>) })}</div></div>
                <div className="divide-y divide-line">
                  <Row title="Re-index automatically after edits" text="Updated knowledge is available to the AI within a minute."><Toggle label="Auto re-index" checked={settings.kbAutoReindex} onChange={t('kbAutoReindex')} /></Row>
                  <Row title="Monthly review reminder" text="Remind me to review prices, hours and policies."><Toggle label="Review reminder" checked={settings.kbReminder} onChange={t('kbReminder')} /></Row>
                </div>
              </div></Card>
          )}

          {section === 'appearance' && (
            <Card><CardHeader title="Theme" subtitle="Choose how ContentFlow Automation looks to you." />
              <div className="grid gap-3 p-5 sm:grid-cols-3">
                {([['light', 'Light', Sun], ['dark', 'Dark', Moon], ['system', 'System', Monitor]] as const).map(([id, label, I]) => (
                  <button key={id} aria-pressed={settings.theme === id} onClick={() => setSettings({ theme: id })} className={cn('rounded-xl border p-4 text-left transition-all', settings.theme === id ? 'border-brand ring-2 ring-brand/30' : 'border-line hover:bg-subtle')}>
                    <div className={cn('mb-3 flex h-16 items-end gap-1 rounded-lg p-2', id === 'dark' ? 'bg-slate-900' : id === 'light' ? 'bg-slate-100' : 'bg-gradient-to-r from-slate-100 to-slate-900')}>
                      <span className="h-8 w-3 rounded bg-indigo-500" /><span className="h-5 w-3 rounded bg-indigo-300" /><span className="h-10 w-3 rounded bg-indigo-400" /></div>
                    <p className="flex items-center gap-2 text-sm font-semibold"><I className="h-4 w-4" />{label}</p>
                  </button>))}
              </div></Card>
          )}

          {section === 'security' && (<>
            <Card><CardHeader title="Security" subtitle="Protect your account." />
              <div className="divide-y divide-line px-5 pb-2">
                <Row title="Password" text="Last changed 3 months ago."><Button icon={KeyRound} onClick={() => setPwOpen(true)}>Change password</Button></Row>
                <Row title="Two-factor authentication" text="Add an extra layer of security at sign in."><Toggle label="Two-factor authentication" checked={settings.twoFactor} onChange={(v) => { setSettings({ twoFactor: v }); toast(v ? 'Two-factor authentication enabled (demo).' : 'Two-factor authentication disabled.', 'info') }} /></Row>
              </div></Card>
            <Card><CardHeader title="Active sessions" />
              <ul className="divide-y divide-line px-5 pb-2 pt-2">{sessions.map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-3"><s.icon className="h-5 w-5 text-muted" /><div className="flex-1"><p className="text-sm font-semibold">{s.d}</p><p className="text-xs text-muted">{s.loc}</p></div>
                  {s.id !== 1 && <Button size="sm" onClick={() => { setSessions((x) => x.filter((y) => y.id !== s.id)); toast('Session signed out.', 'info') }}>Sign out</Button>}</li>))}</ul></Card>
            <Card className="border-danger/30"><CardHeader title="Demo data" subtitle="Reset all mock content, accounts and settings to their original state." />
              <div className="p-5"><Button variant="danger" onClick={() => setReset(true)}>Reset demo data</Button></div></Card>
          </>)}
        </div>
      </div>

      <Modal open={pwOpen} onClose={() => setPwOpen(false)} title="Change password" footer={<><Button onClick={() => setPwOpen(false)}>Cancel</Button><Button variant="primary" onClick={changePw}>Update password</Button></>}>
        <div className="space-y-4">
          <Field label="Current password"><Input type="password" value={pw.cur} onChange={(e) => setPw({ ...pw, cur: e.target.value })} autoComplete="current-password" /></Field>
          <Field label="New password" hint="At least 8 characters."><Input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" /></Field>
          <Field label="Confirm new password"><Input type="password" value={pw.conf} onChange={(e) => setPw({ ...pw, conf: e.target.value })} autoComplete="new-password" /></Field>
          {pwErr && <p role="alert" className="text-sm text-danger">{pwErr}</p>}
        </div>
      </Modal>
      <ConfirmDialog open={reset} onClose={() => setReset(false)} danger title="Reset demo data?" confirmLabel="Reset" text="All content, accounts, media and settings will return to the original sample data."
        onConfirm={() => { resetDemo(); setForm({ name: 'Zahidul Islam', email: 'zahidul@dailyhorizon.news', role: 'Editor-in-Chief', organization: 'Daily Horizon' }); toast('Demo data reset.', 'info') }} />
    </div>
  )
}
