import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { backend } from '../core/backend'
import { dayOf } from '../core/planner'
import { asJson, records } from '../core/records'

/** Reminds of videos planned for today, once, while the app is open. */
export function Reminders() {
  const { t } = useTranslation()
  useQuery({
    queryKey: ['reminders'],
    refetchInterval: 10 * 60_000,
    queryFn: async () => {
      const today = dayOf(new Date())
      const drafts = await records.list('drafts', { column: 'planned_at', value: today })
      const due = drafts.filter(
        (draft) => draft.details.reminded !== today && !draft.published_video_id,
      )
      for (const draft of due) {
        const title = draft.title || t('planner.untitled')
        await backend.notify(t('notify.reminder', { title }))
        await records.save('drafts', [
          { id: draft.id, fields: { details: asJson({ ...draft.details, reminded: today }) } },
        ])
      }
      return due.length
    },
  })
  return null
}
