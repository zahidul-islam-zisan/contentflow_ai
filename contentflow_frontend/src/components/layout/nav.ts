import { BarChart3, BookOpen, Bot, CalendarDays, FileText, Globe, HelpCircle, History, Image, Inbox, LayoutDashboard, LineChart, MessageCircle, MessagesSquare, Send, Settings, Share2, Sparkles, CheckCheck, type LucideIcon } from 'lucide-react'

export interface NavItem { to: string; label: string; icon: LucideIcon; title: string; crumb?: string }
export const navGroups: { label: string; items: NavItem[] }[] = [
  { label: 'Content', items: [
    { to: '/', label: 'Overview', icon: LayoutDashboard, title: 'Overview' },
    { to: '/studio', label: 'AI Content Studio', icon: Sparkles, title: 'AI Content Studio', crumb: 'Content' },
    { to: '/content', label: 'My Content', icon: FileText, title: 'My Content', crumb: 'Content' },
    { to: '/calendar', label: 'Content Calendar', icon: CalendarDays, title: 'Content Calendar', crumb: 'Content' },
    { to: '/media', label: 'Media Library', icon: Image, title: 'Media Library', crumb: 'Content' },
  ] },
  { label: 'Publishing', items: [
    { to: '/accounts', label: 'Social Accounts', icon: Share2, title: 'Social Accounts', crumb: 'Publishing' },
    { to: '/websites', label: 'Website Integration', icon: Globe, title: 'Website Integration', crumb: 'Publishing' },
    { to: '/queue', label: 'Publishing Queue', icon: Send, title: 'Publishing Queue', crumb: 'Publishing' },
    { to: '/published', label: 'Published Posts', icon: CheckCheck, title: 'Published Posts', crumb: 'Publishing' },
  ] },
  { label: 'AI Automation', items: [
    { to: '/automation', label: 'Automation Overview', icon: Bot, title: 'Automation Overview', crumb: 'AI Automation' },
    { to: '/inbox', label: 'Social Inbox', icon: Inbox, title: 'Social Inbox', crumb: 'AI Automation' },
    { to: '/automation/whatsapp', label: 'WhatsApp Automation', icon: MessageCircle, title: 'WhatsApp Automation', crumb: 'AI Automation' },
    { to: '/automation/messenger', label: 'Facebook Messenger', icon: MessagesSquare, title: 'Facebook Messenger', crumb: 'AI Automation' },
    { to: '/knowledge', label: 'Knowledge Base', icon: BookOpen, title: 'Knowledge Base', crumb: 'AI Automation' },
    { to: '/automation/history', label: 'Automation History', icon: History, title: 'Automation History', crumb: 'AI Automation' },
  ] },
  { label: 'Insights', items: [
    { to: '/analytics', label: 'Publishing Analytics', icon: BarChart3, title: 'Publishing Analytics', crumb: 'Insights' },
    { to: '/analytics/messages', label: 'Message Analytics', icon: LineChart, title: 'Message Analytics', crumb: 'Insights' },
  ] },
  { label: 'System', items: [
    { to: '/settings', label: 'Settings', icon: Settings, title: 'Settings', crumb: 'System' },
    { to: '/help', label: 'Help & Support', icon: HelpCircle, title: 'Help & Support', crumb: 'System' },
  ] },
]
export const allNav = navGroups.flatMap((g) => g.items)
