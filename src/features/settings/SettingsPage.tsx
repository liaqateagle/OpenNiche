import { useTranslation } from 'react-i18next'
import { useAppInfo, useSetTheme } from '../../app/queries'
import { ErrorState, Loading } from '../../components/states'
import { Card, PageTitle } from '../../components/ui'
import { themes, type Theme } from '../../core/backend'

const themeLabels = {
  system: 'settings.themeSystem',
  light: 'settings.themeLight',
  dark: 'settings.themeDark',
} as const satisfies Record<Theme, string>

export function SettingsPage({ theme }: { theme: Theme }) {
  const { t } = useTranslation()
  const setTheme = useSetTheme()
  return (
    <>
      <PageTitle>{t('nav.settings')}</PageTitle>
      <div className="flex max-w-2xl flex-col gap-5">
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
        <About />
      </div>
    </>
  )
}

function About() {
  const { t } = useTranslation()
  const info = useAppInfo()
  if (info.isPending) return <Loading />
  if (info.isError) return <ErrorState error={info.error} onRetry={() => void info.refetch()} />
  const rows = [
    [t('settings.version'), info.data.version],
    [t('settings.license'), t('settings.licenseText')],
    [t('settings.dataFolder'), info.data.dataFolder],
  ] as const
  return (
    <Card title={t('settings.about')}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="break-all select-text">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}
