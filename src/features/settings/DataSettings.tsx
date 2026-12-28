import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { forgetAll } from '../../app/memory'
import { useAction, useAppInfo } from '../../app/queries'
import { ConfirmButton } from '../../components/ConfirmButton'
import { ErrorState, ErrorText, Loading, SuccessText } from '../../components/states'
import { Button, Card } from '../../components/ui'
import { backend } from '../../core/backend'

export function DataSettings() {
  const { t } = useTranslation()
  const backup = useAction(backend.backup)
  const restore = useAction(async () => {
    const done = await backend.restore()
    if (done) forgetAll()
    return done
  })
  const clear = useAction(backend.clearYoutube)
  const erase = useAction(async () => {
    await backend.erase()
    forgetAll()
  })
  const busy = [backup, restore, clear, erase].some((action) => action.isPending)
  return (
    <>
      <Card title={t('data.storage')}>
        <p className="text-muted mb-3">{t('data.storageNote')}</p>
        <Storage />
      </Card>
      <Card title={t('data.backup')}>
        <Row note={t('data.backupNote')} action={backup} done={backup.data && t('data.backupDone')}>
          <Button look="secondary" disabled={busy} onClick={() => backup.mutate()}>
            {t('data.backup')}
          </Button>
        </Row>
      </Card>
      <Card title={t('data.restore')}>
        <Row
          note={t('data.restoreNote')}
          action={restore}
          done={restore.data && t('data.restoreDone')}
        >
          <ConfirmButton
            label={t('data.restore')}
            question={t('data.restoreAsk')}
            disabled={busy}
            onConfirm={() => restore.mutate()}
          />
        </Row>
      </Card>
      <Card title={t('data.clear')}>
        <Row
          note={t('data.clearNote')}
          action={clear}
          done={clear.isSuccess && t('data.clearDone')}
        >
          <ConfirmButton
            label={t('data.clear')}
            question={t('data.clearAsk')}
            disabled={busy}
            onConfirm={() => clear.mutate()}
          />
        </Row>
      </Card>
      <Card title={t('data.erase')}>
        <Row note={t('data.eraseNote')} action={erase}>
          <ConfirmButton
            danger
            label={t('data.erase')}
            question={t('data.eraseAsk')}
            disabled={busy}
            onConfirm={() => erase.mutate()}
          />
        </Row>
      </Card>
    </>
  )
}

function Row({
  note,
  action,
  done,
  children,
}: {
  note: string
  action: { isError: boolean; isPending: boolean; error: unknown }
  done?: string | false | undefined
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-muted">{note}</p>
      {children}
      {action.isPending && <p role="status">{t('data.working')}</p>}
      {action.isError && <ErrorText error={action.error} />}
      {done && <SuccessText>{done}</SuccessText>}
    </div>
  )
}

function Storage() {
  const { t, i18n } = useTranslation()
  const info = useAppInfo()
  if (info.isPending) return <Loading />
  if (info.isError) return <ErrorState error={info.error} onRetry={() => void info.refetch()} />
  const size = new Intl.NumberFormat(i18n.language, {
    style: 'unit',
    unit: 'megabyte',
    maximumFractionDigits: 1,
  }).format(info.data.dataBytes / 1_000_000)
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
      <dt className="text-muted">{t('settings.dataFolder')}</dt>
      <dd className="break-all select-text">{info.data.dataFolder}</dd>
      <dt className="text-muted">{t('settings.dataSize')}</dt>
      <dd>{size}</dd>
    </dl>
  )
}
