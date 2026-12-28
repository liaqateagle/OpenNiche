import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAction } from '../../app/queries'
import { ErrorText, SuccessText } from '../../components/states'
import { Button, Card, List, Select, TextField } from '../../components/ui'
import { backend, type Settings } from '../../core/backend'

export function ResearchSettings({ settings }: { settings: Settings }) {
  const { t } = useTranslation()
  const [values, setValues] = useState({
    region: settings.region,
    content_language: settings.content_language,
    search_days: settings.search_days,
    search_length: settings.search_length as string,
    search_pages: settings.search_pages,
  })
  const save = useAction(async () => {
    const clean = {
      ...values,
      region: values.region.trim().toUpperCase(),
      content_language: values.content_language.trim(),
    }
    for (const [name, value] of Object.entries(clean)) await backend.setSetting(name, value)
  })
  const change = (part: Partial<typeof values>) => {
    save.reset()
    setValues({ ...values, ...part })
  }
  return (
    <>
      <Card title={t('research.title')}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            save.mutate()
          }}
        >
          <div className="grid grid-cols-2 gap-4">
            <TextField
              label={t('library.region')}
              pattern="[A-Za-z]{2}"
              maxLength={2}
              value={values.region}
              onChange={(event) => change({ region: event.target.value })}
            />
            <TextField
              label={t('library.language')}
              pattern="[A-Za-z\-]{2,10}"
              maxLength={10}
              value={values.content_language}
              onChange={(event) => change({ content_language: event.target.value })}
            />
            <Select
              label={t('library.published')}
              value={values.search_days}
              onChange={(event) => change({ search_days: event.target.value })}
              options={[
                ['0', t('library.anyTime')],
                ...(['1', '7', '30', '90', '365'] as const).map(
                  (days) => [days, t(`library.days.${days}`)] as const,
                ),
              ]}
            />
            <Select
              label={t('library.length')}
              value={values.search_length}
              onChange={(event) => change({ search_length: event.target.value })}
              options={(['any', 'short', 'medium', 'long'] as const).map((name) => [
                name,
                t(`library.${name}`),
              ])}
            />
            <Select
              label={t('library.pages')}
              value={values.search_pages}
              onChange={(event) => change({ search_pages: event.target.value })}
              options={['1', '2', '3', '4', '5'].map((pages) => [pages, pages])}
            />
          </div>
          {save.isError && <ErrorText error={save.error} />}
          {save.isSuccess && <SuccessText>{t('settings.saved')}</SuccessText>}
          <Button type="submit" className="self-start" disabled={save.isPending}>
            {t('settings.save')}
          </Button>
        </form>
      </Card>
      <Analytics on={settings.analytics === 'on'} />
    </>
  )
}

function Analytics({ on }: { on: boolean }) {
  const { t } = useTranslation()
  const change = useAction((value: 'on' | 'off') => backend.setSetting('analytics', value))
  return (
    <Card title={t('research.analytics')}>
      <div className="flex flex-col items-start gap-4">
        <p>{t('research.analyticsText')}</p>
        <List items={[t('research.notice1'), t('research.notice2'), t('research.notice3')]} />
        {on && <p className="font-medium">{t('research.isOn')}</p>}
        {change.isError && <ErrorText error={change.error} />}
        <Button
          look="secondary"
          disabled={change.isPending}
          onClick={() => change.mutate(on ? 'off' : 'on')}
        >
          {t(on ? 'research.off' : 'research.on')}
        </Button>
      </div>
    </Card>
  )
}
