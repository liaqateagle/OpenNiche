import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAction, useQuota } from '../../app/queries'
import { ErrorState, ErrorText, Loading, SuccessText } from '../../components/states'
import { Button, Card, More, TextField } from '../../components/ui'
import { backend, type Settings } from '../../core/backend'

export function QuotaSettings({ settings }: { settings: Settings }) {
  const { t } = useTranslation()
  return (
    <>
      <Card
        title={t('settings.quota')}
        intro={t('settings.quotaIntro')}
        hint={t('settings.quotaNote')}
      >
        <Usage />
        <div className="mt-5">
          <More label={t('settings.limits')}>
            <p className="text-muted mb-4">{t('settings.limitsNote')}</p>
            <Limits settings={settings} />
          </More>
        </div>
      </Card>
    </>
  )
}

function Usage() {
  const { t, i18n } = useTranslation()
  const quota = useQuota()
  if (quota.isPending) return <Loading />
  if (quota.isError) return <ErrorState error={quota.error} onRetry={() => void quota.refetch()} />
  const number = new Intl.NumberFormat(i18n.language)
  const { searches, searchLimit, units, unitLimit } = quota.data
  const rows = [
    [t('settings.searches'), searches, searchLimit],
    [t('settings.units'), units, unitLimit],
  ] as const
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
      {rows.map(([label, used, limit]) => (
        <div key={label} className="contents">
          <dt className="text-muted">{label}</dt>
          <dd className="tabular-nums">
            {t('settings.ofLimit', { used: number.format(used), limit: number.format(limit) })}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Limits({ settings }: { settings: Settings }) {
  const { t } = useTranslation()
  const [searches, setSearches] = useState(settings.search_limit)
  const [units, setUnits] = useState(settings.unit_limit)
  const save = useAction(async () => {
    await backend.setSetting('search_limit', String(Number(searches)))
    await backend.setSetting('unit_limit', String(Number(units)))
  })
  return (
    <form
      className="flex flex-col gap-4"
      onChange={() => save.reset()}
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <div className="grid grid-cols-2 gap-4">
        <TextField
          type="number"
          required
          min={0}
          max={100}
          label={t('settings.searchLimit')}
          value={searches}
          onChange={(event) => setSearches(event.target.value)}
        />
        <TextField
          type="number"
          required
          min={1}
          max={10000}
          label={t('settings.unitLimit')}
          value={units}
          onChange={(event) => setUnits(event.target.value)}
        />
      </div>
      {save.isError && <ErrorText error={save.error} />}
      {save.isSuccess && <SuccessText>{t('settings.saved')}</SuccessText>}
      <Button type="submit" className="self-start" disabled={save.isPending}>
        {t('settings.save')}
      </Button>
    </form>
  )
}
