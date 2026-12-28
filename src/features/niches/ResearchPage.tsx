import { useQuery } from '@tanstack/react-query'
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
import { SaveFile } from '../../components/SaveFile'
import { ErrorState, ErrorText, Loading } from '../../components/states'
import { Button, Checkbox, List, PageTitle, Tag, TextField } from '../../components/ui'
import { VideoTable } from '../../components/VideoTable'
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
import { NicheCompare } from './NicheCompare'
import { Phrases } from './Estimates'

/** Fewer videos than this give no good niches. */
const ENOUGH = 20

export function ResearchPage() {
  const id = Number(useParams().id)
  const { item: project, missing, ...projects } = useRecord('projects', id)
  if (projects.isError) {
    return <ErrorState error={projects.error} onRetry={() => void projects.refetch()} />
  }
  if (missing) return <Navigate to="/niches" replace />
  if (!project) return <Loading />
  return <Research key={id} project={project} />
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

function Research({ project }: { project: Project }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const niches = useRecords('niches', { column: 'project_id', value: project.id })
  const topics = useRecords('topics').data ?? []
  const ids = useQuery({
    queryKey: ['project-videos', project.id],
    queryFn: () => backend.projectVideos(project.id),
  })
  const { rows } = useKnownRows(ids.data ?? [])
  const remove = useAction(async () => {
    await records.remove('projects', [project.id])
    await navigate('/niches')
  })
  return (
    <div className="flex flex-col gap-8">
      <div>
        <Link to="/niches" className="text-muted hover:underline">
          {t('nav.niches')}
        </Link>
        <PageTitle>{project.name}</PageTitle>
      </div>
      <Searches project={project} />
      <Found rows={rows} />
      {rows.length > 0 && <Find project={project} rows={rows} />}
      {niches.isError && <ErrorState error={niches.error} />}
      <Review project={project} niches={niches.data ?? []} projectRows={rows} />
      <section className="border-line flex flex-col items-start gap-3 border-t pt-6">
        <div className="flex flex-wrap gap-3">
          <SaveFile
            name={project.name}
            kind="json"
            content={() => projectToFile(project, niches.data ?? [], topics)}
          >
            {t('niches.share')}
          </SaveFile>
          <ConfirmButton
            danger
            label={t('niches.deleteProject')}
            question={t('niches.deleteProjectAsk')}
            onConfirm={() => remove.mutate()}
          />
        </div>
        <p className="text-muted text-sm">{t('niches.shareNote')}</p>
        {remove.isError && <ErrorText error={remove.error} />}
      </section>
    </div>
  )
}

function Searches({ project }: { project: Project }) {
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
        setProblems((old) => [...old, { search: text, error }])
      }
    }
  })
  const change = (index: number, text: string) =>
    setSearches(searches.map((s, i) => (i === index ? { ...s, text } : s)))

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">{t('niches.step1')}</h2>
      <p className="text-muted">{t('niches.step1Text')}</p>
      <AiButton job={suggest} onRun={() => suggest.mutate()} disabled={collect.isPending}>
        {t('niches.suggest')}
      </AiButton>
      <ul className="flex max-w-3xl flex-col gap-3">
        {searches.map((search, index) => (
          <li key={index} className="flex items-end gap-3">
            <TextField
              className="flex-1"
              label={t('niches.search', { number: index + 1 })}
              hint={search.reason || undefined}
              maxLength={200}
              value={search.text}
              onChange={(event) => change(index, event.target.value)}
            />
            <Button
              look="secondary"
              aria-label={`${t('common.remove')}: ${search.text}`}
              onClick={() => setSearches(searches.filter((_, i) => i !== index))}
            >
              {t('common.remove')}
            </Button>
          </li>
        ))}
      </ul>
      <Button
        look="secondary"
        className="self-start"
        disabled={searches.length >= 20}
        onClick={() => setSearches([...searches, { text: '', reason: '' }])}
      >
        {t('niches.addSearch')}
      </Button>
      {quota && (
        <p className="text-muted text-sm">
          {t('niches.cost', {
            count: wanted.length,
            left: Math.max(0, quota.searchLimit - quota.searches),
          })}
        </p>
      )}
      {!collect.isPending && (
        <Button
          className="self-start"
          disabled={wanted.length === 0 || suggest.isPending}
          onClick={() => collect.mutate()}
        >
          {t('niches.collect')}
        </Button>
      )}
      <JobStatus job={collect} />
      {problems.map(({ search, error }) => (
        <div key={search}>
          <p>{t('niches.failed', { search })}</p>
          <ErrorText error={error} />
        </div>
      ))}
    </section>
  )
}

function Found({ rows }: { rows: VideoRow[] }) {
  const { t } = useTranslation()
  const analytics = useAnalyticsOn()
  if (rows.length === 0) return null
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">{t('niches.step2')}</h2>
      <p>{t('niches.found', { count: rows.length })}</p>
      {rows.length < ENOUGH && <p className="font-medium">{t('niches.tooFew')}</p>}
      <details>
        <summary className="text-accent cursor-pointer">{t('niches.showVideos')}</summary>
        <div className="mt-4">
          <VideoTable rows={rows} />
        </div>
      </details>
      {analytics && <Phrases rows={rows} />}
    </section>
  )
}

function Find({ project, rows }: { project: Project; rows: VideoRow[] }) {
  const { t } = useTranslation()
  const format = useFormat()
  const { provider, languages } = useAi(project.language)
  const [own, setOwn] = useState('')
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
    return result
  })
  const add = useAction(() =>
    records.save('niches', [{ fields: { project_id: project.id, name: own.trim() } }]),
  )
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">{t('niches.step3')}</h2>
      <AiButton job={find} onRun={() => find.mutate()} disabled={rows.length < ENOUGH}>
        {t('niches.find')}
      </AiButton>
      {find.data && <AiLabel coverage={find.data.coverage} />}
      {!!find.data?.unsupported && (
        <p>{t('niches.unsupported', { count: find.data.unsupported })}</p>
      )}
      {project.details.runs.length > 0 && (
        <details>
          <summary className="text-accent cursor-pointer text-sm">{t('niches.history')}</summary>
          <List
            items={project.details.runs.map((run) =>
              t('niches.run', { ...run, date: format.date(run.at) }),
            )}
          />
        </details>
      )}
      <form
        className="flex max-w-xl items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          add.mutate(undefined, { onSuccess: () => setOwn('') })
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
    </section>
  )
}

function Review({
  project,
  niches,
  projectRows,
}: {
  project: Project
  niches: Niche[]
  projectRows: VideoRow[]
}) {
  const { t } = useTranslation()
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
  if (niches.length === 0) return null

  const order = { shortlisted: 0, new: 1, rejected: 2 }
  const shown = niches
    .filter((niche) => rejected || niche.status !== 'rejected')
    .sort((a, b) => order[a.status] - order[b.status] || a.id - b.id)
  const chosen = selected.flatMap((id) => niches.find((niche) => niche.id === id) ?? [])

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">{t('niches.step4')}</h2>
      <p className="text-muted">{t('niches.reviewText')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          look="secondary"
          disabled={chosen.length < 2 || chosen.length > 3}
          onClick={() => setComparing(!comparing)}
        >
          {t('niches.compare')}
        </Button>
        <ConfirmButton
          label={t('niches.merge')}
          question={t('niches.mergeAsk')}
          disabled={chosen.length < 2 || merge.isPending}
          onConfirm={() => merge.mutate(chosen)}
        />
        <Checkbox
          label={t('niches.showRejected')}
          checked={rejected}
          onChange={(event) => setRejected(event.target.checked)}
        />
      </div>
      {setStatus.isError && <ErrorText error={setStatus.error} />}
      {merge.isError && <ErrorText error={merge.error} />}
      {comparing && chosen.length >= 2 && (
        <NicheCompare niches={chosen} project={project} projectRows={projectRows} />
      )}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] gap-4">
        {shown.map((niche) => (
          <li
            key={niche.id}
            className="border-line bg-surface flex flex-col gap-2 rounded-lg border p-4"
          >
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                className="accent-accent mt-1.5"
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
              <Link to={`/niches/${niche.id}`} className="font-semibold hover:underline">
                {niche.name}
              </Link>
            </div>
            <p className="flex flex-wrap gap-2">
              <Tag>{t(`niches.status.${niche.status}`)}</Tag>
              {niche.source === 'ai' && <Tag>{t('niches.ai')}</Tag>}
            </p>
            <p>{niche.description}</p>
            <p className="text-muted text-sm">
              {t('aiTest.evidence', { count: niche.evidence.length })}
            </p>
            <div className="mt-auto flex gap-3 pt-2">
              {niche.status === 'new' ? (
                <>
                  <Button
                    look="secondary"
                    onClick={() => setStatus.mutate({ id: niche.id, status: 'shortlisted' })}
                  >
                    {t('niches.shortlist')}
                  </Button>
                  <Button
                    look="secondary"
                    onClick={() => setStatus.mutate({ id: niche.id, status: 'rejected' })}
                  >
                    {t('niches.reject')}
                  </Button>
                </>
              ) : (
                <Button
                  look="secondary"
                  onClick={() => setStatus.mutate({ id: niche.id, status: 'new' })}
                >
                  {t('niches.restore')}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {shown.some((niche) => niche.source === 'ai') && <AiLabel />}
    </section>
  )
}
