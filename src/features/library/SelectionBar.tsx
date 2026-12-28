import { Bookmark, Download, Images, MessageCircleQuestion, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useRecords } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { ErrorText, SuccessText } from '../../components/states'
import { Button, Select } from '../../components/ui'
import { backend } from '../../core/backend'
import { videosToCsv } from '../../core/export'
import type { VideoRow } from '../../core/filters'
import { records } from '../../core/records'

/**
 * What can be done with ticked videos. It appears only when something is
 * ticked, so that nobody sees buttons that do nothing.
 */
export function SelectionBar({
  rows,
  selected,
  onClear,
  onBoard,
  alreadySaved = false,
}: {
  rows: readonly VideoRow[]
  selected: ReadonlySet<string>
  onClear: () => void
  onBoard?: () => void
  /** On the screen of saved videos there is nothing to save. */
  alreadySaved?: boolean
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const niches = (useRecords('niches').data ?? []).filter((niche) => niche.status !== 'rejected')
  const [message, setMessage] = useState('')
  const chosen = rows.filter(({ video }) => selected.has(video.id))
  const ids = chosen.map(({ video }) => video.id)

  const save = useAction(async () => {
    await records.save(
      'saved_items',
      ids.map((id) => ({ fields: { kind: 'video', youtube_id: id } })),
    )
    setMessage(t('selection.savedDone', { count: ids.length }))
  })
  const link = useAction(async (id: number) => {
    const niche = niches.find((item) => item.id === id)
    const known = niche?.evidence ?? []
    await records.save('niches', [{ id, evidence: [...new Set([...known, ...ids])] }])
    setMessage(t('selection.addedDone', { count: ids.length, name: niche?.name }))
  })
  const file = useAction(async () => {
    if (await backend.saveFile('openniche-videos', 'csv', videosToCsv(chosen))) {
      setMessage(t('common.saved'))
    }
  })
  if (ids.length === 0) return null
  return (
    <section
      aria-label={t('selection.label')}
      className="border-accent bg-surface shadow-lift sticky bottom-4 z-20 mt-6 flex flex-col gap-3 rounded-2xl border-2 p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="me-2 font-semibold">{t('selection.count', { count: ids.length })}</p>
        {!alreadySaved && (
          <Button
            size="small"
            icon={Bookmark}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            {t('selection.save')}
          </Button>
        )}
        {niches.length > 0 && (
          <Select
            hideLabel
            className="w-52 text-sm"
            label={t('selection.addTo')}
            value=""
            disabled={link.isPending}
            onChange={(event) => event.target.value && link.mutate(Number(event.target.value))}
            options={[
              ['', t('selection.addTo')],
              ...niches.map((niche) => [niche.id, niche.name] as const),
            ]}
          />
        )}
        <Button
          look="secondary"
          size="small"
          icon={MessageCircleQuestion}
          disabled={ids.length > 10}
          title={ids.length > 10 ? t('selection.tooMany') : undefined}
          onClick={() => void navigate('/topics/questions', { state: { videos: ids } })}
        >
          {t('selection.questions')}
        </Button>
        {onBoard && ids.length > 1 && (
          <Button look="secondary" size="small" icon={Images} onClick={onBoard}>
            {t('selection.board')}
          </Button>
        )}
        <Button look="secondary" size="small" icon={Download} onClick={() => file.mutate()}>
          {t('selection.export')}
        </Button>
        <Button look="quiet" size="small" icon={X} className="ms-auto" onClick={onClear}>
          {t('selection.clear')}
        </Button>
      </div>
      {[save, link, file].map(
        (action, index) => action.isError && <ErrorText key={index} error={action.error} />,
      )}
      {message && <SuccessText>{message}</SuccessText>}
    </section>
  )
}
