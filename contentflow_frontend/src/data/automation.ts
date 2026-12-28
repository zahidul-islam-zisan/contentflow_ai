import type { AutoLog, ChannelConfig, ChatMessage, Conversation, KnowledgeItem, WebTask, Website } from '@/types'

const MIN = 60_000
export const ago = (m: number) => new Date(Date.now() - m * MIN).toISOString()
const fwd = (m: number) => new Date(Date.now() + m * MIN).toISOString()

/* ------------------------------ Websites ------------------------------ */
export const initialWebsites: Website[] = [
  {
    id: 'w1', name: 'Daily Horizon', url: 'https://dailyhorizon.news', type: 'wordpress', status: 'connected', publishing: 'active',
    lastSync: ago(35), connectedAt: ago(60 * 24 * 40), username: 'editor-bot', defaultCategory: 'News',
  },
  {
    id: 'w2', name: 'Horizon Tech Blog', url: 'https://horizontech.io', type: 'custom', status: 'error', publishing: 'paused',
    lastSync: ago(60 * 26), connectedAt: ago(60 * 24 * 12), apiBase: 'https://api.horizontech.io', authType: 'Bearer token', endpoint: '/v1/articles',
    defaultCategory: 'Technology', error: 'Authentication failed (401). Update the API token.',
  },
]

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
const para = 'Officials said the decision followed several weeks of consultation with stakeholders, and further details are expected at a press briefing later this week.\n\nAnalysts noted the move could have a measurable impact on daily life and local businesses.'
const wt = (id: string, title: string, websiteId: string, status: WebTask['status'], category: string, o: Partial<WebTask> = {}): WebTask => ({
  id, title, websiteId, status, category, slug: slugify(title), excerpt: `${title.split(':')[0]} — what readers need to know.`, body: para, tags: [category.toLowerCase(), 'bangladesh', 'news'],
  updatedAt: ago(60), ...o,
})
const site = 'https://dailyhorizon.news'
export const initialWebTasks: WebTask[] = [
  wt('wt1', 'Dhaka Metro Rail Extends Evening Service Hours Starting Next Month', 'w1', 'published', 'Transport', { publishedAt: ago(60 * 24 * 5), updatedAt: ago(60 * 24 * 5), url: `${site}/dhaka-metro-rail-extends-evening-service-hours` }),
  wt('wt2', 'National Budget Session: Key Allocations for Education and Health Explained', 'w1', 'published', 'Economy', { publishedAt: ago(60 * 24 * 8), updatedAt: ago(60 * 24 * 8), url: `${site}/national-budget-session-key-allocations` }),
  wt('wt3', 'Coastal Districts on Alert as Low Pressure Strengthens in the Bay of Bengal', 'w1', 'published', 'Weather', { publishedAt: ago(60 * 24 * 3), updatedAt: ago(60 * 24 * 3), url: `${site}/coastal-districts-on-alert-low-pressure` }),
  wt('wt4', 'Startup Founders Report Record Funding Interest in Agri-Tech Solutions', 'w2', 'published', 'Business', { publishedAt: ago(60 * 24 * 11), updatedAt: ago(60 * 24 * 11), url: 'https://horizontech.io/blog/agri-tech-funding-interest' }),
  wt('wt5', 'Women in Tech Scholarship Program Opens Applications for 2027', 'w1', 'published', 'Education', { publishedAt: ago(60 * 24 * 13), updatedAt: ago(60 * 24 * 13), url: `${site}/women-in-tech-scholarship-2027` }),
  wt('wt6', 'University Admission Testing Moves to a Unified Online Registration System', 'w1', 'scheduled', 'Education', { scheduledAt: fwd(180), updatedAt: ago(240) }),
  wt('wt7', 'City Corporation Launches Door-to-Door Waste Collection Pilot in Three Wards', 'w1', 'scheduled', 'Local', { scheduledAt: fwd(60 * 22), updatedAt: ago(60 * 20) }),
  wt('wt8', 'Monsoon Crop Outlook: Farmers Optimistic After Steady Rainfall', 'w1', 'scheduled', 'Agriculture', { scheduledAt: fwd(60 * 48), updatedAt: ago(60 * 24) }),
  wt('wt9', 'Tech Week 2026: Panel on Responsible AI in Newsrooms Draws Large Audience', 'w2', 'failed', 'Technology', { scheduledAt: ago(150), updatedAt: ago(150), error: 'Authentication failed (401). Update the API token.' }),
  wt('wt10', 'Public Health Campaign Encourages Seasonal Flu Vaccination for Seniors', 'w1', 'draft', 'Health', { updatedAt: ago(60 * 6) }),
  wt('wt11', 'Electric Three-Wheelers Expand to More City Routes Under Pilot Scheme', 'w1', 'draft', 'Transport', { updatedAt: ago(60 * 9) }),
  wt('wt12', 'Rising Vegetable Prices: What Market Data Says About This Week’s Trend', 'w1', 'publishing', 'Economy', { updatedAt: ago(1) }),
  wt('wt13', 'Local Artists Showcase Heritage Crafts at the Winter Cultural Fair', 'w1', 'published', 'Culture', { publishedAt: ago(60 * 24 * 15), updatedAt: ago(60 * 24 * 15), url: `${site}/local-artists-showcase-heritage-crafts` }),
  wt('wt14', 'Under-17 Football Squad Announced for the Regional Championship', 'w1', 'published', 'Sports', { publishedAt: ago(60 * 24 * 2), updatedAt: ago(60 * 24 * 2), url: `${site}/under-17-football-squad-announced` }),
  wt('wt15', 'Five Things to Know About the New Digital Payment Safety Guidelines', 'w1', 'draft', 'Finance', { updatedAt: ago(60 * 30) }),
]

/* ------------------------------ Channels ------------------------------ */
const base = {
  enabled: true, handover: true, handoverKeywords: 'agent, human, complaint, refund', threshold: 70, hoursEnabled: true, hoursFrom: '09:00', hoursTo: '21:00',
  outOfHours: 'Thanks for reaching out! Our team is offline right now. We’ll reply as soon as we’re back at 9:00 AM.', outOfScope: 'fallback' as const,
}
export const initialChannels: ChannelConfig[] = [
  {
    ...base, channel: 'whatsapp', status: 'connected', mode: 'automatic', displayName: 'Daily Horizon Support', phone: '+880 1712 ••• 482',
    accountId: 'WABA ••••7731', accountRef: 'Meta Business · Daily Horizon Media Ltd.', connectedAt: ago(60 * 24 * 26),
    welcome: 'Hi 👋 Welcome to Daily Horizon! Ask us about subscriptions, advertising or sending a news tip.',
    fallback: 'Thanks for your message. I’m not fully sure about that, so I’ve passed it to our team and they’ll reply shortly.',
    received: 1284, aiReplies: 1037, humanReplies: 176,
  },
  {
    ...base, channel: 'messenger', status: 'connected', mode: 'manual', displayName: 'Daily Horizon News', phone: undefined,
    accountId: 'Page ID 1048••••3921', accountRef: 'facebook.com/dailyhorizonnews', connectedAt: ago(60 * 24 * 18), threshold: 75,
    welcome: 'Hello! Thanks for messaging Daily Horizon News. How can we help you today?',
    fallback: 'Thanks for reaching out! A member of our team will get back to you soon.',
    received: 842, aiReplies: 598, humanReplies: 204,
  },
]

/* --------------------------- Conversations --------------------------- */
let n = 0
const m = (from: ChatMessage['from'], text: string, minsAgo: number, o: Partial<ChatMessage> = {}): ChatMessage => ({ id: `m${++n}`, from, text, at: ago(minsAgo), ...o })

export const initialConversations: Conversation[] = [
  {
    id: 'c1', customer: 'Farhana Rahman', channel: 'whatsapp', status: 'ai_handled', paused: false, unread: 0, location: 'Dhaka, BD', firstContact: ago(60 * 24 * 40), totalConversations: 4, tags: ['Subscriber', 'Premium'], note: 'Asked about premium plan last month.',
    messages: [
      m('customer', 'Hello, how much is the premium digital subscription?', 14),
      m('ai', 'Hi Farhana! The Premium Digital Subscription is ৳299/month or ৳2,990/year (two months free). It includes ad-free reading, the weekly investigations newsletter and full archive access.', 14, { mode: 'automatic', sources: ['Premium Digital Subscription', 'Subscription Terms.txt'], confidence: 0.94 }),
      m('customer', 'Can I pay with bKash?', 12),
      m('ai', 'Yes, we accept bKash, Nagad and major credit/debit cards. You’ll be able to choose at checkout on dailyhorizon.news/subscribe.', 12, { mode: 'automatic', sources: ['FAQ: Payment methods'], confidence: 0.91 }),
    ],
  },
  {
    id: 'c2', customer: 'Tanvir Ahmed', channel: 'messenger', status: 'pending_approval', paused: false, unread: 2, location: 'Chattogram, BD', firstContact: ago(60 * 24 * 3), totalConversations: 1, tags: ['Advertiser lead'], note: 'Owns a local electronics store.',
    messages: [
      m('customer', 'Hi, I want to run a sponsored article for my shop. What are your rates?', 9),
      m('customer', 'Also do you provide a media kit?', 8),
      m('ai', 'Hi Tanvir! A Sponsored Article starts at ৳15,000 and includes homepage placement for 48 hours plus a Facebook post to our 128K followers. You can download our Advertising Rate Card at dailyhorizon.news/advertise, or I can have our sales team send it to you directly.', 8, { mode: 'manual', pending: true, sources: ['Sponsored Article package', 'Advertising Rate Card 2026.pdf'], confidence: 0.88 }),
    ],
  },
  {
    id: 'c3', customer: 'Nusrat Jahan', channel: 'whatsapp', status: 'escalated', paused: false, unread: 1, location: 'Sylhet, BD', firstContact: ago(60 * 24 * 90), totalConversations: 7, tags: ['Subscriber', 'Billing'], note: 'Prefers replies in Bangla.',
    messages: [
      m('customer', 'I was charged twice for my subscription this month. This is unacceptable, I want a refund and to talk to an agent.', 31),
      m('ai', 'I’m sorry about that, Nusrat. I’ve escalated this to our billing team and a human agent will contact you within the next business day.', 31, { mode: 'automatic', sources: ['Refund Policy'], confidence: 0.58 }),
    ],
  },
  {
    id: 'c4', customer: 'Rafiq Hasan', channel: 'messenger', status: 'ai_handled', paused: false, unread: 0, location: 'Rajshahi, BD', firstContact: ago(60 * 24 * 7), totalConversations: 2, tags: ['News tip'], note: '',
    messages: [
      m('customer', 'How can I send you a news tip about a road collapse in my area?', 95),
      m('ai', 'Thanks, Rafiq! You can send tips with photos or video to tips@dailyhorizon.news or reply here with your location and details. Our desk reviews all tips and may contact you to verify. You can request anonymity.', 95, { mode: 'automatic', sources: ['FAQ: Submitting a news tip'], confidence: 0.93 }),
      m('customer', 'Great, sending photos now.', 90),
    ],
  },
  {
    id: 'c5', customer: 'Sadia Islam', channel: 'whatsapp', status: 'human_handled', paused: true, unread: 0, location: 'Dhaka, BD', firstContact: ago(60 * 24 * 12), totalConversations: 3, tags: ['Press'], note: 'University journalism student; media accreditation request.',
    messages: [
      m('customer', 'Do you offer internships for journalism students?', 240),
      m('ai', 'Yes! We run a 3-month editorial internship each semester. Applications open in January and June at dailyhorizon.news/careers.', 240, { mode: 'automatic', sources: ['FAQ: Internships'], confidence: 0.89 }),
      m('customer', 'Can I speak to someone from the newsroom about it?', 200),
      m('human', 'Hi Sadia, this is Zahid from the editorial team. Happy to chat — are you free for a quick call tomorrow at 11?', 185),
      m('customer', 'Yes, 11 works. Thank you!', 180),
    ],
  },
  {
    id: 'c6', customer: 'Imran Kabir', channel: 'messenger', status: 'ai_handled', paused: false, unread: 1, location: 'Khulna, BD', firstContact: ago(60 * 24), totalConversations: 1, tags: [], note: '',
    messages: [
      m('customer', 'What are your newsroom opening hours?', 55),
      m('ai', 'Our support team is available daily from 9:00 AM to 9:00 PM (GMT+6). The newsroom desk operates 24/7 for breaking news tips.', 55, { mode: 'automatic', sources: ['Business hours'], confidence: 0.96 }),
      m('customer', 'And the office address?', 4),
    ],
  },
  {
    id: 'c7', customer: 'Mehedi Hasan', channel: 'whatsapp', status: 'pending_approval', paused: false, unread: 1, location: 'Dhaka, BD', firstContact: ago(60 * 24 * 2), totalConversations: 1, tags: ['Newsletter'], note: '',
    messages: [
      m('customer', 'How do I cancel my newsletter subscription?', 22),
      m('ai', 'You can unsubscribe at any time using the link at the bottom of any newsletter, or in Account → Preferences. Let me know if you’d like us to remove you manually.', 22, { mode: 'manual', pending: true, sources: ['FAQ: Cancel subscription'], confidence: 0.9 }),
    ],
  },
  {
    id: 'c8', customer: 'Anika Tabassum', channel: 'messenger', status: 'human_handled', paused: false, unread: 0, location: 'Dhaka, BD', firstContact: ago(60 * 24 * 20), totalConversations: 5, tags: ['Partner'], note: 'NGO communications lead.',
    messages: [
      m('customer', 'We’d like to share a press release about our new school program.', 420),
      m('human', 'Thanks Anika! Please email it to press@dailyhorizon.news with any images. Our desk will review and get back to you.', 400),
    ],
  },
  {
    id: 'c9', customer: 'Jahid Karim', channel: 'whatsapp', status: 'ai_handled', paused: false, unread: 0, location: 'Barishal, BD', firstContact: ago(60 * 24 * 5), totalConversations: 2, tags: ['Subscriber'], note: '',
    messages: [
      m('customer', 'Is there a print edition?', 600),
      m('ai', 'Yes — the Daily Horizon print edition is available by subscription for ৳450/month with home delivery in Dhaka, Chattogram and Sylhet.', 600, { mode: 'automatic', sources: ['Print Edition'], confidence: 0.92 }),
      m('customer', 'Thanks!', 598),
    ],
  },
  {
    id: 'c10', customer: 'Lamia Chowdhury', channel: 'messenger', status: 'ai_handled', paused: false, unread: 0, location: 'Dhaka, BD', firstContact: ago(60 * 24 * 1), totalConversations: 1, tags: [], note: '',
    messages: [
      m('customer', 'Hi', 1500),
      m('ai', 'Hello! Thanks for messaging Daily Horizon News. How can we help you today?', 1500, { mode: 'manual', approved: true, sources: ['Welcome message'], confidence: 0.99 }),
    ],
  },
]

/* ------------------------------ Knowledge ------------------------------ */
const k = (id: string, category: KnowledgeItem['category'], title: string, content: string, status: KnowledgeItem['status'], minsAgo: number, o: Partial<KnowledgeItem> = {}): KnowledgeItem =>
  ({ id, category, title, content, status, updatedAt: ago(minsAgo), ...o })
export const initialKnowledge: KnowledgeItem[] = [
  k('k1', 'business', 'About Daily Horizon', 'Daily Horizon is an independent Bangladeshi digital news publisher founded in 2019. We cover national news, economy, technology, sports and culture in English and Bangla.', 'indexed', 60 * 24 * 14),
  k('k2', 'business', 'Contact information', 'Support: support@dailyhorizon.news · Advertising: ads@dailyhorizon.news · News tips: tips@dailyhorizon.news · Press releases: press@dailyhorizon.news · Phone: +880 1712 000 482', 'indexed', 60 * 24 * 14),
  k('k3', 'business', 'Business hours', 'Customer support is available daily from 9:00 AM to 9:00 PM (GMT+6). The newsroom desk operates 24/7 for breaking news tips.', 'indexed', 60 * 24 * 14),
  k('k4', 'business', 'Office address', 'Daily Horizon Media Ltd., Level 6, Bashundhara Tower, Panthapath, Dhaka 1205, Bangladesh.', 'indexed', 60 * 24 * 14),
  k('k5', 'business', 'Refund Policy', 'Subscriptions can be refunded within 7 days of purchase if the service has not been used. Duplicate charges are refunded in full within 5 business days after verification by our billing team.', 'indexed', 60 * 24 * 6),
  k('k6', 'product', 'Premium Digital Subscription', 'Ad-free reading, weekly investigations newsletter and full archive access. Price: ৳299/month or ৳2,990/year (two months free).', 'indexed', 60 * 24 * 4, { extra: { price: '৳299/month', availability: 'Available', features: 'Ad-free, newsletter, archive access', faqs: 'Can I cancel anytime? Yes, from Account → Billing.' } }),
  k('k7', 'product', 'Print Edition', 'Home-delivered print edition in Dhaka, Chattogram and Sylhet. Price: ৳450/month.', 'indexed', 60 * 24 * 4, { extra: { price: '৳450/month', availability: 'Dhaka, Chattogram, Sylhet', features: 'Home delivery' } }),
  k('k8', 'product', 'Sponsored Article package', 'Sponsored article with homepage placement for 48 hours and a Facebook post to our 128K followers. Price starts at ৳15,000. Media kit and Advertising Rate Card available on request.', 'indexed', 60 * 24 * 2, { extra: { price: 'From ৳15,000', availability: 'Available', features: 'Homepage placement, Facebook post' } }),
  k('k9', 'faq', 'FAQ: Submitting a news tip', 'Send tips with photos or video to tips@dailyhorizon.news or message us here with your location and details. Our desk reviews every tip and may contact you to verify. You can request anonymity.', 'indexed', 60 * 24 * 9, { extra: { faqCategory: 'Newsroom' } }),
  k('k10', 'faq', 'FAQ: Payment methods', 'We accept bKash, Nagad, Visa, Mastercard and bank transfer for annual plans. Choose your method at checkout on dailyhorizon.news/subscribe.', 'indexed', 60 * 24 * 9, { extra: { faqCategory: 'Billing' } }),
  k('k11', 'faq', 'FAQ: Cancel subscription', 'Unsubscribe from newsletters using the link in any email, or cancel a paid plan under Account → Billing. We can also cancel manually on request.', 'indexed', 60 * 24 * 9, { extra: { faqCategory: 'Billing' } }),
  k('k12', 'faq', 'FAQ: Internships', 'We run a 3-month editorial internship every semester. Applications open in January and June at dailyhorizon.news/careers.', 'processing', 8, { extra: { faqCategory: 'Careers' } }),
  k('k13', 'document', 'Advertising Rate Card 2026.pdf', 'Rates for display ads, sponsored articles, newsletter placement and social packages.', 'indexed', 60 * 24 * 3, { fileType: 'PDF', fileSize: '1.2 MB', chunks: 18 }),
  k('k14', 'document', 'Editorial Guidelines.docx', 'Editorial standards, corrections policy and anonymous source guidelines.', 'indexed', 60 * 24 * 11, { fileType: 'DOCX', fileSize: '420 KB', chunks: 9 }),
  k('k15', 'document', 'Subscription Terms.txt', 'Terms of service for digital and print subscriptions.', 'failed', 60 * 5, { fileType: 'TXT', fileSize: '64 KB', error: 'Could not extract text. The file may be empty or encrypted.' }),
]

/* --------------------------- Older history --------------------------- */
const names = ['Shirin Akter', 'Kamal Uddin', 'Mitu Sarker', 'Arif Hossain', 'Ruma Das', 'Shakil Mahmud', 'Tania Rahman', 'Habib Khan', 'Mou Chowdhury', 'Sohel Rana']
const qa: [string, string, string[]][] = [
  ['Where can I read your investigation on the port project?', 'You can read it at dailyhorizon.news/investigations. Premium members also receive it in the weekly newsletter.', ['Premium Digital Subscription']],
  ['Do you have a mobile app?', 'Our mobile app is in development. For now, dailyhorizon.news is fully optimised for mobile.', ['About Daily Horizon']],
  ['How much is a banner ad on your homepage?', 'Homepage display ad rates are listed in our Advertising Rate Card. I can have our sales team send you the PDF.', ['Advertising Rate Card 2026.pdf']],
  ['I need to update my email address', 'You can update your email under Account → Profile. If you’re locked out, let us know and we’ll help.', ['FAQ: Cancel subscription']],
  ['What is your refund policy?', 'Subscriptions can be refunded within 7 days if unused. Duplicate charges are refunded in full after verification.', ['Refund Policy']],
  ['Can I get a corrections made to an article?', 'Please send the article link and details to corrections@dailyhorizon.news. Our editors review every request.', ['Editorial Guidelines.docx']],
]
const statuses: AutoLog['status'][] = ['auto', 'auto', 'auto', 'human', 'auto', 'pending', 'auto', 'escalated', 'auto', 'failed']
export const olderLogs: AutoLog[] = Array.from({ length: 28 }, (_, i) => {
  const [q, a, s] = qa[i % qa.length]
  const status = statuses[i % statuses.length]
  const channel = i % 3 === 0 ? 'messenger' : 'whatsapp'
  return {
    id: `h${i}`, customer: names[i % names.length], channel, incoming: q,
    reply: status === 'escalated' ? 'I’ve passed your request to our team. A human agent will reply shortly.' : status === 'failed' ? 'Message delivery failed: outside 24-hour messaging window.' : a,
    mode: (i % 4 === 1 ? 'manual' : 'automatic') as AutoLog['mode'], status, at: ago(60 * 3 + i * 170), sources: status === 'escalated' || status === 'failed' ? [] : s,
    confidence: status === 'escalated' ? 0.41 : 0.78 + ((i * 7) % 20) / 100,
  }
})
