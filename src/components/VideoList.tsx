import { Bookmark, BookmarkCheck, LayoutGrid, Table2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useFormat, useRecords } from '../app/hooks'
import { useKept } from '../app/memory'
import { useAction } from '../app/queries'
import { backend } from '../core/backend'
import type { VideoRow } from '../core/filters'
import { records } from '../core/records'
import { ErrorText } from './states'
import { Button, Select } from './ui'
import { Source, Thumbnail, VideoTable, type ExtraColumn } from './VideoTable'

const PAGE = 24

interface Props {
  rows: readonly VideoRow[]
  selected?: ReadonlySet<string>
  onSelect?: (ids: Set<string>) => void
  extra?: readonly ExtraColumn[]
}

const orders = {
  found: null,
  views: ({ video }: VideoRow) => video.views,
  newest: ({ video }: VideoRow) => (video.publishedAt ? Date.parse(video.publishedAt) : null),
  smallChannels: ({ channel }: VideoRow) =>
    channel?.subscribers == null ? null : -channel.subscribers,
}
type Order = keyof typeof orders

/** Videos as cards, or as a table for people who want to compare numbers. */
export function VideoList(props: Props) {
  const { t } = useTranslation()
  const [view, setView] = useKept<'cards' | 'table'>('video-view', 'cards')
  const [order, setOrder] = useState<Order | string>('found')
  const { rows, extra = [] } = props
  const value =
    orders[order as Order] ?? extra.find((column) => column.name === order)?.value ?? null
  const sorted = value
    ? [...rows].sort((a, b) => (value(b) ?? -Infinity) - (value(a) ?? -Infinity))
    : rows
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        {view === 'cards' ? (
          <Select
            label={t('list.sort')}
            value={order}
            onChange={(event) => setOrder(event.target.value)}
            options={[
              ...(Object.keys(orders) as Order[]).map((name) => [name, t(`list.${name}`)] as const),
              ...extra
                .filter((column) => column.sortable !== false)
                .map((column) => [column.name, column.text] as const),
            ]}
          />
        ) : (
          <p className="text-muted text-sm">{t('list.tableHint')}</p>
        )}
        <div
          className="bg-hover flex gap-1 rounded-xl p-1"
          role="group"
          aria-label={t('list.view')}
        >
          {(
            [
              ['cards', LayoutGrid],
              ['table', Table2],
            ] as const
          ).map(([name, Icon]) => (
            <button
              key={name}
              type="button"
              aria-pressed={view === name}
              onClick={() => setView(name)}
              className="aria-pressed:bg-surface aria-pressed:shadow-lift text-muted aria-pressed:text-ink inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium"
            >
              <Icon aria-hidden className="size-4" />
              {t(`list.${name}`)}
            </button>
          ))}
        </div>
      </div>
      {view === 'table' ? <VideoTable {...props} /> : <Cards {...props} rows={sorted} />}
    </div>
  )
}

function Cards({ rows, selected, onSelect, extra = [] }: Props) {
  const { t } = useTranslation()
  const format = useFormat()
  const [shown, setShown] = useState(PAGE)
  const saved = new Set((useRecords('saved_items').data ?? []).map((item) => item.youtube_id))
  const save = useAction((id: string) =>
    records.save('saved_items', [{ fields: { kind: 'video', youtube_id: id } }]),
  )
  return (
    <div>
      {save.isError && <ErrorText error={save.error} />}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-5">
        {rows.slice(0, shown).map(({ video, channel }) => {
          const chosen = selected?.has(video.id) ?? false
          return (
            <li
              key={video.id}
              className={`bg-surface shadow-lift flex flex-col overflow-hidden rounded-2xl border ${
                chosen ? 'border-accent ring-accent ring-1' : 'border-line'
              }`}
            >
              <div className="relative">
                <button
                  type="button"
                  role="link"
                  tabIndex={-1}
                  aria-hidden
                  className="block w-full"
                  onClick={() => void backend.openYoutube('video', video.id).catch(() => undefined)}
                >
                  <Thumbnail video={video} className="w-full rounded-none" />
                </button>
                {onSelect && (
                  <label className="bg-surface/95 shadow-lift absolute start-2.5 top-2.5 grid size-9 place-items-center rounded-lg">
                    <input
                      type="checkbox"
                      className="accent-accent size-5"
                      aria-label={t('video.select', { title: video.title })}
                      checked={chosen}
                      onChange={(event) => {
                        const next = new Set(selected)
                        if (event.target.checked) next.add(video.id)
                        else next.delete(video.id)
                        onSelect(next)
                      }}
                    />
                  </label>
                )}
                {video.durationSeconds !== null && (
                  <span className="bg-ink text-page absolute end-2.5 bottom-2.5 rounded-md px-1.5 text-sm">
                    {format.duration(video.durationSeconds)}
                  </span>
                )}
              </div>
              <div className="flex flex-1 flex-col gap-1.5 p-4">
                <button
                  type="button"
                  role="link"
                  title={t('video.open')}
                  className="line-clamp-2 text-start leading-snug font-semibold hover:underline"
                  onClick={() => void backend.openYoutube('video', video.id).catch(() => undefined)}
                >
                  {video.title}
                </button>
                <Link
                  to={`/channels/${video.channelId}`}
                  className="text-muted text-sm hover:underline"
                >
                  {channel?.title ?? t('video.unknownChannel')}
                  {channel?.subscribers != null &&
                    ` · ${t('list.subscribers', { value: format.compact(channel.subscribers) })}`}
                </Link>
                <p className="text-sm">
                  <span className="font-semibold">
                    {video.views === null
                      ? t('list.viewsUnknown')
                      : t('list.viewCount', { value: format.compact(video.views) })}
                  </span>
                  <span className="text-muted"> · {format.date(video.publishedAt)}</span>
                </p>
                {extra
                  .filter((column) => column.card)
                  .map((column) => {
                    const shownValue = column.card?.({ video, channel } as VideoRow)
                    return shownValue ? <div key={column.name}>{shownValue}</div> : null
                  })}
                <div className="mt-auto pt-2">
                  {saved.has(video.id) ? (
                    <span className="text-accent inline-flex min-h-9 items-center gap-2 text-sm font-medium">
                      <BookmarkCheck aria-hidden className="size-4" />
                      {t('list.saved')}
                    </span>
                  ) : (
                    <Button
                      look="quiet"
                      size="small"
                      className="-ms-3"
                      icon={Bookmark}
                      disabled={save.isPending}
                      aria-label={t('list.saveOne', { title: video.title })}
                      onClick={() => save.mutate(video.id)}
                    >
                      {t('list.save')}
                    </Button>
                  )}
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      {rows.length > shown && (
        <Button look="secondary" className="mt-6 w-full" onClick={() => setShown(shown + PAGE)}>
          {t('video.more', { count: rows.length - shown })}
        </Button>
      )}
      <Source videos={rows.map(({ video }) => video)} />
    </div>
  )
}
