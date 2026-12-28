import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router'
import { ErrorState, Loading } from '../components/states'
import { ChannelPage } from '../features/channels/ChannelPage'
import { ChannelsPage } from '../features/channels/ChannelsPage'
import { HelpPage } from '../features/help/HelpPage'
import { HomePage } from '../features/home/HomePage'
import { LibraryPage } from '../features/library/LibraryPage'
import { NichePage } from '../features/niches/NichePage'
import { NichesPage } from '../features/niches/NichesPage'
import { ResearchPage } from '../features/niches/ResearchPage'
import { OnboardingPage } from '../features/onboarding/OnboardingPage'
import { DraftPage } from '../features/planner/DraftPage'
import { PlannerPage } from '../features/planner/PlannerPage'
import { SettingsPage } from '../features/settings/SettingsPage'
import { ToolsPage } from '../features/tools/ToolsPage'
import { TopicPage } from '../features/topics/TopicPage'
import { TopicsPage } from '../features/topics/TopicsPage'
import './i18n'
import { Layout } from './Layout'
import { useSettings } from './queries'
import { useTheme } from './theme'

export function App() {
  const [client] = useState(
    () =>
      new QueryClient({
        // Commands run on this computer, so repeating them or waiting for internet is no help.
        defaultOptions: {
          queries: { retry: false, networkMode: 'always', refetchOnWindowFocus: false },
          mutations: { networkMode: 'always' },
        },
      }),
  )
  return (
    <QueryClientProvider client={client}>
      <Screens />
    </QueryClientProvider>
  )
}

function Screens() {
  const settings = useSettings()
  useTheme(settings.data?.theme ?? 'system')

  if (settings.isPending) return <Loading />
  if (settings.isError) {
    return (
      <main className="mx-auto max-w-xl p-10">
        <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
      </main>
    )
  }
  if (settings.data.onboarding === 'pending') return <OnboardingPage settings={settings.data} />
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="niches" element={<NichesPage />} />
          <Route path="niches/:id" element={<NichePage />} />
          <Route path="niches/research/:id" element={<ResearchPage />} />
          <Route path="topics/:tab?" element={<TopicsPage />} />
          <Route path="topics/topic/:id" element={<TopicPage />} />
          <Route path="library/:tab?" element={<LibraryPage />} />
          <Route path="channels" element={<ChannelsPage />} />
          {(['following', 'alerts', 'compare', 'partners'] as const).map((tab) => (
            <Route key={tab} path={`channels/${tab}`} element={<ChannelsPage />} />
          ))}
          <Route path="channels/:id" element={<ChannelPage />} />
          <Route path="planner/:tab?" element={<PlannerPage />} />
          <Route path="planner/draft/:id" element={<DraftPage />} />
          <Route path="tools" element={<ToolsPage />} />
          <Route path="help" element={<HelpPage />} />
          <Route path="settings/:tab?" element={<SettingsPage settings={settings.data} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
