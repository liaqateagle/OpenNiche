import { CheckCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useFormat, useKnownRows, useRecords } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/states'
import { Button, Tag } from '../../components/ui'
import { Evidence } from '../../components/VideoTable'
import { records } from '../../core/records'

export function AlertsTab() {
  const { t } = useTranslation()
  const format = useFormat()
  const alerts = useRecords('alerts')
  const list = (alerts.data ?? []).slice(0, 200)
  const { rows } = useKnownRows([...new Set(list.map((alert) => alert.video_id))])
  const read = useAction((ids: number[]) =>
    records.save(
      'alerts',
      ids.map((id) => ({ id, fields: { is_read: 1 } })),
    ),
  )
  if (alerts.isPending) return <Loading />
  if (alerts.isError) {
    return <ErrorState error={alerts.error} onRetry={() => void alerts.refetch()} />
  }
  if (list.length === 0) {
    return (
      <EmptyState
        section="channel"
        title={t('channels.alertsTitle')}
        text={t('channels.alertsEmpty')}
      />
    )
  }
  const unread = alerts.data.filter((alert) => !alert.is_read).map((alert) => alert.id)
  return (
    <div className="flex flex-col items-start gap-5">
      <p className="text-muted text-sm">{t('channels.alertsNote')}</p>
      <Button
        look="secondary"
        size="small"
        icon={CheckCheck}
        disabled={unread.length === 0 || read.isPending}
        onClick={() => read.mutate(unread)}
      >
        {t('channels.markAll')}
      </Button>
      {read.isError && <ErrorText error={read.error} />}
      <ul className="flex w-full flex-col gap-4">
        {list.map((alert) => (
          <li key={alert.id} className="border-line bg-surface shadow-lift rounded-2xl border p-5">
            <p className="mb-3 flex items-center gap-3">
              {!alert.is_read && <Tag>{t('channels.unread')}</Tag>}
              <span className="font-medium">
                {t(`channels.alert.${alert.kind}`, { query: alert.search_query })}
              </span>
              <span className="text-muted text-sm">{format.date(alert.fetched_at)}</span>
            </p>
            {alert.old_title && (
              <p className="text-muted mb-2">{t('channels.was', { title: alert.old_title })}</p>
            )}
            <Evidence ids={[alert.video_id]} rows={rows} />
          </li>
        ))}
      </ul>
    </div>
  )
}
