import { CalendarDays } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate, useParams } from 'react-router'
import { useKnownRows, useRecord, useRecords } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { ConfirmButton } from '../../components/ConfirmButton'
import { PageHeader } from '../../components/PageHeader'
import { SaveFile } from '../../components/SaveFile'
import { ErrorState, ErrorText, Loading, SuccessText } from '../../components/states'
import { Button, Card, More, Select, TextArea, TextField } from '../../components/ui'
import { Evidence } from '../../components/VideoTable'
import { topicsToMarkdown } from '../../core/export'
import {
  asJson,
  briefSchema,
  draftDetailsSchema,
  records,
  topicStatuses,
  type Topic,
} from '../../core/records'
import { toList } from '../../core/text'
import { AiLabel } from '../ai/AiGate'

export function TopicPage() {
  const id = Number(useParams().id)
  const { item: topic, missing, ...topics } = useRecord('topics', id)
  if (topics.isError) {
    return <ErrorState error={topics.error} onRetry={() => void topics.refetch()} />
  }
  if (missing) return <Navigate to="/topics" replace />
  return topic ? <TopicView key={id} topic={topic} /> : <Loading />
}

function TopicView({ topic }: { topic: Topic }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const niches = useRecords('niches').data ?? []
  const { rows } = useKnownRows(topic.evidence)
  const [form, setForm] = useState({
    title: topic.title,
    angle: topic.angle,
    hook: topic.hook,
    outline: topic.outline,
    notes: topic.notes,
    status: topic.status as string,
    niche_id: String(topic.niche_id ?? ''),
    question: topic.details.question,
    difference: topic.details.difference,
    keywords: topic.details.keywords.join(', '),
    effort: topic.details.effort ?? '',
    labels: topic.labels.join(', '),
  })
  const save = useAction(() => {
    const { niche_id, question, difference, keywords, effort, labels, ...fields } = form
    return records.save('topics', [
      {
        id: topic.id,
        fields: {
          ...fields,
          niche_id: niche_id ? Number(niche_id) : null,
          details: asJson({
            question,
            difference,
            keywords: toList(keywords),
            effort: effort || null,
          }),
        },
        tags: toList(labels),
      },
    ])
  })
  const change = (part: Partial<typeof form>) => {
    save.reset()
    setForm({ ...form, ...part })
  }
  const plan = useAction(async () => {
    await save.mutateAsync()
    const brief = briefSchema.parse({ hook: form.hook, outline: form.outline })
    const [id] = await records.save('drafts', [
      {
        fields: {
          topic_id: topic.id,
          title: form.title,
          details: asJson(draftDetailsSchema.parse({ brief, references: topic.evidence })),
        },
      },
    ])
    await navigate(`/planner/draft/${id}`)
  })
  const remove = useAction(async () => {
    await records.remove('topics', [topic.id])
    await navigate('/topics')
  })
  const area = (name: 'angle' | 'question' | 'hook' | 'outline' | 'difference', rows = 2) => (
    <TextArea
      rows={rows}
      label={t(`topics.${name}`)}
      value={form[name]}
      onChange={(event) => change({ [name]: event.target.value })}
    />
  )
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        section="idea"
        title={topic.title}
        intro={topic.angle}
        back={{ to: '/topics/board', text: t('nav.topics') }}
      />
      <div className="bg-plan text-on-plan -mt-2 flex flex-wrap items-center gap-4 rounded-2xl p-5">
        <CalendarDays aria-hidden className="size-8 shrink-0" />
        <p className="min-w-60 flex-1 font-medium">{t('topics.nextText')}</p>
        <Button disabled={plan.isPending} onClick={() => plan.mutate()}>
          {t('topics.plan')}
        </Button>
      </div>
      <Card title={t('topics.about')}>
        <div className="flex flex-col gap-5">
          <dl className="flex flex-col gap-4">
            {(
              [
                [t('topics.question'), topic.details.question],
                [t('topics.hook'), topic.hook],
                [t('topics.outlineShort'), topic.outline],
                [t('topics.difference'), topic.details.difference],
                [t('topics.keywords'), topic.details.keywords.join(', ')],
                [
                  t('topics.effort'),
                  topic.details.effort && t(`topics.efforts.${topic.details.effort}`),
                ],
                [t('common.notes'), topic.notes],
              ] as const
            )
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label}>
                  <dt className="font-semibold">{label}</dt>
                  <dd className="whitespace-pre-line">{value}</dd>
                </div>
              ))}
          </dl>
          {topic.source === 'ai' && <AiLabel />}
          <More label={t('topics.edit')} open={topic.source === 'user' && !topic.angle}>
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault()
                save.mutate()
              }}
            >
              <TextField
                required
                maxLength={300}
                label={t('topics.title')}
                value={form.title}
                onChange={(event) => change({ title: event.target.value })}
              />
              <div className="grid grid-cols-3 gap-4">
                <Select
                  label={t('topics.state')}
                  value={form.status}
                  onChange={(event) => change({ status: event.target.value })}
                  options={topicStatuses.map((name) => [name, t(`topics.status.${name}`)])}
                />
                <Select
                  label={t('topics.filterNiche')}
                  value={form.niche_id}
                  onChange={(event) => change({ niche_id: event.target.value })}
                  options={[
                    ['', t('topics.noNiche')],
                    ...niches.map((niche) => [niche.id, niche.name] as const),
                  ]}
                />
                <Select
                  label={t('topics.effort')}
                  value={form.effort}
                  onChange={(event) => change({ effort: event.target.value as typeof form.effort })}
                  options={[
                    ['', t('state.unknown')],
                    ...(['low', 'medium', 'high'] as const).map(
                      (name) => [name, t(`topics.efforts.${name}`)] as const,
                    ),
                  ]}
                />
              </div>
              {area('angle')}
              {area('question')}
              {area('hook')}
              {area('outline', 6)}
              {area('difference')}
              <TextField
                label={t('topics.keywords')}
                hint={t('library.commas')}
                value={form.keywords}
                onChange={(event) => change({ keywords: event.target.value })}
              />
              <TextField
                label={t('library.labels')}
                hint={t('library.commas')}
                value={form.labels}
                onChange={(event) => change({ labels: event.target.value })}
              />
              <TextArea
                label={t('common.notes')}
                value={form.notes}
                onChange={(event) => change({ notes: event.target.value })}
              />
              {[save, plan, remove].map(
                (action, index) => action.isError && <ErrorText key={index} error={action.error} />,
              )}
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={save.isPending}>
                  {t('common.save')}
                </Button>
                {save.isSuccess && <SuccessText>{t('common.saved')}</SuccessText>}
              </div>
            </form>
          </More>
        </div>
      </Card>
      <Card title={t('common.evidence')} intro={t('topics.evidenceText')}>
        <Evidence ids={topic.evidence} rows={rows} />
      </Card>
      <footer className="flex items-center gap-2">
        <SaveFile
          name={topic.title}
          kind="md"
          content={() => topicsToMarkdown([topic], new Date())}
        >
          {t('common.exportMd')}
        </SaveFile>
        <ConfirmButton
          danger
          size="small"
          label={t('topics.delete')}
          question={t('topics.deleteAsk')}
          onConfirm={() => remove.mutate()}
        />
      </footer>
    </div>
  )
}
