import { Bookmark } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { useAi, useJob, useKnownRows } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { JobStatus } from '../../components/JobStatus'
import { ErrorText, SuccessText } from '../../components/states'
import { Button, TextArea } from '../../components/ui'
import { Evidence } from '../../components/VideoTable'
import { findViewerQuestions } from '../../core/ai/tasks'
import { backend } from '../../core/backend'
import { asJson, records } from '../../core/records'
import { toLines, videoId } from '../../core/text'
import { AiButton, AiLabel } from '../ai/AiGate'

const MAX_VIDEOS = 10

export function QuestionsTab() {
  const { t } = useTranslation()
  const given = (useLocation().state as { videos?: string[] } | null)?.videos ?? []
  const [links, setLinks] = useState(given.join('\n'))
  const { provider, languages } = useAi()

  const lines = toLines(links)
  const bad = lines.find((line) => !videoId(line))
  const ids = [...new Set(lines.flatMap((line) => videoId(line) ?? []))].slice(0, MAX_VIDEOS)

  const load = useJob(async (videos: string[], options) => {
    const known = await backend.knownDetails(videos)
    const missing = videos.filter((id) => !known.videos.some((video) => video.id === id))
    if (missing.length > 0) await backend.loadVideos(missing, options)
    return backend.loadComments(videos, options)
  })
  const comments = load.data?.comments ?? []
  const find = useJob((_: void, options) =>
    findViewerQuestions(comments, provider, languages, options),
  )
  const questions = find.data?.questions ?? []
  const { rows } = useKnownRows([
    ...new Set(questions.flatMap((q) => q.comments.map((comment) => comment.videoId))),
  ])
  const save = useAction((question: (typeof questions)[number]) =>
    records.save('topics', [
      {
        fields: {
          title: question.question,
          source: 'ai',
          details: asJson({ question: question.question }),
        },
        evidence: [...new Set(question.comments.map((comment) => comment.videoId))],
      },
    ]),
  )
  const [savedQuestions, setSavedQuestions] = useState<string[]>([])

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <TextArea
        rows={5}
        label={t('topics.links')}
        hint={t('topics.linksHint')}
        placeholder="https://www.youtube.com/watch?v=…"
        value={links}
        onChange={(event) => setLinks(event.target.value)}
      />
      {bad && <p className="text-danger">{t('topics.badLink', { text: bad })}</p>}
      {!load.isPending && (
        <div className="flex items-center gap-4">
          <Button
            disabled={ids.length === 0}
            onClick={() => {
              find.reset()
              load.mutate(ids)
            }}
          >
            {t('topics.load')}
          </Button>
          {ids.length > 0 && (
            <p className="text-muted text-sm">{t('topics.loadCost', { count: ids.length + 2 })}</p>
          )}
        </div>
      )}
      <JobStatus job={load} />
      {load.data && !load.isPending && (
        <>
          <p>
            {t('topics.comments', { count: comments.length })}{' '}
            {load.data.unavailable.length > 0 &&
              t('topics.off', { count: load.data.unavailable.length })}
          </p>
          <AiButton job={find} onRun={() => find.mutate()} disabled={comments.length === 0}>
            {t('topics.findQuestions')}
          </AiButton>
        </>
      )}
      {find.data && !find.isPending && (
        <>
          <AiLabel coverage={find.data.coverage} />
          {questions.length === 0 && <p>{t('topics.noQuestions')}</p>}
          {save.isError && <ErrorText error={save.error} />}
          <ul className="flex flex-col gap-4">
            {questions.map((question) => (
              <li
                key={question.question}
                className="border-line bg-surface shadow-lift flex flex-col items-start gap-3 rounded-2xl border p-5"
              >
                <p className="font-display text-lg font-semibold">{question.question}</p>
                <details className="w-full">
                  <summary className="text-accent cursor-pointer text-sm">
                    {t('topics.asked', { count: question.comments.length })}
                  </summary>
                  <ul className="text-muted my-3 ms-5 list-disc text-sm">
                    {question.comments.map((comment) => (
                      <li key={comment.id}>{comment.text}</li>
                    ))}
                  </ul>
                  <Evidence
                    ids={[...new Set(question.comments.map((comment) => comment.videoId))]}
                    rows={rows}
                  />
                </details>
                {savedQuestions.includes(question.question) ? (
                  <SuccessText>{t('common.saved')}</SuccessText>
                ) : (
                  <Button
                    look="secondary"
                    size="small"
                    icon={Bookmark}
                    disabled={save.isPending}
                    onClick={() =>
                      save.mutate(question, {
                        onSuccess: () => setSavedQuestions([...savedQuestions, question.question]),
                      })
                    }
                  >
                    {t('topics.makeTopic')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
