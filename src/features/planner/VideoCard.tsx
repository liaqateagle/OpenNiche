import { ArrowRight, Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useFormat } from '../../app/hooks'
import { nextPart, videoParts, videoProgress } from '../../core/flow'
import type { Draft } from '../../core/records'

/** A video with what is done and what comes next. */
export function VideoCard({ draft }: { draft: Draft }) {
  const { t } = useTranslation()
  const format = useFormat()
  const done = videoProgress(draft)
  const next = nextPart(draft)
  return (
    <Link
      to={`/planner/draft/${draft.id}`}
      className="border-line bg-surface shadow-lift hover:border-accent flex flex-col gap-4 rounded-2xl border p-6 transition-colors"
    >
      <span className="flex items-start justify-between gap-4">
        <span className="font-display text-xl leading-snug font-semibold">
          {draft.title || t('planner.untitled')}
        </span>
        {draft.planned_at && (
          <span className="bg-plan text-on-plan shrink-0 rounded-full px-3 py-0.5 text-sm font-medium">
            {format.date(draft.planned_at)}
          </span>
        )}
      </span>
      <span className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {videoParts.map((part) => (
          <span
            key={part}
            className={`inline-flex items-center gap-1.5 text-sm ${
              done[part] ? 'text-accent font-medium' : 'text-muted'
            }`}
          >
            <span
              className={`grid size-5 place-items-center rounded-full ${
                done[part] ? 'bg-accent text-on-accent' : 'border-line border-2'
              }`}
            >
              {done[part] && <Check aria-hidden className="size-3.5" />}
            </span>
            {t(`video.part.${part}`)}
            {done[part] && <span className="sr-only">({t('video.partDone')})</span>}
          </span>
        ))}
        <span className="text-accent ms-auto inline-flex items-center gap-1.5 font-semibold">
          {t(next ? `video.next.${next}` : 'video.next.done')}
          <ArrowRight aria-hidden className="size-4.5 rtl:rotate-180" />
        </span>
      </span>
    </Link>
  )
}
