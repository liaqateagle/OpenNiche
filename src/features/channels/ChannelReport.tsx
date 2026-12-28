import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFormat } from '../../app/hooks'
import { Sparkline } from '../../components/Sparkline'
import { Card, List, More } from '../../components/ui'
import { channelReport, warnings } from '../../core/analytics'
import { backend, type Video } from '../../core/backend'

export function ChannelReport({ id, videos }: { id: string; videos: Video[] }) {
  const { t, i18n } = useTranslation()
  const format = useFormat()
  const [now] = useState(() => new Date())
  const history = useQuery({ queryKey: ['history', id], queryFn: () => backend.history(id) }).data
  const report = channelReport(videos, now)
  const found = warnings(videos)
  const none = t('report.none')
  const dayName = (day: number) =>
    // 4 January 2026 is a Sunday.
    new Intl.DateTimeFormat(i18n.language, { weekday: 'long' }).format(new Date(2026, 0, 4 + day))

  const chart = (name: string, values: number[]) =>
    values.length >= 2 && (
      <Sparkline
        values={values}
        label={t('report.chart', {
          name,
          first: format.compact(values[0]),
          last: format.compact(values.at(-1)),
        })}
      />
    )
  const subscribers = (history ?? []).flatMap((moment) => moment.subscribers ?? [])
  const views = (history ?? []).flatMap((moment) => moment.views ?? [])

  return (
    <Card title={t('report.title')} intro={t('report.intro')}>
      <div className="flex flex-col gap-5">
        <dl className="flex flex-wrap gap-x-10 gap-y-3">
          {(
            [
              [
                t('report.usual'),
                report.usualViews === null ? none : format.compact(report.usualViews),
              ],
              [
                t('report.perWeek'),
                report.uploadsPerWeek === null ? none : format.decimal(report.uploadsPerWeek),
              ],
              [
                t('report.trend'),
                report.trend === null ? none : `${format.decimal(report.trend)}×`,
              ],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted text-sm">{label}</dt>
              <dd className="font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <div>
          <h3 className="mb-2 font-medium">{t('report.best')}</h3>
          {report.bestDays.length === 0 ? (
            <p className="text-muted">{none}</p>
          ) : (
            <List
              items={report.bestDays.map(({ day, multiplier, sample }) =>
                t('report.bestDay', {
                  day: dayName(day),
                  value: format.decimal(multiplier),
                  count: sample,
                }),
              )}
            />
          )}
        </div>
        {report.breakouts.length > 0 && (
          <div>
            <h3 className="mb-2 font-medium">{t('report.breakouts')}</h3>
            <List
              items={report.breakouts.map(
                ({ video, outlier }) => `${format.decimal(outlier.multiplier)}× ${video.title}`,
              )}
            />
          </div>
        )}
        <div>
          <h3 className="mb-2 font-medium">{t('report.history')}</h3>
          {subscribers.length < 2 && views.length < 2 ? (
            <p className="text-muted">{t('report.historyNone')}</p>
          ) : (
            <div className="flex flex-wrap gap-8">
              {chart(t('channels.subscribers'), subscribers)}
              {chart(t('channels.views'), views)}
            </div>
          )}
        </div>
        {found.length > 0 && (
          <div>
            <h3 className="mb-2 font-medium">{t('report.warnings')}</h3>
            <List items={found.map((name) => t(`report.warning.${name}`))} />
            <p className="text-muted mt-2 text-sm">{t('report.warningNote')}</p>
          </div>
        )}
        <More label={t('report.how')}>
          <p className="text-muted">{t('report.info')}</p>
        </More>
      </div>
    </Card>
  )
}
