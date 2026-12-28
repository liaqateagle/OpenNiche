import { useQuery } from '@tanstack/react-query'
import { Check, Plus, Search, Sparkles, ThumbsDown, ThumbsUp, Trash2, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import {
  toAiVideo,
  useAi,
  useAnalyticsOn,
  useFormat,
  useJob,
  useKnownRows,
  useRecord,
  useRecords,
} from '../../app/hooks'
import { useAction, useQuota } from '../../app/queries'
import { ConfirmButton } from '../../components/ConfirmButton'
import { JobStatus } from '../../components/JobStatus'
import { PageHeader } from '../../components/PageHeader'
import { SaveFile } from '../../components/SaveFile'
import { ErrorState, ErrorText, Loading } from '../../components/states'
import { Button, Checkbox, List, More, Tag, TextField } from '../../components/ui'
import { VideoList } from '../../components/VideoList'
import { expandSearches, findNiches, type CreatorProfile } from '../../core/ai/tasks'
import { backend, toBackendError } from '../../core/backend'
import { projectToFile } from '../../core/export'
import type { VideoRow } from '../../core/filters'
import {
  asJson,
  depths,
  nicheDetailsSchema,
  records,
  type Niche,
  type Project,
  type ProjectDetails,
} from '../../core/records'
import { AiButton, AiLabel } from '../ai/AiGate'
import { Phrases } from './Estimates'
import { NicheCompare } from './NicheCompare'

/** Fewer videos than this give no good niches. */
const ENOUGH = 20

const stages = ['searches', 'videos', 'niches'] as const
type Stage = (typeof stages)[number]

export function ResearchPage() {
  const id = Number(useParams().id)
  const { item: project, missing, ...projects } = useRecord('projects', id)
  const niches = useRecords('niches', { column: 'project_id', value: id })
  const videos = useQuery({
    queryKey: ['project-videos', id],
    queryFn: () => backend.projectVideos(id),
  })
  if (projects.isError) {
    return <ErrorState error={projects.error} onRetry={() => void projects.refetch()} />
  }
  if (missing) return <Navigate to="/niches" replace />
  if (!project || !niches.data || !videos.data) return <Loading />
  return <Research key={id} project={project} niches={niches.data} videoIds={videos.data} />
}

const toProfile = ({ goal, region, details }: Project): CreatorProfile => ({
  interest: goal,
  style: details.style,
  ...(region && { region }),
  ...(details.audience && { audience: details.audience }),
  ...(details.budget && { budget: details.budget }),
  ...(details.skills && { skills: details.skills }),
  ...(details.timePerWeek && { timePerWeek: details.timePerWeek }),
  ...(details.avoid && { avoid: details.avoid }),
})

const saveDetails = (project: Project, part: Partial<ProjectDetails>) =>
  records.save('projects', [
    { id: project.id, fields: { details: asJson({ ...project.details, ...part }) } },
  ])

/** One step on the screen at a time, each with one main button. */
function Research({
  project,
  niches,
  videoIds,
}: {
  project: Project
  niches: Niche[]
  videoIds: string[]
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const topics = useRecords('topics').data ?? []
  const { rows } = useKnownRows(videoIds)
  // People come back to where they stopped.
  const [stage, setStage] = useState<Stage>(
    niches.length > 0 ? 'niches' : videoIds.length > 0 ? 'videos' : 'searches',
  )
  const reached = { searches: true, videos: rows.length > 0, niches: niches.length > 0 }
  const remove = useAction(async () => {
    await records.remove('projects', [project.id])
    await navigate('/niches')
  })
  return (
    <>
      <PageHeader
        section="niche"
        title={project.name}
        back={{ to: '/niches', text: t('nav.niches') }}
      />
      <nav aria-label={t('niches.steps')} className="mb-8">
        <ol className="grid grid-cols-3 gap-3">
          {stages.map((name, index) => {
            const done = reached[name] && stages.indexOf(stage) > index
            return (
              <li key={name}>
                <button
                  type="button"
                  aria-current={stage === name ? 'step' : undefined}
                  disabled={!reached[name]}
                  onClick={() => setStage(name)}
                  className="border-line bg-surface aria-[current=step]:border-accent aria-[current=step]:shadow-lift disabled:text-muted flex w-full items-center gap-3 rounded-2xl border-2 p-4 text-start disabled:cursor-not-allowed"
                >
                  <span
                    className={`grid size-9 shrink-0 place-items-center rounded-full font-bold ${
                      stage === name || done ? 'bg-accent text-on-accent' : 'bg-hover'
                    }`}
                  >
                    {done ? <Check aria-hidden className="size-5" /> : index + 1}
                  </span>
                  <span className="font-semibold">{t(`niches.stage.${name}`)}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      {stage === 'searches' && (
        <Searches project={project} found={rows.length} onNext={() => setStage('videos')} />
      )}
      {stage === 'videos' && (
        <Videos
          project={project}
          rows={rows}
          onBack={() => setStage('searches')}
          onNext={() => setStage('niches')}
        />
      )}
      {stage === 'niches' && (
        <Review
          project={project}
          niches={niches}
          projectRows={rows}
          onMore={() => setStage('videos')}
        />
      )}

      <footer className="border-line mt-12 border-t pt-4">
        <More label={t('niches.options')}>
          <div className="flex flex-col items-start gap-2">
            <SaveFile
              name={project.name}
              kind="json"
              content={() => projectToFile(project, niches, topics)}
            >
              {t('niches.share')}
            </SaveFile>
            <p className="text-muted text-sm">{t('niches.shareNote')}</p>
            <ConfirmButton
              danger
              size="small"
              label={t('niches.deleteProject')}
              question={t('niches.deleteProjectAsk')}
              onConfirm={() => remove.mutate()}
            />
            {remove.isError && <ErrorText error={remove.error} />}
          </div>
        </More>
      </footer>
    </>
  )
}

function StageText({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h2 className="text-2xl font-semibold">{title}</h2>
      <p className="text-muted mt-1 max-w-2xl text-lg">{text}</p>
    </div>
  )
}

function Searches({
  project,
  found,
  onNext,
}: {
  project: Project
  found: number
  onNext: () => void
}) {
  const { t } = useTranslation()
  const { languages } = useAi(project.language)
  const quota = useQuota().data
  const [searches, setSearches] = useState(
    project.details.searches.length > 0
      ? project.details.searches
      : [{ text: project.goal, reason: '' }],
  )
  const [problems, setProblems] = useState<{ search: string; error: unknown }[]>([])

  const suggest = useJob(async (_: void, options) => {
    const count = depths[project.details.depth]
    const result = await expandSearches(toProfile(project), count, languages, options)
    setSearches(result.searches)
    await saveDetails(project, { searches: result.searches })
  })

  const wanted = searches.map((s) => ({ ...s, text: s.text.trim() })).filter((s) => s.text)
  const collect = useJob(async (_: void, options) => {
    setProblems([])
    await saveDetails(project, { searches: wanted })
    let failed = 0
    for (const [index, { text }] of wanted.entries()) {
      try {
        await backend.search(
          {
            query: text,
            filters: {
              pages: 1,
              ...(project.region && { region: project.region }),
              ...(project.language && { language: project.language }),
            },
            refresh: false,
            project: project.id,
          },
          {
            signal: options.signal,
            // One search has one page here, so the searches are what is counted.
            onProgress: (progress) =>
              options.onProgress(
                progress.step === 'searching'
                  ? { step: 'searching', done: index, total: wanted.length }
                  : progress,
              ),
          },
        )
      } catch (error) {
        // One search that fails does not lose the others.
        if (toBackendError(error).code === 'cancelled') throw error
        failed++
        setProblems((old) => [...old, { search: text, error }])
      }
    }
    return failed
  })
  const change = (index: number, text: string) =>
    setSearches(searches.map((s, i) => (i === index ? { ...s, text } : s)))

  return (
    <section className="flex flex-col gap-6">
      <StageText title={t('niches.searchesTitle')} text={t('niches.searchesText')} />
      <div className="bg-niche text-on-niche flex flex-wrap items-center gap-4 rounded-2xl p-5">
        <Sparkles aria-hidden className="size-8 shrink-0" />
        <p className="min-w-60 flex-1 font-medium">{t('niches.suggestText')}</p>
        <AiButton
          look="secondary"
          icon={Sparkles}
          job={suggest}
          onRun={() => suggest.mutate()}
          disabled={collect.isPending}
        >
          {t('niches.suggest')}
        </AiButton>
      </div>
      <ul className="flex flex-col gap-3">
        {searches.map((search, index) => (
          <li
            key={index}
            className="border-line bg-surface shadow-lift flex items-start gap-3 rounded-2xl border p-4"
          >
            <TextField
              hideLabel
              className="flex-1"
              label={t('niches.search', { number: index + 1 })}
              hint={search.reason || undefined}
              placeholder={t('niches.searchPlaceholder')}
              maxLength={200}
              value={search.text}
              onChange={(event) => change(index, event.target.value)}
            />
            <Button
              look="danger"
              icon={Trash2}
              className="px-3"
              title={t('common.remove')}
              aria-label={`${t('common.remove')}: ${search.text}`}
              onClick={() => setSearches(searches.filter((_, i) => i !== index))}
            />
          </li>
        ))}
      </ul>
      <Button
        look="quiet"
        icon={Plus}
        className="self-start"
        disabled={searches.length >= 20}
        onClick={() => setSearches([...searches, { text: '', reason: '' }])}
      >
        {t('niches.addSearch')}
      </Button>

      {problems.length > 0 && !collect.isPending && (
        <div className="border-danger bg-surface flex flex-col gap-3 rounded-2xl border p-5">
          {problems.map(({ search, error }) => (
            <div key={search}>
              <p>{t('niches.failed', { search })}</p>
              <ErrorText error={error} />
            </div>
          ))}
        </div>
      )}
      {collect.isPending || collect.isError ? <JobStatus job={collect} /> : null}
      {!collect.isPending && (
        <div className="flex flex-wrap items-center gap-4">
          <Button
            icon={Search}
            disabled={wanted.length === 0 || suggest.isPending}
            onClick={() =>
              collect.mutate(undefined, { onSuccess: (failed) => failed === 0 && onNext() })
            }
          >
            {t('niches.collect')}
          </Button>
          {found > 0 && (
            <Button look="secondary" onClick={onNext}>
              {t('niches.continue', { count: found })}
            </Button>
          )}
          {quota && (
            <p className="text-muted text-sm">
              {t('niches.cost', {
                count: wanted.length,
                left: Math.max(0, quota.searchLimit - quota.searches),
              })}
            </p>
          )}
        </div>
      )}
    </section>
  )
}

function Videos({
  project,
  rows,
  onBack,
  onNext,
}: {
  project: Project
  rows: VideoRow[]
  onBack: () => void
  onNext: () => void
}) {
  const { t } = useTranslation()
  const { provider, languages } = useAi(project.language)
  const analytics = useAnalyticsOn()
  const [own, setOwn] = useState('')
  const enough = rows.length >= ENOUGH
  const find = useJob(async (_: void, options) => {
    const result = await findNiches(
      toProfile(project),
      rows.map(toAiVideo),
      provider,
      languages,
      options,
    )
    await records.save(
      'niches',
      result.niches.map((niche) => ({
        fields: {
          project_id: project.id,
          name: niche.name,
          description: niche.description,
          audience: niche.audience,
          reason: niche.fit,
          source: 'ai',
          details: asJson(nicheDetailsSchema.parse(niche)),
        },
        evidence: niche.evidence,
      })),
    )
    const run = {
      at: new Date().toISOString(),
      provider: result.provider,
      model: result.model,
      promptVersion: result.promptVersion,
      ...result.coverage,
      found: result.niches.length,
    }
    await saveDetails(project, { runs: [run, ...project.details.runs].slice(0, 20) })
  })
  const add = useAction(() =>
    records.save('niches', [{ fields: { project_id: project.id, name: own.trim() } }]),
  )
  return (
    <section className="flex flex-col gap-6">
      <StageText
        title={t('niches.found', { count: rows.length })}
        text={t(enough ? 'niches.videosText' : 'niches.tooFew')}
      />
      {enough ? (
        <div className="bg-niche text-on-niche flex flex-wrap items-center gap-4 rounded-2xl p-5">
          <Sparkles aria-hidden className="size-8 shrink-0" />
          <p className="min-w-60 flex-1 font-medium">{t('niches.findText')}</p>
          <AiButton
            icon={Sparkles}
            job={find}
            onRun={() => find.mutate(undefined, { onSuccess: onNext })}
          >
            {t('niches.find')}
          </AiButton>
        </div>
      ) : (
        <Button className="self-start" onClick={onBack}>
          {t('niches.moreSearches')}
        </Button>
      )}
      <More label={t('niches.withoutAi')}>
        <form
          className="flex max-w-xl items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            add.mutate(undefined, { onSuccess: onNext })
          }}
        >
          <TextField
            className="flex-1"
            label={t('niches.ownName')}
            maxLength={200}
            value={own}
            onChange={(event) => setOwn(event.target.value)}
          />
          <Button type="submit" look="secondary" disabled={!own.trim() || add.isPending}>
            {t('niches.addOwn')}
          </Button>
        </form>
        {add.isError && <ErrorText error={add.error} />}
      </More>
      {analytics && <Phrases rows={rows} />}
      <VideoList rows={rows} />
    </section>
  )
}

function Review({
  project,
  niches,
  projectRows,
  onMore,
}: {
  project: Project
  niches: Niche[]
  projectRows: VideoRow[]
  onMore: () => void
}) {
  const { t } = useTranslation()
  const format = useFormat()
  const topics = useRecords('topics').data ?? []
  const [selected, setSelected] = useState<number[]>([])
  const [comparing, setComparing] = useState(false)
  const [rejected, setRejected] = useState(false)
  const setStatus = useAction((row: { id: number; status: Niche['status'] }) =>
    records.save('niches', [{ id: row.id, fields: { status: row.status } }]),
  )
  const merge = useAction(async (parts: Niche[]) => {
    const [first, ...others] = parts
    if (!first) return
    const moved = topics.filter((topic) => others.some((niche) => niche.id === topic.niche_id))
    await records.save(
      'topics',
      moved.map((topic) => ({ id: topic.id, fields: { niche_id: first.id } })),
    )
    const notes = parts.map((niche) => niche.notes).filter(Boolean)
    await records.change(
      'niches',
      [
        {
          id: first.id,
          fields: { name: parts.map((niche) => niche.name).join(' + '), notes: notes.join('\n') },
          evidence: [...new Set(parts.flatMap((niche) => niche.evidence))],
        },
      ],
      others.map((niche) => niche.id),
    )
    setSelected([])
    setComparing(false)
  })

  const order = { shortlisted: 0, new: 1, rejected: 2 }
  const shown = niches
    .filter((niche) => rejected || niche.status !== 'rejected')
    .sort((a, b) => order[a.status] - order[b.status] || a.id - b.id)
  const chosen = selected.flatMap((id) => niches.find((niche) => niche.id === id) ?? [])
  const hidden = niches.filter((niche) => niche.status === 'rejected').length
  const { runs } = project.details

  return (
    <section className="flex flex-col gap-6">
      <StageText title={t('niches.reviewTitle')} text={t('niches.reviewText')} />
      {setStatus.isError && <ErrorText error={setStatus.error} />}
      {merge.isError && <ErrorText error={merge.error} />}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] gap-5">
        {shown.map((niche) => (
          <li
            key={niche.id}
            className={`bg-surface shadow-lift flex flex-col gap-3 rounded-2xl border-2 p-5 ${
              niche.status === 'shortlisted' ? 'border-accent' : 'border-line'
            } ${niche.status === 'rejected' ? 'border-dashed' : ''}`}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-lg leading-snug font-semibold">
                <Link to={`/niches/${niche.id}`} className="hover:underline">
                  {niche.name}
                </Link>
              </h3>
              {niche.status !== 'new' && <Tag>{t(`niches.status.${niche.status}`)}</Tag>}
            </div>
            <p>{niche.description}</p>
            {niche.audience && (
              <p className="text-muted text-sm">
                <span className="font-semibold">{t('niches.audience')}:</span> {niche.audience}
              </p>
            )}
            <p className="text-muted text-sm">
              {t('aiTest.evidence', { count: niche.evidence.length })}
            </p>
            <div className="mt-auto flex flex-wrap items-center gap-1 pt-2">
              {niche.status === 'new' ? (
                <>
                  <Button
                    look="secondary"
                    size="small"
                    icon={ThumbsUp}
                    aria-label={`${t('niches.shortlist')}: ${niche.name}`}
                    onClick={() => setStatus.mutate({ id: niche.id, status: 'shortlisted' })}
                  >
                    {t('niches.shortlist')}
                  </Button>
                  <Button
                    look="quiet"
                    size="small"
                    icon={ThumbsDown}
                    aria-label={`${t('niches.reject')}: ${niche.name}`}
                    onClick={() => setStatus.mutate({ id: niche.id, status: 'rejected' })}
                  >
                    {t('niches.reject')}
                  </Button>
                </>
              ) : (
                <Button
                  look="quiet"
                  size="small"
                  icon={Undo2}
                  onClick={() => setStatus.mutate({ id: niche.id, status: 'new' })}
                >
                  {t('niches.restore')}
                </Button>
              )}
              <Link
                to={`/niches/${niche.id}`}
                aria-label={`${t('niches.openNiche')}: ${niche.name}`}
                className="text-accent hover:bg-hover ms-auto rounded-lg px-3 py-1.5 text-sm font-semibold"
              >
                {t('niches.openNiche')}
              </Link>
            </div>
            {niches.length > 1 && (
              <label className="border-line text-muted flex items-center gap-2 border-t pt-3 text-sm">
                <input
                  type="checkbox"
                  className="accent-accent size-4"
                  aria-label={t('niches.select', { name: niche.name })}
                  checked={selected.includes(niche.id)}
                  onChange={(event) =>
                    setSelected(
                      event.target.checked
                        ? [...selected, niche.id]
                        : selected.filter((id) => id !== niche.id),
                    )
                  }
                />
                {t('niches.tick')}
              </label>
            )}
          </li>
        ))}
      </ul>
      {shown.some((niche) => niche.source === 'ai') && <AiLabel />}

      {chosen.length > 0 && (
        <div className="border-accent bg-surface shadow-lift sticky bottom-4 z-20 flex flex-wrap items-center gap-3 rounded-2xl border-2 p-4">
          <p className="me-auto font-semibold">
            {chosen.length === 1
              ? t('niches.tickMore')
              : t('niches.ticked', { count: chosen.length })}
          </p>
          {chosen.length > 1 && (
            <>
              <Button
                size="small"
                disabled={chosen.length > 3}
                onClick={() => setComparing(!comparing)}
              >
                {t(comparing ? 'niches.compareClose' : 'niches.compare')}
              </Button>
              <ConfirmButton
                size="small"
                label={t('niches.merge')}
                question={t('niches.mergeAsk')}
                disabled={merge.isPending}
                onConfirm={() => merge.mutate(chosen)}
              />
            </>
          )}
        </div>
      )}
      {comparing && chosen.length >= 2 && (
        <NicheCompare niches={chosen.slice(0, 3)} projectRows={projectRows} />
      )}

      <div className="flex flex-wrap items-center gap-4">
        <Button look="secondary" icon={Sparkles} onClick={onMore}>
          {t('niches.findMore')}
        </Button>
        {hidden > 0 && (
          <Checkbox
            label={t('niches.showRejected', { count: hidden })}
            checked={rejected}
            onChange={(event) => setRejected(event.target.checked)}
          />
        )}
      </div>
      {runs.length > 0 && (
        <More label={t('niches.history')}>
          <List items={runs.map((run) => t('niches.run', { ...run, date: format.date(run.at) }))} />
        </More>
      )}
    </section>
  )
}
