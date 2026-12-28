import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router'
import { ErrorState, Loading } from '../components/states'
import { HomePage } from '../features/home/HomePage'
import { OnboardingPage } from '../features/onboarding/OnboardingPage'
import { SettingsPage } from '../features/settings/SettingsPage'
import { UpcomingPage } from '../features/upcoming/UpcomingPage'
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
          <Route path="niches" element={<UpcomingPage page="niches" />} />
          <Route path="topics" element={<UpcomingPage page="topics" />} />
          <Route path="library" element={<UpcomingPage page="library" />} />
          <Route path="channels" element={<UpcomingPage page="channels" />} />
          <Route path="planner" element={<UpcomingPage page="planner" />} />
          <Route path="settings/:tab?" element={<SettingsPage settings={settings.data} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
