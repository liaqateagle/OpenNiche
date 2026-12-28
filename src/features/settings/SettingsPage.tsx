import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, NavLink, useParams } from 'react-router'
import { useAppInfo, useConnections, useSetTheme } from '../../app/queries'
import { ErrorState, Loading } from '../../components/states'
import { Card, ExternalLink, PageTitle } from '../../components/ui'
import { modelOf, themes, type Connections, type Settings, type Theme } from '../../core/backend'
import { AiConnect } from '../connect/AiConnect'
import { YoutubeConnect } from '../connect/YoutubeConnect'
import { AiLimits } from './AiLimits'
import { AiTest } from './AiTest'
import { DataSettings } from './DataSettings'
import { QuotaSettings } from './QuotaSettings'

const tabs = ['youtube', 'ai', 'data', 'app', 'about'] as const

export function SettingsPage({ settings }: { settings: Settings }) {
  const { t } = useTranslation()
  const params = useParams()
  const tab = tabs.find((name) => name === params.tab)
  if (!tab) return <Navigate to="/settings/youtube" replace />
  return (
    <>
      <PageTitle>{t('nav.settings')}</PageTitle>
      <nav aria-label={t('settings.tabs.label')} className="border-line mb-6 flex gap-1 border-b">
        {tabs.map((name) => (
          <NavLink
            key={name}
            to={`/settings/${name}`}
            className="text-muted hover:text-ink aria-[current=page]:border-accent aria-[current=page]:text-ink -mb-px border-b-2 border-transparent px-3.5 py-2 aria-[current=page]:font-medium"
          >
            {t(`settings.tabs.${name}`)}
          </NavLink>
        ))}
      </nav>
      <div className="flex max-w-2xl flex-col gap-5">
        {tab === 'youtube' && (
          <>
            <Card title={t('key.youtubeTitle')}>
              <WithConnections>{(data) => <YoutubeConnect connections={data} />}</WithConnections>
            </Card>
            <QuotaSettings settings={settings} />
          </>
        )}
        {tab === 'ai' && (
          <>
            <Card title={t('ai.title')}>
              <WithConnections>
                {(data) => <AiConnect connections={data} settings={settings} />}
              </WithConnections>
            </Card>
            {modelOf(settings, settings.ai_provider) && (
              <AiTest
                key={settings.ai_provider + modelOf(settings, settings.ai_provider)}
                provider={settings.ai_provider}
              />
            )}
            <AiLimits settings={settings} />
          </>
        )}
        {tab === 'data' && <DataSettings />}
        {tab === 'app' && <ThemeSettings theme={settings.theme} />}
        {tab === 'about' && <About />}
      </div>
    </>
  )
}

function WithConnections({ children }: { children: (data: Connections) => ReactNode }) {
  const connections = useConnections()
  if (connections.isPending) return <Loading />
  if (connections.isError) {
    return <ErrorState error={connections.error} onRetry={() => void connections.refetch()} />
  }
  return children(connections.data)
}

const themeLabels = {
  system: 'settings.themeSystem',
  light: 'settings.themeLight',
  dark: 'settings.themeDark',
} as const satisfies Record<Theme, string>

function ThemeSettings({ theme }: { theme: Theme }) {
  const { t } = useTranslation()
  const setTheme = useSetTheme()
  return (
    <Card title={t('settings.theme')}>
      <div role="radiogroup" aria-label={t('settings.theme')} className="flex flex-wrap gap-3">
        {themes.map((option) => (
          <label
            key={option}
            className="border-line hover:bg-hover has-checked:border-accent has-checked:bg-selected flex cursor-pointer items-center gap-2.5 rounded-md border px-4 py-2"
          >
            <input
              type="radio"
              name="theme"
              className="accent-accent"
              checked={theme === option}
              onChange={() => setTheme.mutate(option)}
            />
            {t(themeLabels[option])}
          </label>
        ))}
      </div>
      {setTheme.isError && (
        <p role="alert" className="text-danger mt-3">
          {t('settings.saveFailed')}
        </p>
      )}
    </Card>
  )
}

function About() {
  const { t } = useTranslation()
  const info = useAppInfo()
  if (info.isPending) return <Loading />
  if (info.isError) return <ErrorState error={info.error} onRetry={() => void info.refetch()} />
  return (
    <Card title="OpenNiche">
      <div className="flex flex-col gap-3">
        <p>
          {t('settings.version')} {info.data.version}
        </p>
        <p>{t('settings.licenseText')}</p>
        <p>{t('settings.independent')}</p>
        <p className="flex flex-wrap gap-5">
          <ExternalLink to="youtube_terms">{t('onboarding.youtubeTerms')}</ExternalLink>
          <ExternalLink to="google_privacy">{t('onboarding.googlePrivacy')}</ExternalLink>
        </p>
      </div>
    </Card>
  )
}
