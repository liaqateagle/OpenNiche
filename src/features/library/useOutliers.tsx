import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useAnalyticsOn, useFormat, useJob } from '../../app/hooks'
import { useKept } from '../../app/memory'
import { JobStatus } from '../../components/JobStatus'
import { Button, Info } from '../../components/ui'
import type { ExtraColumn } from '../../components/VideoTable'
import { outlier, viewsPerDay, viewsPerSubscriber } from '../../core/analytics'
import { backend, type Video } from '../../core/backend'
import type { VideoRow } from '../../core/filters'

/** The outlier finder: extra columns for a table, and the panel that loads the data. */
export function useOutliers(rows: readonly VideoRow[], selected: ReadonlySet<string>) {
  const { t } = useTranslation()
  const format = useFormat()
  const on = useAnalyticsOn()
  const [uploads, setUploads] = useKept<ReadonlyMap<string, Video[]>>('uploads', new Map())

  const load = useJob(async (channels: string[], options) => {
    const found = await backend.uploadsMany(channels, options)
    setUploads(new Map([...uploads, ...found.map((c) => [c.channelId, c.videos] as const)]))
  })

  const columns = useMemo((): ExtraColumn[] => {
    if (!on) return []
    const now = new Date()
    const compare = ({ video }: VideoRow) => {
      const others = uploads.get(video.channelId)
      return others ? outlier(video, others, now) : null
    }
    const extra: ExtraColumn[] = [
      {
        name: 'perDay',
        text: t('outliers.perDay'),
        value: ({ video }) => viewsPerDay(video, now),
        show: ({ video }) => format.compact(viewsPerDay(video, now)),
      },
      {
        name: 'perSubscriber',
        text: t('outliers.perSubscriber'),
        value: ({ video, channel }) => viewsPerSubscriber(video, channel),
        show: ({ video, channel }) => format.decimal(viewsPerSubscriber(video, channel)),
      },
    ]
    if (uploads.size === 0) return extra
    return [
      {
        name: 'multiplier',
        text: t('outliers.multiplier'),
        value: (row) => compare(row)?.multiplier ?? null,
        show: (row) => {
          if (!uploads.has(row.video.channelId)) return '–'
          const result = compare(row)
          if (!result) return <span className="text-muted">{t('outliers.none')}</span>
          return (
            <span
              title={t('outliers.sample', {
                usual: format.compact(result.usualViews),
                count: result.sample,
              })}
              className={result.multiplier >= 3 ? 'text-accent font-semibold' : ''}
            >
              {format.decimal(result.multiplier)}×
            </span>
          )
        },
      },
      ...extra,
    ]
  }, [on, uploads, t, format])

  const chosen = selected.size > 0 ? rows.filter(({ video }) => selected.has(video.id)) : rows
  const channels = [...new Set(chosen.map(({ video }) => video.channelId))].filter(
    (id) => !uploads.has(id),
  )
  const panel = on && rows.length > 0 && (
    <section className="border-line bg-surface flex flex-col items-start gap-3 rounded-lg border p-4">
      <h2 className="font-semibold">{t('outliers.title')}</h2>
      <p>{t('outliers.text')}</p>
      {channels.length > 0 && !load.isPending && (
        <>
          <p className="text-muted text-sm">
            {t('outliers.cost', { count: channels.length, units: channels.length * 2 + 1 })}
          </p>
          <Button look="secondary" onClick={() => load.mutate(channels.slice(0, 500))}>
            {t('outliers.run')}
          </Button>
        </>
      )}
      <JobStatus job={load} />
      <Info label={t('outliers.infoLabel')}>{t('outliers.info')}</Info>
    </section>
  )
  return { columns, panel }
}
