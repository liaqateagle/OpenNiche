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

/** What can be done with selected videos, on every screen that lists videos. */
export function VideoActions({
  rows,
  selected,
  onBoard,
  alreadySaved = false,
}: {
  rows: readonly VideoRow[]
  selected: ReadonlySet<string>
  onBoard?: () => void
  /** On the screen of saved items there is nothing to save. */
  alreadySaved?: boolean
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const niches = useRecords('niches').data ?? []
  const [niche, setNiche] = useState('')
  const chosen = rows.filter(({ video }) => selected.has(video.id))
  const ids = chosen.map(({ video }) => video.id)

  const save = useAction(() =>
    records.save(
      'saved_items',
      ids.map((id) => ({ fields: { kind: 'video', youtube_id: id } })),
    ),
  )
  const link = useAction((id: number) => {
    const known = niches.find((n) => n.id === id)?.evidence ?? []
    return records.save('niches', [{ id, evidence: [...new Set([...known, ...ids])] }])
  })
  const exportCsv = useAction(() =>
    backend.saveFile('openniche-videos', 'csv', videosToCsv(chosen.length ? chosen : rows)),
  )
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-muted">{t('library.selected', { count: chosen.length })}</span>
        {!alreadySaved && (
          <Button
            look="secondary"
            disabled={!ids.length || save.isPending}
            onClick={() => save.mutate()}
          >
            {t('library.save')}
          </Button>
        )}
        <Button look="secondary" disabled={!rows.length} onClick={() => exportCsv.mutate()}>
          {t('library.export')}
        </Button>
        <Button
          look="secondary"
          disabled={!ids.length || ids.length > 10}
          onClick={() => void navigate('/topics/questions', { state: { videos: ids } })}
        >
          {t('library.questions')}
        </Button>
        {onBoard && (
          <Button look="secondary" disabled={ids.length < 2} onClick={onBoard}>
            {t('library.board')}
          </Button>
        )}
        {niches.length > 0 && (
          <div className="flex items-center gap-2">
            <Select
              hideLabel
              label={t('library.useIn')}
              value={niche}
              onChange={(event) => setNiche(event.target.value)}
              options={[
                ['', t('library.chooseNiche')],
                ...niches.map((n) => [n.id, n.name] as const),
              ]}
            />
            <Button
              look="secondary"
              className="whitespace-nowrap"
              disabled={!ids.length || !niche || link.isPending}
              onClick={() => link.mutate(Number(niche))}
            >
              {t('library.useIn')}
            </Button>
          </div>
        )}
      </div>
      {[save, link, exportCsv].map(
        (action, index) => action.isError && <ErrorText key={index} error={action.error} />,
      )}
      {(save.isSuccess || link.isSuccess || exportCsv.data === true) && (
        <SuccessText>{t('library.savedDone')}</SuccessText>
      )}
    </div>
  )
}
