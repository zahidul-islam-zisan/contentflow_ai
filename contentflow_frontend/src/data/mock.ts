import type { MediaAsset, NotificationItem, Platform, Post, Settings, SocialAccount } from '@/types'

const H = 3600_000
const D = 24 * H
const now = Date.now()
const at = (offsetMs: number, hour?: number) => {
  const d = new Date(now + offsetMs)
  if (hour !== undefined) d.setHours(hour, [0, 15, 30, 45][Math.floor(Math.abs(offsetMs / H)) % 4], 0, 0)
  return d.toISOString()
}

const body = (lead: string) =>
  `${lead}\n\nOfficials said the decision followed several weeks of consultation with local stakeholders, and further details are expected to be announced at a press briefing later this week.\n\nAnalysts noted that the move could have a measurable impact on daily commuters and small businesses, while civic groups called for transparent monitoring of the rollout.`

export const initialPosts: Post[] = [
  {
    id: 'p1', headline: 'Dhaka Metro Rail Extends Evening Service Hours Starting Next Month',
    summary: 'Metro Rail services will run until 11 PM on weekdays to ease commuter congestion.',
    body: body('Dhaka Metro Rail will extend its evening service hours by two hours starting next month, the transport authority confirmed on Sunday.'),
    category: 'Transport', type: 'Article', platforms: ['facebook', 'linkedin'], status: 'published',
    createdAt: at(-6 * D), updatedAt: at(-5 * D), publishedAt: at(-5 * D, 9),
    metrics: { reach: 48200, likes: 3120, comments: 284, shares: 612 },
  },
  {
    id: 'p2', headline: 'National Budget Session: Key Allocations for Education and Health Explained',
    summary: 'A plain-language breakdown of the largest budget allocations and what they mean for households.',
    body: body('Parliament opened its budget session with a focus on education, healthcare, and social protection spending.'),
    category: 'Economy', type: 'Summary', platforms: ['facebook', 'instagram', 'linkedin'], status: 'published',
    createdAt: at(-9 * D), updatedAt: at(-8 * D), publishedAt: at(-8 * D, 12),
    metrics: { reach: 72900, likes: 5480, comments: 731, shares: 1204 },
  },
  {
    id: 'p3', headline: 'Coastal Districts on Alert as Low Pressure Strengthens in the Bay of Bengal',
    summary: 'Weather office advises fishing boats to return to shore as a low pressure system intensifies.',
    body: body('The meteorological department has raised cautionary signals for coastal districts as a low pressure area over the Bay of Bengal strengthens.'),
    category: 'Weather', type: 'Breaking News', platforms: ['facebook', 'instagram'], status: 'published',
    createdAt: at(-3 * D), updatedAt: at(-3 * D), publishedAt: at(-3 * D, 7),
    metrics: { reach: 91300, likes: 4210, comments: 902, shares: 2876 },
  },
  {
    id: 'p4', headline: 'Startup Founders Report Record Funding Interest in Agri-Tech Solutions',
    summary: 'Agri-tech startups are attracting new seed investment as farmers adopt mobile-first tools.',
    body: body('Local agri-tech startups say investor interest has climbed sharply this year, driven by demand for supply-chain and crop advisory tools.'),
    category: 'Business', type: 'Article', platforms: ['linkedin'], status: 'published',
    createdAt: at(-12 * D), updatedAt: at(-11 * D), publishedAt: at(-11 * D, 10),
    metrics: { reach: 22800, likes: 1640, comments: 158, shares: 321 },
  },
  {
    id: 'p5', headline: 'Under-17 Football Squad Announced for the Regional Championship',
    summary: 'The national youth team named a 23-player squad ahead of next week’s qualifiers.',
    body: body('The football federation announced a 23-member squad for the under-17 regional championship starting next week.'),
    category: 'Sports', type: 'Social Post', platforms: ['facebook', 'instagram'], status: 'published',
    createdAt: at(-2 * D), updatedAt: at(-2 * D), publishedAt: at(-2 * D, 18),
    metrics: { reach: 38400, likes: 4975, comments: 412, shares: 690 },
  },
  {
    id: 'p6', headline: 'University Admission Testing Moves to a Unified Online Registration System',
    summary: 'Applicants will use a single portal to register for admission tests at multiple public universities.',
    body: body('Public universities will adopt a unified online portal for admission test registration beginning with the next academic session.'),
    category: 'Education', type: 'Article', platforms: ['facebook', 'linkedin'], status: 'scheduled',
    createdAt: at(-1 * D), updatedAt: at(-4 * H), scheduledAt: at(3 * H),
  },
  {
    id: 'p7', headline: 'City Corporation Launches Door-to-Door Waste Collection Pilot in Three Wards',
    summary: 'A six-month pilot aims to reduce street litter and improve recycling rates.',
    body: body('The city corporation will begin a six-month door-to-door waste collection pilot across three wards this Saturday.'),
    category: 'Local', type: 'Article', platforms: ['facebook'], status: 'scheduled',
    createdAt: at(-2 * D), updatedAt: at(-1 * D), scheduledAt: at(1 * D, 9),
  },
  {
    id: 'p8', headline: 'Five Things to Know About the New Digital Payment Safety Guidelines',
    summary: 'The central bank released new guidance to protect users from mobile banking fraud.',
    body: body('The central bank published updated guidelines aimed at protecting customers from digital payment fraud.'),
    category: 'Finance', type: 'Summary', platforms: ['instagram', 'linkedin'], status: 'scheduled',
    createdAt: at(-1 * D), updatedAt: at(-2 * H), scheduledAt: at(1 * D, 14),
  },
  {
    id: 'p9', headline: 'Monsoon Crop Outlook: Farmers Optimistic After Steady Rainfall',
    summary: 'Agriculture officials expect a stable harvest if rainfall remains consistent through the season.',
    body: body('Agriculture officials say steady rainfall has improved crop outlook in major farming regions.'),
    category: 'Agriculture', type: 'Article', platforms: ['facebook', 'linkedin'], status: 'scheduled',
    createdAt: at(-3 * D), updatedAt: at(-1 * D), scheduledAt: at(2 * D, 11),
  },
  {
    id: 'p10', headline: 'Tech Week 2026: Panel on Responsible AI in Newsrooms Draws Large Audience',
    summary: 'Editors and engineers discussed transparency, fact-checking, and AI-assisted reporting.',
    body: body('A packed panel at Tech Week explored how newsrooms can adopt AI tools responsibly without compromising editorial standards.'),
    category: 'Technology', type: 'Social Post', platforms: ['linkedin', 'instagram'], status: 'scheduled',
    createdAt: at(-1 * D), updatedAt: at(-6 * H), scheduledAt: at(4 * D, 16),
  },
  {
    id: 'p11', headline: 'Public Health Campaign Encourages Seasonal Flu Vaccination for Seniors',
    summary: 'Clinics will offer free flu vaccines to adults over 60 through the end of the month.',
    body: body('Health authorities have launched a month-long campaign offering free seasonal flu vaccines for adults above 60.'),
    category: 'Health', type: 'Article', platforms: ['facebook', 'instagram'], status: 'failed',
    createdAt: at(-2 * D), updatedAt: at(-3 * H), scheduledAt: at(-3 * H),
    error: 'Facebook token expired. Reconnect the account and retry.',
  },
  {
    id: 'p12', headline: 'Local Artists Showcase Heritage Crafts at the Winter Cultural Fair',
    summary: 'The four-day fair features handloom, pottery, and folk performances from across the country.',
    body: body('Hundreds of artisans have gathered at the winter cultural fair to showcase traditional crafts and folk performances.'),
    category: 'Culture', type: 'Social Post', platforms: ['instagram'], status: 'draft',
    createdAt: at(-5 * H), updatedAt: at(-1 * H),
  },
  {
    id: 'p13', headline: 'Electric Three-Wheelers Expand to More City Routes Under Pilot Scheme',
    summary: 'Authorities approved additional routes for electric auto-rickshaws to cut emissions.',
    body: body('Transport authorities approved additional city routes for electric three-wheelers as part of a clean mobility pilot.'),
    category: 'Transport', type: 'Article', platforms: ['facebook', 'linkedin'], status: 'draft',
    createdAt: at(-1 * D), updatedAt: at(-8 * H),
  },
  {
    id: 'p14', headline: 'Rising Vegetable Prices: What Market Data Says About This Week’s Trend',
    summary: 'Wholesale data shows a modest increase in seasonal vegetable prices across major markets.',
    body: body('Wholesale market data indicates a modest rise in seasonal vegetable prices over the past week.'),
    category: 'Economy', type: 'Summary', platforms: ['facebook'], status: 'draft',
    createdAt: at(-2 * D), updatedAt: at(-1 * D),
  },
  {
    id: 'p15', headline: 'Breaking: Power Grid Maintenance to Affect Several Neighborhoods Tonight',
    summary: 'A scheduled maintenance window will cause short outages between 10 PM and 2 AM.',
    body: body('The power distribution company announced scheduled maintenance that will cause brief outages in several neighborhoods tonight.'),
    category: 'Local', type: 'Breaking News', platforms: ['facebook', 'instagram'], status: 'published',
    createdAt: at(-7 * D), updatedAt: at(-7 * D), publishedAt: at(-7 * D, 15),
    metrics: { reach: 56700, likes: 2210, comments: 498, shares: 1330 },
  },
  {
    id: 'p16', headline: 'Women in Tech Scholarship Program Opens Applications for 2027',
    summary: 'The scholarship covers tuition and mentorship for 100 women pursuing computing degrees.',
    body: body('A national scholarship program is now accepting applications from women pursuing degrees in computing and engineering.'),
    category: 'Education', type: 'Article', platforms: ['linkedin', 'facebook'], status: 'published',
    createdAt: at(-14 * D), updatedAt: at(-13 * D), publishedAt: at(-13 * D, 11),
    metrics: { reach: 33100, likes: 2890, comments: 266, shares: 744 },
  },
]

export const initialAccounts: SocialAccount[] = [
  { platform: 'facebook', status: 'connected', name: 'Daily Horizon News', handle: '@dailyhorizonnews', followers: 128400, connectedAt: at(-60 * D) },
  { platform: 'instagram', status: 'expired', name: 'Daily Horizon', handle: '@dailyhorizon.news', followers: 84200, connectedAt: at(-48 * D) },
  { platform: 'linkedin', status: 'disconnected' },
]

export const initialNotifications: NotificationItem[] = [
  { id: 'n1', title: 'Post published', detail: 'Under-17 Football Squad Announced… went live on Facebook.', time: '2h ago', read: false, tone: 'success' },
  { id: 'n2', title: 'Publishing failed', detail: 'Public Health Campaign… could not publish. Token expired.', time: '3h ago', read: false, tone: 'danger' },
  { id: 'n3', title: 'Instagram needs reconnecting', detail: 'Your Instagram authorization has expired.', time: '1d ago', read: false, tone: 'danger' },
  { id: 'n4', title: 'Weekly report ready', detail: 'Your reach grew 14.2% compared to last week.', time: '2d ago', read: true, tone: 'info' },
]

export const initialSettings: Settings = {
  name: 'Zahidul Islam', email: 'zahidul@dailyhorizon.news', role: 'Editor-in-Chief', organization: 'Daily Horizon',
  language: 'English', timezone: 'Asia/Dhaka (GMT+6)', theme: 'light', defaultTone: 'Professional',
  defaultPlatforms: ['facebook', 'linkedin'] as Platform[], autoPublish: false, bestTime: true,
  notifyPublished: true, notifyFailed: true, notifyWeekly: true, notifyProduct: false, twoFactor: false,
  defaultWebsiteId: 'w1', defaultPublishBehavior: 'schedule', seoAutoMeta: true, seoAutoSlug: true,
  aiMode: 'manual', aiTone: 'Friendly & professional', aiThreshold: 70, aiHandover: 'low_confidence',
  kbSources: ['business', 'product', 'faq', 'document'], kbAutoReindex: true, kbReminder: true,
  notifyMessages: true, notifyApprovals: true, notifyPublishFail: true, notifyAutomationErrors: true,
}

export const initialMedia: MediaAsset[] = [
  { id: 'm1', name: 'metro-rail-station.jpg', kind: 'image', size: '2.4 MB', date: 'Dec 3', hue: 230 },
  { id: 'm2', name: 'budget-session.jpg', kind: 'image', size: '1.8 MB', date: 'Dec 1', hue: 160 },
  { id: 'm3', name: 'daily-horizon-logo.png', kind: 'logo', size: '86 KB', date: 'Nov 20', hue: 270 },
  { id: 'm4', name: 'weather-alert-card.png', kind: 'design', size: '640 KB', date: 'Dec 5', hue: 20 },
  { id: 'm5', name: 'football-squad.jpg', kind: 'image', size: '3.1 MB', date: 'Dec 5', hue: 140 },
  { id: 'm6', name: 'agri-tech-banner.png', kind: 'design', size: '920 KB', date: 'Nov 28', hue: 90 },
]

export const engagementSeries = [
  { day: 'Mon', facebook: 1840, instagram: 1260, linkedin: 620 },
  { day: 'Tue', facebook: 2210, instagram: 1480, linkedin: 780 },
  { day: 'Wed', facebook: 1960, instagram: 1710, linkedin: 910 },
  { day: 'Thu', facebook: 2780, instagram: 1920, linkedin: 840 },
  { day: 'Fri', facebook: 3120, instagram: 2240, linkedin: 1090 },
  { day: 'Sat', facebook: 2690, instagram: 2610, linkedin: 760 },
  { day: 'Sun', facebook: 3340, instagram: 2480, linkedin: 980 },
]

export const publishingActivity = [
  { day: 'Mon', published: 3, scheduled: 2 },
  { day: 'Tue', published: 4, scheduled: 1 },
  { day: 'Wed', published: 2, scheduled: 3 },
  { day: 'Thu', published: 5, scheduled: 2 },
  { day: 'Fri', published: 4, scheduled: 4 },
  { day: 'Sat', published: 2, scheduled: 1 },
  { day: 'Sun', published: 3, scheduled: 3 },
]

export const platformPerformance = [
  { platform: 'Facebook', engagement: 18400, reach: 142000 },
  { platform: 'Instagram', engagement: 13700, reach: 96000 },
  { platform: 'LinkedIn', engagement: 5980, reach: 48000 },
]

export const trend30 = Array.from({ length: 30 }, (_, i) => ({
  day: `${i + 1}`,
  rate: +(3.2 + Math.sin(i / 3.2) * 0.7 + i * 0.03).toFixed(2),
  reach: Math.round(6200 + Math.sin(i / 2.4) * 1400 + i * 120),
}))

export const templateCategories = ['All', 'Breaking', 'Headline', 'Quote', 'Sports', 'Weather', 'Business']
export const templates = [
  { id: 't1', name: 'Breaking Banner', category: 'Breaking', from: '#dc2626', to: '#7f1d1d', layout: 'bottom' },
  { id: 't2', name: 'Clean Headline', category: 'Headline', from: '#4f46e5', to: '#1e1b4b', layout: 'center' },
  { id: 't3', name: 'Pull Quote', category: 'Quote', from: '#0f766e', to: '#134e4a', layout: 'center' },
  { id: 't4', name: 'Match Day', category: 'Sports', from: '#16a34a', to: '#14532d', layout: 'bottom' },
  { id: 't5', name: 'Weather Alert', category: 'Weather', from: '#0284c7', to: '#0c4a6e', layout: 'top' },
  { id: 't6', name: 'Market Update', category: 'Business', from: '#d97706', to: '#78350f', layout: 'top' },
  { id: 't7', name: 'Morning Brief', category: 'Headline', from: '#7c3aed', to: '#2e1065', layout: 'bottom' },
  { id: 't8', name: 'Editorial Quote', category: 'Quote', from: '#334155', to: '#0f172a', layout: 'center' },
]

export const authorNames = ['Zahidul I.', 'Nusrat J.', 'Rafiq A.']
