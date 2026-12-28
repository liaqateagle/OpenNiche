import { ArrowDown, ArrowUp, ExternalLink } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useFormat } from '../app/hooks'
import { useAction } from '../app/queries'
import { backend, type Video } from '../core/backend'
import type { VideoRow } from '../core/filters'
import { ErrorText } from './states'
import { Button } from './ui'

/** An additional column with a number, such as an estimate. */
export interface ExtraColumn {
  name: string
  text: string
  value: (row: VideoRow) => number | null
  show: (row: VideoRow) => ReactNode
  /** What a card shows, in plain words. */
  card?: (row: VideoRow) => ReactNode
  sortable?: boolean
}

const PAGE = 50
type Standard = 'views' | 'published' | 'length' | 'subscribers'

const standard: Record<Standard, (row: VideoRow) => number | null> = {
  views: ({ video }) => video.views,
  published: ({ video }) => (video.publishedAt ? Date.parse(video.publishedAt) : null),
  length: ({ video }) => video.durationSeconds,
  subscribers: ({ channel }) => channel?.subscribers ?? null,
}

export function VideoTable({
  rows,
  selected,
  onSelect,
  extra = [],
}: {
  rows: readonly VideoRow[]
  selected?: ReadonlySet<string>
  onSelect?: (ids: Set<string>) => void
  extra?: readonly ExtraColumn[]
}) {
  const { t } = useTranslation()
  const format = useFormat()
  const [sort, setSort] = useState<{ by: string; down: boolean } | null>(null)
  const [shown, setShown] = useState(PAGE)

  const value =
    sort &&
    (standard[sort.by as Standard] ?? extra.find((column) => column.name === sort.by)?.value)
  const sorted = value
    ? [...rows].sort((a, b) => {
        const [first, second] = [value(a), value(b)]
        // Unknown numbers go last in both directions.
        if (first === null || second === null) return first === second ? 0 : first === null ? 1 : -1
        return sort.down ? second - first : first - second
      })
    : rows

  const heading = (name: string, text: string) => (
    <th
      key={name}
      scope="col"
      aria-sort={sort?.by === name ? (sort.down ? 'descending' : 'ascending') : 'none'}
      className="px-2 py-2 text-end font-medium"
    >
      <button
        type="button"
        className="hover:text-ink inline-flex items-center gap-1"
        onClick={() => setSort({ by: name, down: sort?.by === name ? !sort.down : true })}
      >
        {text}
        {sort?.by === name &&
          (sort.down ? (
            <ArrowDown aria-hidden className="size-3.5" />
          ) : (
            <ArrowUp aria-hidden className="size-3.5" />
          ))}
      </button>
    </th>
  )
  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(selected)
    for (const id of ids)
      if (on) next.add(id)
      else next.delete(id)
    onSelect?.(next)
  }
  const allIds = rows.map(({ video }) => video.id)

  return (
    <div>
      <div className="border-line bg-surface shadow-lift overflow-x-auto rounded-2xl border px-3">
        <table className="w-full border-collapse text-sm">
          <thead className="text-muted border-line border-b">
            <tr>
              {onSelect && (
                <th className="w-8 px-2">
                  <input
                    type="checkbox"
                    aria-label={t('video.selectAll')}
                    className="accent-accent"
                    checked={allIds.length > 0 && allIds.every((id) => selected?.has(id))}
                    onChange={(event) => toggle(allIds, event.target.checked)}
                  />
                </th>
              )}
              <th scope="col" className="px-2 py-2 text-start font-medium">
                {t('video.video')}
              </th>
              {heading('views', t('video.views'))}
              {heading('published', t('video.published'))}
              {heading('length', t('video.length'))}
              {heading('subscribers', t('video.subscribers'))}
              {extra.map((column) => heading(column.name, column.text))}
            </tr>
          </thead>
          <tbody>
            {sorted.slice(0, shown).map((row) => (
              <tr key={row.video.id} className="border-line border-b align-top">
                {onSelect && (
                  <td className="px-2 py-3">
                    <input
                      type="checkbox"
                      aria-label={t('video.select', { title: row.video.title })}
                      className="accent-accent"
                      checked={selected?.has(row.video.id) ?? false}
                      onChange={(event) => toggle([row.video.id], event.target.checked)}
                    />
                  </td>
                )}
                <td className="min-w-72 px-2 py-3">
                  <VideoTitle row={row} />
                </td>
                <td
                  className="px-2 py-3 text-end tabular-nums"
                  title={format.number(row.video.views)}
                >
                  {format.compact(row.video.views)}
                </td>
                <td className="px-2 py-3 text-end whitespace-nowrap">
                  {format.date(row.video.publishedAt)}
                </td>
                <td className="px-2 py-3 text-end tabular-nums">
                  {format.duration(row.video.durationSeconds)}
                </td>
                <td
                  className="px-2 py-3 text-end tabular-nums"
                  title={format.number(row.channel?.subscribers)}
                >
                  {format.compact(row.channel?.subscribers)}
                </td>
                {extra.map((column) => (
                  <td key={column.name} className="px-2 py-3 text-end tabular-nums">
                    {column.show(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > shown && (
        <Button look="secondary" className="mt-4" onClick={() => setShown(shown + PAGE)}>
          {t('video.more', { count: rows.length - shown })}
        </Button>
      )}
      <Source videos={rows.map(({ video }) => video)} />
    </div>
  )
}

export function Thumbnail({ video, className = 'w-28' }: { video: Video; className?: string }) {
  return video.thumbnailUrl ? (
    <img
      src={video.thumbnailUrl}
      alt=""
      loading="lazy"
      className={`bg-hover aspect-video shrink-0 rounded object-cover ${className}`}
    />
  ) : (
    <span className={`bg-hover block aspect-video shrink-0 rounded ${className}`} />
  )
}

function VideoTitle({ row: { video, channel } }: { row: VideoRow }) {
  const { t } = useTranslation()
  return (
    <div className="flex gap-3">
      <Thumbnail video={video} />
      <div className="min-w-0">
        <button
          type="button"
          role="link"
          title={t('video.open')}
          className="text-start font-medium hover:underline"
          onClick={() => void backend.openYoutube('video', video.id).catch(() => undefined)}
        >
          {video.title} <ExternalLink aria-hidden className="text-muted inline size-3.5" />
        </button>
        <p className="mt-1">
          <Link to={`/channels/${video.channelId}`} className="text-muted hover:underline">
            {channel?.title ?? t('video.unknownChannel')}
          </Link>
          {video.liveStatus && (
            <span className="text-muted"> · {t(`video.${video.liveStatus}`)}</span>
          )}
        </p>
      </div>
    </div>
  )
}

/** YouTube must be named wherever its data is shown. */
export function Source({ videos }: { videos: readonly { fetchedAt: string }[] }) {
  const { t } = useTranslation()
  const format = useFormat()
  const oldest = videos.reduce((min, v) => (v.fetchedAt < min ? v.fetchedAt : min), '9999')
  if (videos.length === 0) return null
  return (
    <p className="text-muted mt-3 text-sm">{t('video.source', { date: format.date(oldest) })}</p>
  )
}

/** Links to the videos behind an idea. Works without details, too. */
export function Evidence({ ids, rows }: { ids: readonly string[]; rows: readonly VideoRow[] }) {
  const { t } = useTranslation()
  const known = new Map(rows.map((row) => [row.video.id, row]))
  const shown = ids.flatMap((id) => known.get(id) ?? [])
  const missing = ids.length - shown.length
  return (
    <div>
      <ul className="flex flex-col gap-3 text-sm">
        {shown.map((row) => (
          <li key={row.video.id}>
            <VideoTitle row={row} />
          </li>
        ))}
      </ul>
      {missing > 0 && <Reload ids={ids.filter((id) => !known.has(id))} />}
      {ids.length === 0 && <p className="text-muted">{t('video.noEvidence')}</p>}
      <Source videos={shown.map(({ video }) => video)} />
    </div>
  )
}

/** For videos whose details were deleted after 30 days. */
export function Reload({ ids }: { ids: string[] }) {
  const { t } = useTranslation()
  const load = useAction((wanted: string[]) => backend.loadVideos(wanted.slice(0, 500)))
  return (
    <div className="mt-3 flex flex-col items-start gap-2 text-sm">
      <p className="text-muted">{t('video.gone', { count: ids.length })}</p>
      <Button look="secondary" disabled={load.isPending} onClick={() => load.mutate(ids)}>
        {t('video.reload')}
      </Button>
      {load.isError && <ErrorText error={load.error} />}
    </div>
  )
}
