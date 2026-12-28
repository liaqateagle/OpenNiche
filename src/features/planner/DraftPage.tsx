import { useQueryClient } from '@tanstack/react-query'
import { ArrowRight, CircleAlert, CircleCheck, RefreshCw } from 'lucide-react'
import { useEffect, useEffectEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { useAi, useFormat, useJob, useKnownRows, useRecord, useRecords } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { ConfirmButton } from '../../components/ConfirmButton'
import { JobStatus } from '../../components/JobStatus'
import { PageHeader } from '../../components/PageHeader'
import { SaveFile } from '../../components/SaveFile'
import { ErrorState, ErrorText, Loading, SuccessText } from '../../components/states'
import { Button, Card, List, More, TextArea, TextField } from '../../components/ui'
import { Evidence } from '../../components/VideoTable'
import {
  reviewDraft,
  suggestTitles,
  writeBrief,
  writeScript,
  type VideoPlan,
} from '../../core/ai/tasks'
import { nextPart, toAiVideo } from '../../core/flow'
import { backend } from '../../core/backend'
import { draftToMarkdown } from '../../core/export'
import { checkDraft, opening } from '../../core/planner'
import {
  asJson,
  records,
  type Brief,
  type Draft,
  type DraftDetails,
  type Topic,
} from '../../core/records'
import { nearlySame, toList, videoId } from '../../core/text'
import { AiButton, AiLabel } from '../ai/AiGate'

export function DraftPage() {
  const id = Number(useParams().id)
  const { item: draft, missing, ...drafts } = useRecord('drafts', id)
  const topics = useRecords('topics')
  if (drafts.isError) {
    return <ErrorState error={drafts.error} onRetry={() => void drafts.refetch()} />
  }
  if (missing) return <Navigate to="/planner" replace />
  if (!draft || topics.isPending) return <Loading />
  const topic = topics.data?.find((item) => item.id === draft.topic_id)
  return <DraftView key={id} draft={draft} topic={topic} />
}

const sections = ['title', 'brief', 'script', 'check', 'after'] as const
const briefParts = ['goal', 'viewer', 'promise', 'hook', 'outline', 'visuals', 'facts'] as const

function DraftView({ draft, topic }: { draft: Draft; topic?: Topic }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [form, setForm] = useState({
    title: draft.title,
    description: draft.description,
    tags: draft.tags.join(', '),
    script: draft.script,
    planned_at: draft.planned_at ?? '',
    notes: draft.notes,
    published: draft.published_video_id ?? '',
    worked: draft.details.worked,
  })
  const [brief, setBrief] = useState(draft.details.brief)
  // Opens where the work goes on.
  const [section, setSection] = useState<(typeof sections)[number]>(() => {
    const next = nextPart(draft)
    return next === 'publish' || !next ? 'check' : next
  })
  const nextSection = sections[sections.indexOf(section) + 1]
  // Counted, so that typing during a save is not taken for saved.
  const [changes, setChanges] = useState(0)
  const [savedChanges, setSavedChanges] = useState(0)
  const dirty = changes !== savedChanges
  const change = (part: Partial<typeof form>) => {
    setChanges((old) => old + 1)
    setForm((old) => ({ ...old, ...part }))
  }
  const changeBrief = (next: Brief) => {
    setChanges((old) => old + 1)
    setBrief(next)
  }

  const published = form.published.trim() ? videoId(form.published) : null
  const details: DraftDetails = { ...draft.details, brief, worked: form.worked }
  const store = async () => {
    await records.save('drafts', [
      {
        id: draft.id,
        fields: {
          title: form.title.trim(),
          description: form.description,
          tags: asJson(toList(form.tags)),
          script: form.script,
          planned_at: form.planned_at || null,
          published_video_id: published ?? null,
          notes: form.notes,
          details: asJson({
            ...details,
            // A new date gets its own reminder.
            reminded: form.planned_at === draft.planned_at ? details.reminded : '',
          }),
        },
      },
    ])
    if (published && topic && topic.status !== 'published') {
      await records.save('topics', [{ id: topic.id, fields: { status: 'published' } }])
    }
  }
  const save = useAction(async () => {
    await store()
    setSavedChanges(changes)
  })
  // Saves by itself after a short pause. A wrong video link waits for a correction.
  const saveNow = useEffectEvent(() => save.mutate())
  useEffect(() => {
    if (!dirty || published === undefined) return
    const timer = setTimeout(() => saveNow(), 1000)
    return () => clearTimeout(timer)
  }, [changes, dirty, published])
  const remove = useAction(async () => {
    await records.remove('drafts', [draft.id])
    await navigate('/planner/drafts')
  })
  // Leaving the page right after typing must not lose anything.
  const client = useQueryClient()
  const leave = useEffectEvent(() => {
    if (!dirty || published === undefined || !remove.isIdle) return
    void store().then(() => client.invalidateQueries())
  })
  useEffect(() => () => leave(), [])

  const { rows } = useKnownRows(draft.details.references)
  const niche = useRecords('niches').data?.find((item) => item.id === topic?.niche_id)
  const project = useRecords('projects').data?.find((item) => item.id === niche?.project_id)
  const { provider, languages } = useAi(project?.language)
  const plan: VideoPlan = {
    title: form.title || topic?.title || '',
    ...(topic?.angle && { angle: topic.angle }),
    ...(topic?.details.question && { question: topic.details.question }),
    ...(niche?.audience && { audience: niche.audience }),
    ...(project && { style: project.details.style }),
  }
  const references = rows.map(toAiVideo)
  const write = useJob(async (part: keyof Brief | undefined, options) => {
    const redo = part && { part, current: brief }
    changeBrief(await writeBrief(plan, references, provider, languages, redo, options))
  })
  const script = useJob(async (_: void, options) => {
    const written = await writeScript(plan, brief, references, provider, languages, options)
    change({
      script: written.script,
      // What the creator already wrote is kept.
      ...(!form.description.trim() && { description: written.description }),
      ...(!form.tags.trim() && { tags: written.tags.join(', ') }),
    })
  })
  const titles = useJob((_: void, options) =>
    suggestTitles(plan, references, provider, languages, options),
  )
  const review = useJob((_: void, options) =>
    reviewDraft(
      {
        title: form.title,
        description: form.description,
        tags: form.tags,
        opening: opening(form.script),
      },
      languages,
      options,
    ),
  )
  const checks = checkDraft({ ...form, tags: toList(form.tags) })
  const current: Draft = {
    ...draft,
    ...form,
    tags: toList(form.tags),
    planned_at: form.planned_at || null,
    details,
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        section="plan"
        title={form.title || t('planner.untitled')}
        back={{ to: '/planner/drafts', text: t('nav.planner') }}
      />
      <div className="-mt-4 flex min-h-9 flex-wrap items-center gap-4" aria-live="polite">
        {dirty || save.isPending ? (
          <p className="text-muted">
            {t(published === undefined ? 'planner.notSaved' : 'planner.saving')}
          </p>
        ) : (
          <SuccessText>{t('planner.autoSaved')}</SuccessText>
        )}
        {save.isError && (
          <>
            <ErrorText error={save.error} />
            <Button look="secondary" size="small" onClick={() => save.mutate()}>
              {t('state.retry')}
            </Button>
          </>
        )}
      </div>
      <nav
        aria-label={t('planner.parts')}
        className="bg-hover flex flex-wrap gap-1 rounded-2xl p-1.5"
      >
        {sections.map((name, index) => (
          <button
            key={name}
            type="button"
            aria-current={section === name ? 'step' : undefined}
            onClick={() => setSection(name)}
            className="text-muted hover:text-ink aria-[current=step]:bg-surface aria-[current=step]:text-ink aria-[current=step]:shadow-lift flex-1 rounded-xl px-3 py-2.5 font-medium whitespace-nowrap"
          >
            {index + 1}. {t(`planner.section.${name}.title`)}
          </button>
        ))}
      </nav>
      <p className="text-muted text-lg">{t(`planner.section.${section}.text`)}</p>

      {section === 'title' && (
        <>
          <div className="grid max-w-3xl grid-cols-[1fr_12rem] gap-4">
            <TextField
              maxLength={300}
              label={t('planner.title')}
              hint={t('planner.letters', { count: [...form.title].length })}
              value={form.title}
              onChange={(event) => change({ title: event.target.value })}
            />
            <TextField
              type="date"
              label={t('planner.date')}
              value={form.planned_at}
              onChange={(event) => change({ planned_at: event.target.value })}
            />
          </div>

          <Card title={t('planner.titles')} intro={t('planner.titlesText')}>
            <div className="flex flex-col gap-4">
              <AiButton job={titles} onRun={() => titles.mutate()} disabled={!plan.title}>
                {t('planner.suggestTitles')}
              </AiButton>
              {titles.data && !titles.isPending && (
                <>
                  <ul className="flex flex-col gap-3">
                    {titles.data.map(({ text, style }, index) => {
                      const similar = nearlySame(
                        text,
                        rows.map(({ video }) => video.title),
                      )[0]
                      return (
                        <li key={index} className="flex items-start justify-between gap-4">
                          <div>
                            <p className="font-medium">{text}</p>
                            <p className="text-muted text-sm">
                              {style} · {t('planner.letters', { count: [...text].length })}
                            </p>
                            {similar && (
                              <p className="text-danger text-sm">
                                {t('planner.tooSimilar', { title: similar })}
                              </p>
                            )}
                          </div>
                          <Button look="secondary" onClick={() => change({ title: text })}>
                            {t('planner.useTitle')}
                          </Button>
                        </li>
                      )
                    })}
                  </ul>
                  <AiLabel />
                </>
              )}
            </div>
          </Card>
        </>
      )}
      {section === 'brief' && (
        <>
          <Card title={t('planner.brief')} intro={t('planner.briefNote')}>
            <div className="flex flex-col gap-4">
              <AiButton job={write} onRun={() => write.mutate(undefined)} disabled={!plan.title}>
                {t('planner.writeBrief')}
              </AiButton>
              {briefParts.map((part) => (
                <div key={part} className="flex items-end gap-3">
                  <TextArea
                    className="flex-1"
                    rows={['outline', 'visuals', 'facts'].includes(part) ? 5 : 2}
                    label={t(`planner.part.${part}`)}
                    placeholder={t(`planner.partHint.${part}`)}
                    value={brief[part]}
                    onChange={(event) => changeBrief({ ...brief, [part]: event.target.value })}
                  />
                  {brief[part] && plan.title && (
                    <Button
                      look="quiet"
                      size="small"
                      icon={RefreshCw}
                      aria-label={`${t('planner.redo')}: ${t(`planner.part.${part}`)}`}
                      disabled={write.isPending}
                      onClick={() => write.mutate(part)}
                    >
                      {t('planner.redo')}
                    </Button>
                  )}
                </div>
              ))}
              <AiLabel />
            </div>
          </Card>

          {draft.details.references.length > 0 && (
            <Card title={t('planner.references')}>
              <Evidence ids={draft.details.references} rows={rows} />
            </Card>
          )}
        </>
      )}
      {section === 'script' && (
        <>
          <Card title={t('planner.publish')}>
            <div className="flex flex-col gap-4">
              <div className="bg-plan text-on-plan flex flex-wrap items-center gap-4 rounded-2xl p-5">
                <p className="min-w-60 flex-1 font-medium">{t('planner.scriptText')}</p>
                {form.script.trim() && !script.isPending ? (
                  <ConfirmButton
                    label={t('planner.rewriteScript')}
                    question={t('planner.rewriteAsk')}
                    onConfirm={() => script.mutate()}
                  />
                ) : (
                  <AiButton job={script} onRun={() => script.mutate()} disabled={!plan.title}>
                    {t('planner.writeScript')}
                  </AiButton>
                )}
              </div>
              {script.isError && form.script.trim() && <ErrorText error={script.error} />}
              {script.isSuccess && <AiLabel />}
              <TextArea
                rows={14}
                label={t('planner.script')}
                value={form.script}
                onChange={(event) => change({ script: event.target.value })}
              />
              <TextArea
                rows={5}
                label={t('planner.description')}
                value={form.description}
                onChange={(event) => change({ description: event.target.value })}
              />
              <TextField
                label={t('planner.videoTags')}
                hint={t('library.commas')}
                value={form.tags}
                onChange={(event) => change({ tags: event.target.value })}
              />
              <TextArea
                label={t('common.notes')}
                value={form.notes}
                onChange={(event) => change({ notes: event.target.value })}
              />
            </div>
          </Card>
        </>
      )}
      {section === 'check' && (
        <>
          <Card title={t('planner.checklist')} intro={t('planner.checklistText')}>
            <div className="flex flex-col gap-4">
              <ul className="flex flex-col gap-1.5">
                {checks.map(({ name, good }) => (
                  <li key={name} className="flex items-start gap-3">
                    <span
                      className={`inline-flex w-28 shrink-0 items-center gap-1.5 font-semibold ${good ? 'text-accent' : 'text-danger'}`}
                    >
                      {good ? (
                        <CircleCheck aria-hidden className="size-5" />
                      ) : (
                        <CircleAlert aria-hidden className="size-5" />
                      )}
                      {t(good ? 'planner.good' : 'planner.consider')}
                    </span>
                    {t(`planner.checks.${name}`)}
                  </li>
                ))}
              </ul>
              <AiButton job={review} onRun={() => review.mutate()} disabled={!form.title}>
                {t('planner.review')}
              </AiButton>
              {review.data && !review.isPending && (
                <>
                  <List items={review.data.good} />
                  <ul className="ms-5 flex list-disc flex-col gap-1">
                    {review.data.consider.map(({ part, advice }, index) => (
                      <li key={index}>
                        <span className="font-medium">{t(`planner.reviewPart.${part}`)}:</span>{' '}
                        {advice}
                      </li>
                    ))}
                  </ul>
                  <AiLabel />
                </>
              )}
            </div>
          </Card>
        </>
      )}
      {section === 'after' && (
        <>
          <Card title={t('planner.after')}>
            <div className="flex flex-col gap-4">
              <TextField
                label={t('planner.published')}
                value={form.published}
                onChange={(event) => change({ published: event.target.value })}
              />
              {published === undefined && <p className="text-danger">{t('planner.badLink')}</p>}
              {published && <Published id={published} />}
              <TextArea
                label={t('planner.worked')}
                value={form.worked}
                onChange={(event) => change({ worked: event.target.value })}
              />
            </div>
          </Card>
        </>
      )}
      <div className="flex items-center gap-3">
        {nextSection && (
          <Button icon={ArrowRight} onClick={() => setSection(nextSection)}>
            {t('planner.nextPart', { name: t(`planner.section.${nextSection}.title`) })}
          </Button>
        )}
      </div>
      <footer className="border-line mt-4 border-t pt-4">
        <More label={t('niches.moreOptions')}>
          <div className="flex flex-col items-start gap-2">
            {topic && (
              <Link
                to={`/topics/topic/${topic.id}`}
                className="text-accent px-3 text-sm font-medium underline underline-offset-3"
              >
                {t('planner.toIdea')}
              </Link>
            )}
            <SaveFile
              name={form.title || 'video'}
              kind="md"
              content={() => draftToMarkdown(current, new Date())}
            >
              {t('common.exportMd')}
            </SaveFile>
            <ConfirmButton
              danger
              size="small"
              label={t('planner.delete')}
              question={t('planner.deleteAsk')}
              onConfirm={() => remove.mutate()}
            />
            {remove.isError && <ErrorText error={remove.error} />}
          </div>
        </More>
      </footer>
    </div>
  )
}

function Published({ id }: { id: string }) {
  const { t } = useTranslation()
  const format = useFormat()
  const { rows } = useKnownRows([id])
  const load = useJob((_: void, options) => backend.loadVideos([id], options))
  const video = rows[0]?.video
  return (
    <div className="flex flex-col items-start gap-3">
      {video && (
        <p>
          {t('video.views')}: {format.number(video.views)} ·{' '}
          {t('video.source', { date: format.date(video.fetchedAt) })}
        </p>
      )}
      {!load.isPending && (
        <Button look="secondary" onClick={() => load.mutate()}>
          {t('planner.loadNumbers')}
        </Button>
      )}
      <JobStatus job={load} />
    </div>
  )
}
