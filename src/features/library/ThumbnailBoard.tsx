import { useTranslation } from 'react-i18next'
import { useFormat } from '../../app/hooks'
import { Button } from '../../components/ui'
import { Source, Thumbnail } from '../../components/VideoTable'
import type { VideoRow } from '../../core/filters'

/** Thumbnails side by side, to compare how they look. */
export function ThumbnailBoard({
  rows,
  onClose,
}: {
  rows: readonly VideoRow[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const format = useFormat()
  return (
    <div className="flex flex-col gap-4">
      <Button look="secondary" className="self-start" onClick={onClose}>
        {t('library.closeBoard')}
      </Button>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-5">
        {rows.map(({ video, channel }) => (
          <li key={video.id}>
            <Thumbnail video={video} className="w-full" />
            <p className="mt-2 font-medium">{video.title}</p>
            <p className="text-muted text-sm">
              {channel?.title} · {format.compact(video.views)} · {format.date(video.publishedAt)}
            </p>
          </li>
        ))}
      </ul>
      <Source videos={rows.map(({ video }) => video)} />
    </div>
  )
}
