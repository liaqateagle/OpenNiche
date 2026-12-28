import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useKnownRows } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { ErrorText } from '../../components/states'
import { Button, TextArea } from '../../components/ui'
import { Evidence } from '../../components/VideoTable'
import { backend } from '../../core/backend'
import { toLines } from '../../core/text'

/** Shows similar videos and lets the user decide. It never says "nobody made this". */
export function IdeasTab() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [text, setText] = useState('')
  const check = useAction(async () => {
    const ideas = [...new Set(toLines(text))].slice(0, 50)
    return Promise.all(
      ideas.map(async (idea) => ({ idea, videos: await backend.matchVideos(idea, 5) })),
    )
  })
  const results = check.data ?? []
  const { rows } = useKnownRows([...new Set(results.flatMap((result) => result.videos))])
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <TextArea
        rows={6}
        label={t('topics.ideas')}
        placeholder={t('topics.ideasExample')}
        hint={t('topics.ideasHint')}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <Button
        className="self-start"
        disabled={!text.trim() || check.isPending}
        onClick={() => check.mutate()}
      >
        {t('topics.check')}
      </Button>
      {check.isError && <ErrorText error={check.error} />}
      <ul className="flex flex-col gap-4">
        {results.map(({ idea, videos }) => (
          <li key={idea} className="border-line bg-surface shadow-lift rounded-2xl border p-5">
            <div className="mb-3 flex items-start justify-between gap-4">
              <h2 className="text-lg font-semibold">{idea}</h2>
              <Button
                look="secondary"
                size="small"
                className="shrink-0"
                onClick={() =>
                  void navigate('/library/search', { state: { search: { query: idea } } })
                }
              >
                {t('topics.searchIt')}
              </Button>
            </div>
            {videos.length > 0 ? <Evidence ids={videos} rows={rows} /> : <p>{t('topics.none')}</p>}
          </li>
        ))}
      </ul>
    </div>
  )
}
