import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAi, useFormat, useJob, useRecords } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { ConfirmButton } from '../../components/ConfirmButton'
import { ErrorState, ErrorText, Loading } from '../../components/states'
import { Button, Card, List, TextArea, TextField } from '../../components/ui'
import { summarizeTranscript } from '../../core/ai/tasks'
import { cleanTranscript } from '../../core/planner'
import { asJson, records, type Transcript } from '../../core/records'
import { toLines, videoId } from '../../core/text'
import { AiButton, AiLabel } from '../ai/AiGate'

export function TranscriptsTab() {
  const { t } = useTranslation()
  const transcripts = useRecords('transcripts')
  const [title, setTitle] = useState('')
  const [link, setLink] = useState('')
  const [text, setText] = useState('')
  const [find, setFind] = useState('')
  const add = useAction(async () => {
    await records.save('transcripts', [
      {
        fields: {
          title: title.trim(),
          text: cleanTranscript(text),
          video_id: videoId(link) ?? null,
        },
      },
    ])
    setTitle('')
    setLink('')
    setText('')
  })
  if (transcripts.isPending) return <Loading />
  if (transcripts.isError) {
    return <ErrorState error={transcripts.error} onRetry={() => void transcripts.refetch()} />
  }
  return (
    <div className="flex flex-col gap-6">
      <form
        className="border-line bg-surface shadow-lift flex flex-col gap-4 rounded-2xl border p-6"
        onSubmit={(event) => {
          event.preventDefault()
          add.mutate()
        }}
      >
        <div>
          <h2 className="text-xl font-semibold">{t('planner.transcriptHead')}</h2>
          <p className="text-muted">{t('planner.transcriptText')}</p>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <TextField
            required
            label={t('planner.transcriptTitle')}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <TextField
            label={t('planner.transcriptLink')}
            value={link}
            onChange={(event) => setLink(event.target.value)}
          />
        </div>
        <TextArea
          required
          rows={6}
          label={t('planner.transcriptPaste')}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {add.isError && <ErrorText error={add.error} />}
        <Button
          type="submit"
          className="self-start"
          disabled={!title.trim() || !cleanTranscript(text) || add.isPending}
        >
          {t('planner.addTranscript')}
        </Button>
      </form>
      {transcripts.data.length > 0 && (
        <TextField
          className="max-w-md"
          type="search"
          label={t('planner.findIn')}
          value={find}
          onChange={(event) => setFind(event.target.value)}
        />
      )}
      {transcripts.data.map((transcript) => (
        <TranscriptCard key={transcript.id} transcript={transcript} find={find} />
      ))}
    </div>
  )
}

function TranscriptCard({ transcript, find }: { transcript: Transcript; find: string }) {
  const { t } = useTranslation()
  const format = useFormat()
  const { provider, languages } = useAi()
  const { summary, hook, structure } = transcript.details
  const wanted = find.trim().toLowerCase()
  const lines = toLines(transcript.text)
  const matches = wanted ? lines.filter((line) => line.toLowerCase().includes(wanted)) : []
  const explain = useJob(async (_: void, options) => {
    const result = await summarizeTranscript(transcript.text, provider, languages.answer, options)
    await records.save('transcripts', [
      {
        id: transcript.id,
        fields: {
          details: asJson({
            summary: result.summary,
            hook: result.hook,
            structure: result.structure,
          }),
        },
      },
    ])
    return result
  })
  const remove = useAction(() => records.remove('transcripts', [transcript.id]))
  if (wanted && matches.length === 0) return null
  return (
    <Card title={transcript.title}>
      <div className="flex flex-col gap-4">
        <p className="text-muted text-sm">{format.date(transcript.created_at)}</p>
        {wanted ? (
          <>
            <p>{t('planner.matches', { count: matches.length })}</p>
            <List items={matches.slice(0, 20)} />
          </>
        ) : (
          <details>
            <summary className="text-accent cursor-pointer">{t('planner.transcriptPaste')}</summary>
            <p className="mt-3 max-h-96 overflow-y-auto whitespace-pre-line select-text">
              {transcript.text}
            </p>
          </details>
        )}
        {summary && (
          <>
            <div>
              <h3 className="font-medium">{t('planner.summary')}</h3>
              <p>{summary}</p>
            </div>
            <div>
              <h3 className="font-medium">{t('planner.hook')}</h3>
              <p>{hook}</p>
            </div>
            <div>
              <h3 className="mb-1 font-medium">{t('planner.structure')}</h3>
              <List items={structure} />
            </div>
            <AiLabel coverage={explain.data?.coverage} />
          </>
        )}
        <AiButton job={explain} onRun={() => explain.mutate()}>
          {t('planner.summarize')}
        </AiButton>
        <ConfirmButton
          danger
          size="small"
          label={t('common.delete')}
          question={t('planner.deleteTranscript')}
          onConfirm={() => remove.mutate()}
        />
        {remove.isError && <ErrorText error={remove.error} />}
      </div>
    </Card>
  )
}
