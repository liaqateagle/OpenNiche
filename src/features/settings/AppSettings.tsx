import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAction, useAppInfo } from '../../app/queries'
import { ErrorText, SuccessText } from '../../components/states'
import { Button, Card, Checkbox, TextField } from '../../components/ui'
import { backend, type Settings } from '../../core/backend'

export function AppSettings({ settings }: { settings: Settings }) {
  return (
    <>
      <Notifications settings={settings} />
      <Assistant on={settings.mcp === 'on'} />
    </>
  )
}

function Notifications({ settings }: { settings: Settings }) {
  const { t } = useTranslation()
  const [on, setOn] = useState(settings.notifications === 'on')
  const [from, setFrom] = useState(settings.quiet_from)
  const [to, setTo] = useState(settings.quiet_to)
  const save = useAction(async () => {
    await backend.setSetting('notifications', on ? 'on' : 'off')
    await backend.setSetting('quiet_from', String(Number(from)))
    await backend.setSetting('quiet_to', String(Number(to)))
  })
  return (
    <Card title={t('appSettings.notifications')}>
      <form
        className="flex flex-col gap-4"
        onChange={() => save.reset()}
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <Checkbox
          label={t('appSettings.notificationsOn')}
          checked={on}
          onChange={(event) => setOn(event.target.checked)}
        />
        <div className="grid grid-cols-2 gap-4">
          <TextField
            type="number"
            required
            min={0}
            max={23}
            label={t('appSettings.quietFrom')}
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
          <TextField
            type="number"
            required
            min={0}
            max={23}
            label={t('appSettings.quietTo')}
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </div>
        {save.isError && <ErrorText error={save.error} />}
        {save.isSuccess && <SuccessText>{t('settings.saved')}</SuccessText>}
        <Button type="submit" className="self-start" disabled={save.isPending}>
          {t('settings.save')}
        </Button>
      </form>
    </Card>
  )
}

function Assistant({ on }: { on: boolean }) {
  const { t } = useTranslation()
  const program = useAppInfo().data?.program
  const change = useAction((value: 'on' | 'off') => backend.setSetting('mcp', value))
  const setup = { mcpServers: { openniche: { command: program, args: ['--mcp'] } } }
  return (
    <Card title={t('appSettings.mcp')}>
      <div className="flex flex-col gap-4">
        <p>{t('appSettings.mcpText')}</p>
        <Checkbox
          label={t('appSettings.mcpOn')}
          checked={on}
          onChange={(event) => change.mutate(event.target.checked ? 'on' : 'off')}
        />
        {change.isError && <ErrorText error={change.error} />}
        {on && program && (
          <>
            <p>{t('appSettings.mcpSetup')}</p>
            <pre className="border-line bg-page overflow-x-auto rounded-md border p-3 text-sm select-text">
              {JSON.stringify(setup, null, 2)}
            </pre>
          </>
        )}
      </div>
    </Card>
  )
}
