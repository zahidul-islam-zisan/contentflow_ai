import { Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { ProtectedRoute, PublicOnlyRoute } from '@/components/auth/RouteGuards'
import Login from '@/pages/Login'
import Overview from '@/pages/Overview'
import Studio from '@/pages/Studio'
import Content from '@/pages/Content'
import ContentDetailPage from '@/pages/ContentDetail'
import CalendarPage from '@/pages/Calendar'
import Media from '@/pages/Media'
import Accounts from '@/pages/Accounts'
import Queue from '@/pages/Queue'
import Published from '@/pages/Published'
import Analytics from '@/pages/Analytics'
import SettingsPage from '@/pages/Settings'
import Help from '@/pages/Help'
import Websites from '@/pages/Websites'
import AutomationOverview from '@/pages/AutomationOverview'
import ChannelAutomation from '@/pages/ChannelAutomation'
import Inbox from '@/pages/Inbox'
import Knowledge from '@/pages/Knowledge'
import AutomationHistory from '@/pages/AutomationHistory'
import MessageAnalytics from '@/pages/MessageAnalytics'
import { EmptyState, Button } from '@/components/ui/primitives'
import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'

export default function App() {
  return (
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<Login />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
        <Route index element={<Overview />} />
        <Route path="studio" element={<Studio />} />
        <Route path="content" element={<Content />} />
        <Route path="content/:id" element={<ContentDetailPage />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="media" element={<Media />} />
        <Route path="accounts" element={<Accounts />} />
        <Route path="queue" element={<Queue />} />
        <Route path="published" element={<Published />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="analytics/messages" element={<MessageAnalytics />} />
        <Route path="websites" element={<Websites />} />
        <Route path="automation" element={<AutomationOverview />} />
        <Route path="automation/whatsapp" element={<ChannelAutomation channel="whatsapp" />} />
        <Route path="automation/messenger" element={<ChannelAutomation channel="messenger" />} />
        <Route path="automation/history" element={<AutomationHistory />} />
        <Route path="inbox" element={<Inbox />} />
        <Route path="knowledge" element={<Knowledge />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="help" element={<Help />} />
        <Route path="*" element={<EmptyState icon={Compass} title="Page not found" text="The page you’re looking for doesn’t exist or has moved." action={<Link to="/"><Button variant="primary">Back to overview</Button></Link>} />} />
        </Route>
      </Route>
    </Routes>
  )
}
