import {
  ApiError,
  getAccessToken,
} from './api-client'
import {
  cloneRichTextDocument,
  normalizeHashtagsInput,
  plainTextToRichText,
  SLUG_REGEX,
  validateRichTextDocument,
} from '@/features/content/lib/rich-text'
import type {
  AttachMediaInput,
  Content,
  ContentDetail,
  ContentMedia,
  ContentPlatform,
  ContentVariant,
  ContentVersion,
  CreateContentInput,
  CreateContentVariantsInput,
  CreateContentVersionInput,
  CreateMediaAssetInput,
  ListContentParams,
  ListMediaAssetsParams,
  ListVariantsParams,
  MediaAsset,
  PaginatedResponse,
  RegenerateVariantInput,
  RichTextDocument,
  UpdateContentInput,
  UpdateVariantInput,
} from '@/features/content/types'

const STORAGE_KEY = 'cf:core_content_v1'
const MOCK_USER_ID = 'admin-1'

interface MockStore {
  contents: Content[]
  versions: ContentVersion[]
  variants: ContentVariant[]
  mediaAssets: MediaAsset[]
  contentMedia: Array<{
    id: string
    mediaAssetId: string
    contentId: string | null
    variantId: string | null
    position: number
    createdAt: string
  }>
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const hex = () =>
    Math.floor(Math.random() * 0x10000)
      .toString(16)
      .padStart(4, '0')
  return `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-a${hex().slice(1)}-${hex()}${hex()}${hex()}`
}

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(',')}]`
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(
    ([a], [b]) => a.localeCompare(b),
  )
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`).join(',')}}`
}

function makeEditorialSvgDataUrl(
  title: string,
  subtitle: string,
  fromColor: string,
  toColor: string,
): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${fromColor}"/><stop offset="100%" stop-color="${toColor}"/></linearGradient></defs><rect width="1200" height="630" fill="url(#g)"/><circle cx="1040" cy="120" r="180" fill="rgba(255,255,255,0.08)"/><rect x="72" y="72" width="176" height="36" rx="18" fill="rgba(255,255,255,0.18)"/><text x="160" y="96" font-family="system-ui,sans-serif" font-size="14" font-weight="700" fill="#ffffff" text-anchor="middle">${esc(subtitle)}</text><text x="72" y="340" font-family="system-ui,sans-serif" font-size="44" font-weight="800" fill="#ffffff">${esc(title)}</text><text x="72" y="545" font-family="system-ui,sans-serif" font-size="18" fill="rgba(255,255,255,0.8)">ContentFlow Automation News Desk</text></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function createInitialStore(): MockStore {
  const now = Date.now()
  const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString()
  const H = 3_600_000
  const D = 24 * H

  const c1 = '11111111-1111-4111-8111-111111111101'
  const c1v1 = '22222222-2222-4222-8222-222222222101'
  const c1v2 = '22222222-2222-4222-8222-222222222102'

  const c2 = '11111111-1111-4111-8111-111111111102'
  const c2v1 = '22222222-2222-4222-8222-222222222201'

  const c3 = '11111111-1111-4111-8111-111111111103'
  const c3v1 = '22222222-2222-4222-8222-222222222301'

  const c4 = '11111111-1111-4111-8111-111111111104'
  const c4v1 = '22222222-2222-4222-8222-222222222401'

  const m1 = '44444444-4444-4444-8444-444444444401'
  const m2 = '44444444-4444-4444-8444-444444444402'
  const m3 = '44444444-4444-4444-8444-444444444403'

  const c1BodyV1: RichTextDocument = {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Evening Train Operations Expanded' }],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Dhaka Metro Rail will extend evening operations until 10:30 PM on weekdays following passenger demand studies.',
          },
        ],
      },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Trains operate every 10 minutes during peak hours.' }],
              },
            ],
          },
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Rapid Pass commuters receive priority gate access.' }],
              },
            ],
          },
        ],
      },
    ],
  }

  const c1BodyV2: RichTextDocument = {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Weekday Service Extended to 11 PM' }],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Dhaka Mass Transit Company confirmed that weekday evening metro rail trains will operate until ',
          },
          {
            type: 'text',
            marks: [{ type: 'bold' }],
            text: '11:00 PM starting next month',
          },
          {
            type: 'text',
            text: ' to support late-evening office commuters and university students.',
          },
        ],
      },
      {
        type: 'blockquote',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Station security and feeder bus coordination have been finalized ahead of the schedule expansion.',
              },
            ],
          },
        ],
      },
    ],
  }

  const c2Body: RichTextDocument = plainTextToRichText(
    'Parliament opened budget deliberations today with major proposed increases for public school digital labs, district hospital diagnostics, and teacher training fellowships.\n\nFinance committee analysts expect detailed ministry breakdowns later this week.',
  )

  const c3Body: RichTextDocument = plainTextToRichText(
    'Weather officials raised maritime cautionary signals as a seasonal low-pressure system deepens over the Bay of Bengal.\n\nCoastal disaster preparedness teams advised fishing trawlers to shelter until updated advisories are issued.',
  )

  const c4Body: RichTextDocument = plainTextToRichText(
    'Internal editorial checklist covering fact verification, attribution formatting, and source archiving for Q4 newsroom coverage.',
  )

  const contents: Content[] = [
    {
      id: c1,
      userId: MOCK_USER_ID,
      currentVersionId: c1v2,
      title: 'Dhaka Metro Rail Extends Evening Service Hours Until 11 PM',
      slug: 'dhaka-metro-rail-evening-service-hours',
      category: 'Transport',
      description: 'Updated commuter timetable extends weekday service until 11 PM with added feeder bus support.',
      contentType: 'ARTICLE',
      status: 'READY',
      createdAt: iso(-5 * D),
      updatedAt: iso(-2 * H),
    },
    {
      id: c2,
      userId: MOCK_USER_ID,
      currentVersionId: c2v1,
      title: 'National Budget Session: Key Allocations for Education and Health',
      slug: 'national-budget-education-health-allocations',
      category: 'Economy',
      description: 'Plain-language breakdown of headline budget allocations for schools and district hospitals.',
      contentType: 'ARTICLE',
      status: 'DRAFT',
      createdAt: iso(-3 * D),
      updatedAt: iso(-6 * H),
    },
    {
      id: c3,
      userId: MOCK_USER_ID,
      currentVersionId: c3v1,
      title: 'Coastal Weather Advisory Issued for Bay of Bengal',
      slug: 'coastal-weather-advisory-bay-of-bengal',
      category: 'Weather',
      description: 'Short urgent update for coastal readers and fishing communities.',
      contentType: 'SOCIAL_POST',
      status: 'READY',
      createdAt: iso(-1 * D),
      updatedAt: iso(-4 * H),
    },
    {
      id: c4,
      userId: MOCK_USER_ID,
      currentVersionId: c4v1,
      title: 'Q4 Newsroom Editorial Verification Standards',
      slug: 'q4-newsroom-editorial-verification-standards',
      category: 'News',
      description: 'Archived seasonal style guide preserved for reference.',
      contentType: 'ARTICLE',
      status: 'ARCHIVED',
      createdAt: iso(-20 * D),
      updatedAt: iso(-12 * D),
    },
  ]

  const versions: ContentVersion[] = [
    {
      id: c1v1,
      contentId: c1,
      versionNumber: 1,
      title: 'Dhaka Metro Rail Plans Extended Evening Service Hours',
      slug: 'dhaka-metro-rail-evening-service-hours',
      category: 'Transport',
      description: 'Initial report on proposed 10:30 PM weekday train extension.',
      contentType: 'ARTICLE',
      body: c1BodyV1,
      createdAt: iso(-5 * D),
    },
    {
      id: c1v2,
      contentId: c1,
      versionNumber: 2,
      title: 'Dhaka Metro Rail Extends Evening Service Hours Until 11 PM',
      slug: 'dhaka-metro-rail-evening-service-hours',
      category: 'Transport',
      description: 'Updated commuter timetable extends weekday service until 11 PM with added feeder bus support.',
      contentType: 'ARTICLE',
      body: c1BodyV2,
      createdAt: iso(-2 * H),
    },
    {
      id: c2v1,
      contentId: c2,
      versionNumber: 1,
      title: 'National Budget Session: Key Allocations for Education and Health',
      slug: 'national-budget-education-health-allocations',
      category: 'Economy',
      description: 'Plain-language breakdown of headline budget allocations for schools and district hospitals.',
      contentType: 'ARTICLE',
      body: c2Body,
      createdAt: iso(-3 * D),
    },
    {
      id: c3v1,
      contentId: c3,
      versionNumber: 1,
      title: 'Coastal Weather Advisory Issued for Bay of Bengal',
      slug: 'coastal-weather-advisory-bay-of-bengal',
      category: 'Weather',
      description: 'Short urgent update for coastal readers and fishing communities.',
      contentType: 'SOCIAL_POST',
      body: c3Body,
      createdAt: iso(-1 * D),
    },
    {
      id: c4v1,
      contentId: c4,
      versionNumber: 1,
      title: 'Q4 Newsroom Editorial Verification Standards',
      slug: 'q4-newsroom-editorial-verification-standards',
      category: 'News',
      description: 'Archived seasonal style guide preserved for reference.',
      contentType: 'ARTICLE',
      body: c4Body,
      createdAt: iso(-20 * D),
    },
  ]

  const variants: ContentVariant[] = [
    {
      id: '33333333-3333-4333-8333-333333333101',
      contentId: c1,
      sourceVersionId: c1v2,
      platform: 'FACEBOOK',
      status: 'READY',
      title: 'Metro Rail Extended Until 11 PM',
      caption: 'Commuters can now ride weekday evening Metro Rail trains until 11:00 PM starting next month.',
      hashtags: ['#DhakaMetro', '#TransportNews', '#DailyHorizon'],
      body: plainTextToRichText(
        'Commuters in Dhaka will soon benefit from later evening Metro Rail departures on weekdays.\n\nWill the 11:00 PM extension improve your daily travel? Tell us in the comments.',
      ),
      createdAt: iso(-90 * 60_000),
      updatedAt: iso(-60 * 60_000),
    },
    {
      id: '33333333-3333-4333-8333-333333333102',
      contentId: c1,
      sourceVersionId: c1v1,
      platform: 'WEBSITE',
      status: 'OUTDATED',
      title: 'Dhaka Metro Rail Plans Extended Evening Service Hours',
      caption: 'Initial 10:30 PM timetable draft prepared prior to the v2 confirmation update.',
      hashtags: ['#Transport', '#Dhaka'],
      body: cloneRichTextDocument(c1BodyV1),
      createdAt: iso(-4 * D),
      updatedAt: iso(-2 * H),
    },
    {
      id: '33333333-3333-4333-8333-333333333201',
      contentId: c2,
      sourceVersionId: c2v1,
      platform: 'LINKEDIN',
      status: 'DRAFT',
      title: 'Budget Watch: Education & Public Healthcare Priorities',
      caption: 'Key institutional takeaways from the opening national budget session.',
      hashtags: ['#PublicPolicy', '#Economy', '#Healthcare'],
      body: plainTextToRichText(
        'Proposed allocations prioritize school technology infrastructure and district medical equipment upgrades across regional centers.',
      ),
      createdAt: iso(-2 * D),
      updatedAt: iso(-6 * H),
    },
    {
      id: '33333333-3333-4333-8333-333333333301',
      contentId: c3,
      sourceVersionId: c3v1,
      platform: 'WHATSAPP',
      status: 'READY',
      title: 'Weather Alert: Bay of Bengal',
      caption: 'Maritime cautionary signal raised for coastal districts. Fishing boats advised to stay sheltered.',
      hashtags: ['#WeatherAlert'],
      body: plainTextToRichText(
        '*Coastal Weather Alert*: Meteorological authorities have issued cautionary signals as low pressure strengthens over the Bay of Bengal.',
      ),
      createdAt: iso(-10 * H),
      updatedAt: iso(-4 * H),
    },
  ]

  const mediaAssets: MediaAsset[] = [
    {
      id: m1,
      userId: MOCK_USER_ID,
      url: makeEditorialSvgDataUrl('Dhaka Metro Evening Express', 'TRANSPORT', '#312E81', '#1E40AF'),
      storageKey: 'media/metro-evening-cover.jpg',
      fileName: 'metro-evening-cover.jpg',
      mimeType: 'image/jpeg',
      mediaType: 'IMAGE',
      sizeBytes: 248_640,
      width: 1200,
      height: 630,
      altText: 'Dhaka Metro Rail evening train departing elevated station',
      metadata: { source: 'newsroom-desk' },
      createdAt: iso(-5 * D),
      updatedAt: iso(-5 * D),
    },
    {
      id: m2,
      userId: MOCK_USER_ID,
      url: makeEditorialSvgDataUrl('Budget 2026 Briefing Card', 'ECONOMY', '#065F46', '#047857'),
      storageKey: 'media/budget-briefing-infographic.png',
      fileName: 'budget-briefing-infographic.png',
      mimeType: 'image/png',
      mediaType: 'IMAGE',
      sizeBytes: 312_400,
      width: 1080,
      height: 1080,
      altText: 'Education and healthcare budget allocation summary card',
      metadata: { aspect: '1:1' },
      createdAt: iso(-3 * D),
      updatedAt: iso(-3 * D),
    },
    {
      id: m3,
      userId: MOCK_USER_ID,
      url: 'https://example.org/assets/coastal-advisory-briefing.pdf',
      storageKey: 'docs/coastal-advisory-briefing.pdf',
      fileName: 'coastal-advisory-briefing.pdf',
      mimeType: 'application/pdf',
      mediaType: 'DOCUMENT',
      sizeBytes: 142_800,
      width: null,
      height: null,
      altText: 'Meteorological department coastal advisory bulletin',
      metadata: { pages: 4 },
      createdAt: iso(-1 * D),
      updatedAt: iso(-1 * D),
    },
  ]

  const contentMedia: MockStore['contentMedia'] = [
    {
      id: '55555555-5555-4555-8555-555555555501',
      mediaAssetId: m1,
      contentId: c1,
      variantId: null,
      position: 0,
      createdAt: iso(-5 * D),
    },
    {
      id: '55555555-5555-4555-8555-555555555502',
      mediaAssetId: m2,
      contentId: null,
      variantId: '33333333-3333-4333-8333-333333333201',
      position: 0,
      createdAt: iso(-2 * D),
    },
  ]

  return { contents, versions, variants, mediaAssets, contentMedia }
}

function loadStore(): MockStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      return JSON.parse(raw) as MockStore
    }
  } catch {
    // Fallback to initial seeded data if storage unavailable or corrupted
  }
  const initial = createInitialStore()
  saveStore(initial)
  return initial
}

function saveStore(store: MockStore): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {
    // Ignore storage quota errors in restricted browser environments
  }
}

export function resetMockContentStore(): void {
  const initial = createInitialStore()
  saveStore(initial)
}

async function latency(ms = 120): Promise<void> {
  if (ms > 0) await new Promise((r) => setTimeout(r, ms))
}

function normalizeSlug(slug?: string | null): string | null | undefined {
  if (slug === undefined) return undefined
  if (slug === null) return null
  const trimmed = slug.trim().toLowerCase()
  if (!trimmed) return null
  if (!SLUG_REGEX.test(trimmed)) {
    throw new ApiError(
      'Slug must contain lowercase letters, numbers, and single hyphens only.',
      400,
    )
  }
  return trimmed
}

function normalizeOptText(value?: string | null): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

function assertRichTextValid(body: RichTextDocument): void {
  const err = validateRichTextDocument(body)
  if (err) throw new ApiError(err, 400)
}

function resolveCurrentVersion(store: MockStore, content: Content): ContentVersion | null {
  if (!content.currentVersionId) return null
  return (
    store.versions.find(
      (v) => v.id === content.currentVersionId && v.contentId === content.id,
    ) ?? null
  )
}

function hydrateContentSummary(store: MockStore, content: Content): Content {
  return {
    ...content,
    currentVersion: resolveCurrentVersion(store, content),
  }
}

function hydrateMediaLink(store: MockStore, link: MockStore['contentMedia'][number]): ContentMedia {
  const asset = store.mediaAssets.find((m) => m.id === link.mediaAssetId)
  if (!asset) {
    throw new ApiError('Referenced media asset not found.', 404)
  }
  return { ...link, mediaAsset: asset }
}

function hydrateContentDetail(store: MockStore, content: Content): ContentDetail {
  const variants = store.variants
    .filter((v) => v.contentId === content.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))

  const mediaLinks = store.contentMedia
    .filter((l) => l.contentId === content.id)
    .sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt))
    .map((l) => hydrateMediaLink(store, l))

  return {
    ...hydrateContentSummary(store, content),
    variants,
    mediaLinks,
  }
}

function requireContent(store: MockStore, id: string): Content {
  const content = store.contents.find((c) => c.id === id)
  if (!content) throw new ApiError('Content not found.', 404)
  return content
}

function ensureSlugAvailable(
  store: MockStore,
  slug: string | null | undefined,
  excludeContentId?: string,
): void {
  if (!slug) return
  const taken = store.contents.some(
    (c) => c.slug === slug && c.id !== excludeContentId,
  )
  if (taken) {
    throw new ApiError('A content item with this slug already exists.', 409)
  }
}

function assertAuthSessionIfPresent(): void {
  // Mock mode still expects user to be signed in when running inside app shell;
  // allow tests or services using token or session key cleanly.
  void getAccessToken
}

export const mockContentAdapter = {
  /* ------------------------------ Content -------------------------------- */

  async create(input: CreateContentInput): Promise<ContentDetail> {
    assertAuthSessionIfPresent()
    await latency()
    const title = input.title?.trim()
    if (!title) throw new ApiError('Title is required.', 400)
    assertRichTextValid(input.body)

    const store = loadStore()
    const slug = normalizeSlug(input.slug) ?? null
    ensureSlugAvailable(store, slug)

    const now = new Date().toISOString()
    const contentId = makeUuid()
    const versionId = makeUuid()

    const content: Content = {
      id: contentId,
      userId: MOCK_USER_ID,
      currentVersionId: versionId,
      title,
      slug,
      category: normalizeOptText(input.category) ?? null,
      description: normalizeOptText(input.description) ?? null,
      contentType: input.contentType,
      status: input.status ?? 'DRAFT',
      createdAt: now,
      updatedAt: now,
    }

    const version: ContentVersion = {
      id: versionId,
      contentId,
      versionNumber: 1,
      title: content.title,
      slug: content.slug,
      category: content.category,
      description: content.description,
      contentType: content.contentType,
      body: cloneRichTextDocument(input.body),
      createdAt: now,
    }

    store.contents.push(content)
    store.versions.push(version)
    saveStore(store)
    return hydrateContentDetail(store, content)
  },

  async list(params: ListContentParams = {}): Promise<PaginatedResponse<Content>> {
    await latency(80)
    const store = loadStore()
    const page = Math.max(1, params.page ?? 1)
    const limit = Math.min(100, Math.max(1, params.limit ?? 20))
    const q = params.search?.trim().toLowerCase() ?? ''

    const filtered = store.contents
      .filter((c) => {
        if (params.contentType && c.contentType !== params.contentType) return false
        if (params.status && c.status !== params.status) return false
        if (q && !c.title.toLowerCase().includes(q)) return false
        return true
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

    const total = filtered.length
    const start = (page - 1) * limit
    const items = filtered
      .slice(start, start + limit)
      .map((c) => hydrateContentSummary(store, c))

    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    }
  },

  async getById(id: string): Promise<ContentDetail> {
    await latency(70)
    const store = loadStore()
    const content = requireContent(store, id)
    return hydrateContentDetail(store, content)
  },

  async update(id: string, input: UpdateContentInput): Promise<ContentDetail> {
    await latency()
    const store = loadStore()
    const existing = requireContent(store, id)
    if (existing.status === 'ARCHIVED') {
      throw new ApiError('Archived content cannot be edited. Restore it first.', 409)
    }

    const currentVersion = resolveCurrentVersion(store, existing)
    if (!currentVersion) {
      throw new ApiError('Content has no active current version.', 409)
    }

    const nextTitle =
      input.title !== undefined ? input.title.trim() : existing.title
    if (!nextTitle) throw new ApiError('Title cannot be empty.', 400)

    const nextSlug =
      input.slug !== undefined ? (normalizeSlug(input.slug) ?? null) : existing.slug
    ensureSlugAvailable(store, nextSlug, existing.id)

    const nextCategory =
      input.category !== undefined
        ? (normalizeOptText(input.category) ?? null)
        : existing.category
    const nextDescription =
      input.description !== undefined
        ? (normalizeOptText(input.description) ?? null)
        : existing.description
    const nextContentType = input.contentType ?? existing.contentType
    if (input.body !== undefined) assertRichTextValid(input.body)
    const nextBody =
      input.body !== undefined
        ? cloneRichTextDocument(input.body)
        : cloneRichTextDocument(currentVersion.body)
    const nextStatus = input.status ?? existing.status

    const versionChanged =
      nextTitle !== currentVersion.title ||
      nextSlug !== currentVersion.slug ||
      nextCategory !== currentVersion.category ||
      nextDescription !== currentVersion.description ||
      nextContentType !== currentVersion.contentType ||
      canonicalize(nextBody) !== canonicalize(currentVersion.body)

    const now = new Date().toISOString()

    if (versionChanged) {
      const maxVer = store.versions
        .filter((v) => v.contentId === existing.id)
        .reduce((max, v) => Math.max(max, v.versionNumber), 0)

      const newVersion: ContentVersion = {
        id: makeUuid(),
        contentId: existing.id,
        versionNumber: maxVer + 1,
        title: nextTitle,
        slug: nextSlug,
        category: nextCategory,
        description: nextDescription,
        contentType: nextContentType,
        body: nextBody,
        createdAt: now,
      }

      store.versions.push(newVersion)
      existing.currentVersionId = newVersion.id
      existing.title = nextTitle
      existing.slug = nextSlug
      existing.category = nextCategory
      existing.description = nextDescription
      existing.contentType = nextContentType

      store.variants.forEach((variant) => {
        if (
          variant.contentId === existing.id &&
          (variant.status === 'DRAFT' || variant.status === 'READY')
        ) {
          variant.status = 'OUTDATED'
          variant.updatedAt = now
        }
      })
    }

    existing.status = nextStatus
    existing.updatedAt = now
    saveStore(store)
    return hydrateContentDetail(store, existing)
  },

  async archive(id: string): Promise<Content> {
    await latency()
    const store = loadStore()
    const content = requireContent(store, id)
    if (content.status === 'ARCHIVED') {
      throw new ApiError('Content is already archived.', 409)
    }
    content.status = 'ARCHIVED'
    content.updatedAt = new Date().toISOString()
    saveStore(store)
    return hydrateContentSummary(store, content)
  },

  async restore(id: string): Promise<Content> {
    await latency()
    const store = loadStore()
    const content = requireContent(store, id)
    if (content.status !== 'ARCHIVED') {
      throw new ApiError('Only archived content can be restored.', 409)
    }
    content.status = 'DRAFT'
    content.updatedAt = new Date().toISOString()
    saveStore(store)
    return hydrateContentSummary(store, content)
  },

  /* ------------------------------ Versions ------------------------------- */

  async listVersions(contentId: string): Promise<ContentVersion[]> {
    await latency(70)
    const store = loadStore()
    requireContent(store, contentId)
    return store.versions
      .filter((v) => v.contentId === contentId)
      .sort((a, b) => b.versionNumber - a.versionNumber)
  },

  async getVersion(contentId: string, versionId: string): Promise<ContentVersion> {
    await latency(70)
    const store = loadStore()
    requireContent(store, contentId)
    const version = store.versions.find(
      (v) => v.id === versionId && v.contentId === contentId,
    )
    if (!version) throw new ApiError('Content version not found.', 404)
    return version
  },

  async createVersion(
    contentId: string,
    input: CreateContentVersionInput,
  ): Promise<ContentDetail> {
    return mockContentAdapter.update(contentId, input)
  },

  async restoreVersion(
    contentId: string,
    versionId: string,
  ): Promise<ContentDetail> {
    await latency()
    const store = loadStore()
    const content = requireContent(store, contentId)
    if (content.status === 'ARCHIVED') {
      throw new ApiError(
        'Cannot restore versions on archived content. Restore content first.',
        409,
      )
    }

    const target = store.versions.find(
      (v) => v.id === versionId && v.contentId === contentId,
    )
    if (!target) throw new ApiError('Target content version not found.', 404)

    ensureSlugAvailable(store, target.slug, content.id)

    const maxVer = store.versions
      .filter((v) => v.contentId === contentId)
      .reduce((max, v) => Math.max(max, v.versionNumber), 0)

    const now = new Date().toISOString()
    const restoredVersion: ContentVersion = {
      id: makeUuid(),
      contentId,
      versionNumber: maxVer + 1,
      title: target.title,
      slug: target.slug,
      category: target.category,
      description: target.description,
      contentType: target.contentType,
      body: cloneRichTextDocument(target.body),
      createdAt: now,
    }

    store.versions.push(restoredVersion)
    content.currentVersionId = restoredVersion.id
    content.title = restoredVersion.title
    content.slug = restoredVersion.slug
    content.category = restoredVersion.category
    content.description = restoredVersion.description
    content.contentType = restoredVersion.contentType
    content.updatedAt = now

    store.variants.forEach((variant) => {
      if (
        variant.contentId === contentId &&
        (variant.status === 'DRAFT' || variant.status === 'READY')
      ) {
        variant.status = 'OUTDATED'
        variant.updatedAt = now
      }
    })

    saveStore(store)
    return hydrateContentDetail(store, content)
  },

  /* ------------------------------ Variants ------------------------------- */

  async createVariants(
    contentId: string,
    input: CreateContentVariantsInput,
  ): Promise<ContentVariant[]> {
    await latency()
    if (!input.variants.length) {
      throw new ApiError('Select at least one platform variant to create.', 400)
    }

    const store = loadStore()
    const content = requireContent(store, contentId)
    if (content.status === 'ARCHIVED') {
      throw new ApiError('Cannot create variants on archived content.', 409)
    }

    const seenPairs = new Set<string>()
    const now = new Date().toISOString()
    const created: ContentVariant[] = []

    for (const item of input.variants) {
      assertRichTextValid(item.body)
      const sourceVersionId = item.sourceVersionId ?? content.currentVersionId
      if (!sourceVersionId) {
        throw new ApiError('Content has no current version.', 409)
      }
      const versionExists = store.versions.some(
        (v) => v.id === sourceVersionId && v.contentId === contentId,
      )
      if (!versionExists) {
        throw new ApiError('Source content version not found.', 404)
      }

      const key = `${sourceVersionId}:${item.platform}`
      if (seenPairs.has(key)) {
        throw new ApiError(
          `Duplicate platform "${item.platform}" for the same source version in request.`,
          409,
        )
      }
      seenPairs.add(key)

      const duplicate = store.variants.some(
        (v) =>
          v.contentId === contentId &&
          v.sourceVersionId === sourceVersionId &&
          v.platform === item.platform &&
          v.status !== 'ARCHIVED',
      )
      if (duplicate) {
        throw new ApiError(
          `An active ${item.platform} variant already exists for this version.`,
          409,
        )
      }

      created.push({
        id: makeUuid(),
        contentId,
        sourceVersionId,
        platform: item.platform,
        status: item.status ?? 'DRAFT',
        title: normalizeOptText(item.title) ?? null,
        caption: normalizeOptText(item.caption) ?? null,
        hashtags: normalizeHashtagsInput(item.hashtags ?? []),
        body: cloneRichTextDocument(item.body),
        createdAt: now,
        updatedAt: now,
      })
    }

    store.variants.push(...created)
    saveStore(store)
    return created
  },

  async listVariants(
    contentId: string,
    params: ListVariantsParams = {},
  ): Promise<ContentVariant[]> {
    await latency(70)
    const store = loadStore()
    requireContent(store, contentId)
    return store.variants
      .filter((v) => {
        if (v.contentId !== contentId) return false
        if (params.platform && v.platform !== params.platform) return false
        if (params.status && v.status !== params.status) return false
        if (params.sourceVersionId && v.sourceVersionId !== params.sourceVersionId) {
          return false
        }
        return true
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  },

  async getVariant(contentId: string, variantId: string): Promise<ContentVariant> {
    await latency(70)
    const store = loadStore()
    requireContent(store, contentId)
    const variant = store.variants.find(
      (v) => v.id === variantId && v.contentId === contentId,
    )
    if (!variant) throw new ApiError('Content variant not found.', 404)
    return variant
  },

  async updateVariant(
    contentId: string,
    variantId: string,
    input: UpdateVariantInput,
  ): Promise<ContentVariant> {
    await latency()
    const store = loadStore()
    requireContent(store, contentId)
    const variant = store.variants.find(
      (v) => v.id === variantId && v.contentId === contentId,
    )
    if (!variant) throw new ApiError('Content variant not found.', 404)
    if (variant.status === 'ARCHIVED' || variant.status === 'OUTDATED') {
      throw new ApiError(
        `Cannot edit an ${variant.status.toLowerCase()} variant directly. Regenerate it instead.`,
        409,
      )
    }

    if (input.body !== undefined) assertRichTextValid(input.body)
    if (input.title !== undefined) variant.title = normalizeOptText(input.title) ?? null
    if (input.caption !== undefined) variant.caption = normalizeOptText(input.caption) ?? null
    if (input.hashtags !== undefined) {
      variant.hashtags = normalizeHashtagsInput(input.hashtags)
    }
    if (input.body !== undefined) variant.body = cloneRichTextDocument(input.body)
    if (input.status !== undefined) variant.status = input.status
    variant.updatedAt = new Date().toISOString()

    saveStore(store)
    return variant
  },

  async archiveVariant(contentId: string, variantId: string): Promise<ContentVariant> {
    await latency()
    const store = loadStore()
    requireContent(store, contentId)
    const variant = store.variants.find(
      (v) => v.id === variantId && v.contentId === contentId,
    )
    if (!variant) throw new ApiError('Content variant not found.', 404)
    if (variant.status === 'ARCHIVED') {
      throw new ApiError('Variant is already archived.', 409)
    }
    variant.status = 'ARCHIVED'
    variant.updatedAt = new Date().toISOString()
    saveStore(store)
    return variant
  },

  async regenerateVariant(
    contentId: string,
    variantId: string,
    input: RegenerateVariantInput,
  ): Promise<ContentVariant> {
    await latency()
    const store = loadStore()
    const content = requireContent(store, contentId)
    if (content.status === 'ARCHIVED') {
      throw new ApiError('Cannot regenerate variants for archived content.', 409)
    }

    const previous = store.variants.find(
      (v) => v.id === variantId && v.contentId === contentId,
    )
    if (!previous) throw new ApiError('Content variant not found.', 404)
    if (previous.status === 'ARCHIVED') {
      throw new ApiError(
        'Archived variants cannot be regenerated; create a new variant instead.',
        409,
      )
    }

    const targetSourceVersionId =
      input.sourceVersionId ?? content.currentVersionId
    if (!targetSourceVersionId) {
      throw new ApiError('Content has no active current version.', 409)
    }
    const targetVersion = store.versions.find(
      (v) => v.id === targetSourceVersionId && v.contentId === contentId,
    )
    if (!targetVersion) {
      throw new ApiError('Source content version not found.', 404)
    }

    if (input.body !== undefined) assertRichTextValid(input.body)

    const now = new Date().toISOString()
    previous.status = 'ARCHIVED'
    previous.updatedAt = now

    const conflict = store.variants.some(
      (v) =>
        v.id !== previous.id &&
        v.contentId === contentId &&
        v.sourceVersionId === targetSourceVersionId &&
        v.platform === (previous.platform as ContentPlatform) &&
        v.status !== 'ARCHIVED',
    )
    if (conflict) {
      throw new ApiError(
        `An active ${previous.platform} variant already exists for the target version.`,
        409,
      )
    }

    const replacement: ContentVariant = {
      id: makeUuid(),
      contentId,
      sourceVersionId: targetSourceVersionId,
      platform: previous.platform,
      status: input.status ?? 'DRAFT',
      title:
        input.title !== undefined
          ? (normalizeOptText(input.title) ?? null)
          : (targetVersion.title ?? previous.title),
      caption:
        input.caption !== undefined
          ? (normalizeOptText(input.caption) ?? null)
          : (targetVersion.description ?? previous.caption),
      hashtags:
        input.hashtags !== undefined
          ? normalizeHashtagsInput(input.hashtags)
          : [...previous.hashtags],
      body:
        input.body !== undefined
          ? cloneRichTextDocument(input.body)
          : cloneRichTextDocument(targetVersion.body),
      createdAt: now,
      updatedAt: now,
    }

    store.variants.push(replacement)
    saveStore(store)
    return replacement
  },

  /* -------------------------------- Media -------------------------------- */

  async registerMedia(input: CreateMediaAssetInput): Promise<MediaAsset> {
    await latency()
    if (!input.url?.trim() || !input.fileName?.trim()) {
      throw new ApiError('URL and file name are required.', 400)
    }
    const store = loadStore()
    const now = new Date().toISOString()
    const asset: MediaAsset = {
      id: makeUuid(),
      userId: MOCK_USER_ID,
      url: input.url.trim(),
      storageKey: input.storageKey?.trim() || null,
      fileName: input.fileName.trim(),
      mimeType: input.mimeType.trim().toLowerCase(),
      mediaType: input.mediaType,
      sizeBytes: Math.max(1, Math.round(input.sizeBytes)),
      width: input.width ?? null,
      height: input.height ?? null,
      altText: normalizeOptText(input.altText) ?? null,
      metadata: input.metadata ?? null,
      createdAt: now,
      updatedAt: now,
    }
    store.mediaAssets.unshift(asset)
    saveStore(store)
    return asset
  },

  async listMedia(
    params: ListMediaAssetsParams = {},
  ): Promise<PaginatedResponse<MediaAsset>> {
    await latency(70)
    const store = loadStore()
    const page = Math.max(1, params.page ?? 1)
    const limit = Math.min(100, Math.max(1, params.limit ?? 20))
    const q = params.search?.trim().toLowerCase() ?? ''

    const filtered = store.mediaAssets
      .filter((m) => {
        if (params.mediaType && m.mediaType !== params.mediaType) return false
        if (q && !m.fileName.toLowerCase().includes(q)) return false
        return true
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

    const total = filtered.length
    const start = (page - 1) * limit
    return {
      items: filtered.slice(start, start + limit),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    }
  },

  async getMediaById(id: string): Promise<MediaAsset> {
    await latency(60)
    const store = loadStore()
    const asset = store.mediaAssets.find((m) => m.id === id)
    if (!asset) throw new ApiError('Media asset not found.', 404)
    return asset
  },

  async removeMedia(id: string): Promise<void> {
    await latency()
    const store = loadStore()
    const exists = store.mediaAssets.some((m) => m.id === id)
    if (!exists) throw new ApiError('Media asset not found.', 404)
    store.mediaAssets = store.mediaAssets.filter((m) => m.id !== id)
    store.contentMedia = store.contentMedia.filter((l) => l.mediaAssetId !== id)
    saveStore(store)
  },

  async listContentMedia(
    contentId: string,
    variantId?: string,
  ): Promise<ContentMedia[]> {
    await latency(60)
    const store = loadStore()
    requireContent(store, contentId)
    if (variantId) {
      const variantExists = store.variants.some(
        (v) => v.id === variantId && v.contentId === contentId,
      )
      if (!variantExists) throw new ApiError('Content variant not found.', 404)
    }

    const contentVariantIds = new Set(
      store.variants.filter((v) => v.contentId === contentId).map((v) => v.id),
    )

    return store.contentMedia
      .filter((link) => {
        if (variantId) return link.variantId === variantId
        return (
          link.contentId === contentId ||
          (link.variantId !== null && contentVariantIds.has(link.variantId))
        )
      })
      .sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt))
      .map((l) => hydrateMediaLink(store, l))
  },

  async attachMedia(
    contentId: string,
    input: AttachMediaInput,
  ): Promise<ContentMedia> {
    await latency()
    const store = loadStore()
    const asset = store.mediaAssets.find((m) => m.id === input.mediaAssetId)
    if (!asset) throw new ApiError('Media asset not found.', 404)

    const content = requireContent(store, contentId)
    if (content.status === 'ARCHIVED') {
      throw new ApiError('Cannot attach media to archived content.', 400)
    }

    if (input.variantId) {
      const variant = store.variants.find(
        (v) => v.id === input.variantId && v.contentId === contentId,
      )
      if (!variant) throw new ApiError('Content variant not found.', 404)
      if (variant.status === 'ARCHIVED') {
        throw new ApiError('Cannot attach media to an archived variant.', 400)
      }
    }

    const targetContentId = input.variantId ? null : contentId
    const targetVariantId = input.variantId ?? null

    const alreadyLinked = store.contentMedia.some(
      (l) =>
        l.mediaAssetId === input.mediaAssetId &&
        l.contentId === targetContentId &&
        l.variantId === targetVariantId,
    )
    if (alreadyLinked) {
      throw new ApiError('This media asset is already attached to the target.', 409)
    }

    const link = {
      id: makeUuid(),
      mediaAssetId: input.mediaAssetId,
      contentId: targetContentId,
      variantId: targetVariantId,
      position: input.position ?? 0,
      createdAt: new Date().toISOString(),
    }

    store.contentMedia.push(link)
    saveStore(store)
    return { ...link, mediaAsset: asset }
  },

  async detachMedia(contentId: string, mediaLinkId: string): Promise<void> {
    await latency()
    const store = loadStore()
    requireContent(store, contentId)

    const contentVariantIds = new Set(
      store.variants.filter((v) => v.contentId === contentId).map((v) => v.id),
    )

    const idx = store.contentMedia.findIndex(
      (l) =>
        l.id === mediaLinkId &&
        (l.contentId === contentId ||
          (l.variantId !== null && contentVariantIds.has(l.variantId))),
    )
    if (idx === -1) throw new ApiError('Media attachment not found.', 404)

    store.contentMedia.splice(idx, 1)
    saveStore(store)
  },
}
