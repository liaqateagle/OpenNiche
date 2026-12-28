import { TrendingUp } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useAnalyticsOn, useFormat, useJob } from '../../app/hooks'
import { useKept } from '../../app/memory'
import { JobStatus } from '../../components/JobStatus'
import { Button, More } from '../../components/ui'
import type { ExtraColumn } from '../../components/VideoTable'
import { outlier, viewsPerDay, viewsPerSubscriber } from '../../core/analytics'
import { backend, type Video } from '../../core/backend'
import type { VideoRow } from '../../core/filters'

/** Finds videos that did better than usual for their channel. */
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
        card: (row) => {
          if (!uploads.has(row.video.channelId)) return null
          const result = compare(row)
          if (!result) return <Note>{t('outliers.none')}</Note>
          const { multiplier } = result
          const strong = multiplier >= 2
          return (
            <Note strong={strong}>
              {t(
                strong
                  ? 'outliers.cardMore'
                  : multiplier >= 0.7
                    ? 'outliers.cardUsual'
                    : 'outliers.cardLess',
                { value: format.decimal(multiplier) },
              )}
            </Note>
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
  if (rows.length === 0) return { columns, panel: null }
  if (!on) {
    return {
      columns,
      panel: (
        <p className="text-muted text-sm">
          {t('outliers.offer')}{' '}
          <Link
            to="/settings/research"
            className="text-accent font-medium underline underline-offset-3"
          >
            {t('outliers.offerLink')}
          </Link>
        </p>
      ),
    }
  }
  const panel = (
    <section className="bg-idea text-on-idea flex flex-wrap items-center gap-4 rounded-2xl p-5">
      <TrendingUp aria-hidden className="size-8 shrink-0" />
      <div className="min-w-60 flex-1">
        <h2 className="text-lg font-semibold">{t('outliers.title')}</h2>
        <p>{channels.length > 0 || load.isPending ? t('outliers.text') : t('outliers.done')}</p>
        <More label={t('outliers.infoLabel')}>
          <p className="text-sm">
            {t('outliers.info')}{' '}
            {channels.length > 0 &&
              t('outliers.cost', { count: channels.length, units: channels.length * 2 + 1 })}
          </p>
        </More>
      </div>
      {channels.length > 0 && !load.isPending && (
        <Button look="secondary" onClick={() => load.mutate(channels.slice(0, 500))}>
          {t('outliers.run')}
        </Button>
      )}
      <JobStatus job={load} />
    </section>
  )
  return { columns, panel }
}

function Note({ strong = false, children }: { strong?: boolean; children: string }) {
  return (
    <span
      className={`inline-block rounded-lg px-2 py-0.5 text-sm ${
        strong ? 'bg-idea text-on-idea font-semibold' : 'bg-hover text-muted'
      }`}
    >
      {children}
    </span>
  )
}
