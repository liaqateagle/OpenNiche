import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { toAiVideo, useAi, useJob, useKnownRows, useRecords } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { ErrorText, SuccessText } from '../../components/states'
import { Button, Card, Select, TextField } from '../../components/ui'
import { Evidence } from '../../components/VideoTable'
import { findTopics, type TopicRequest } from '../../core/ai/tasks'
import { backend } from '../../core/backend'
import { asJson, records } from '../../core/records'
import { nearlySame } from '../../core/text'
import { AiButton, AiLabel } from '../ai/AiGate'

const MIN_VIDEOS = 5

interface Start {
  niche?: number
  /** Videos chosen on another screen, such as a channel page. */
  videos?: string[]
  keyword?: string
}

export function FindTab() {
  const { t } = useTranslation()
  const start = (useLocation().state ?? {}) as Start
  const niches = useRecords('niches').data ?? []
  const projects = useRecords('projects').data ?? []
  const saved = useRecords('topics').data ?? []
  const [from, setFrom] = useState(start.keyword ? 'keyword' : 'niche')
  const [nicheId, setNicheId] = useState(String(start.niche ?? ''))
  const [keyword, setKeyword] = useState(start.keyword ?? '')
  const [count, setCount] = useState<TopicRequest['count']>(10)
  const [format, setFormat] = useState('')
  const [level, setLevel] = useState('any')
  const [timing, setTiming] = useState('any')
  const [selected, setSelected] = useState<Set<number>>(new Set())

  const niche = from === 'niche' ? niches.find((n) => n.id === Number(nicheId)) : undefined
  const project = projects.find((p) => p.id === niche?.project_id)
  const { provider, languages } = useAi(project?.language)

  // The evidence first, then other videos of the same research.
  const more = useQuery({
    queryKey: ['project-videos', project?.id],
    queryFn: () => backend.projectVideos(project?.id ?? 0),
    enabled: !!project,
  }).data
  const matches = useQuery({
    queryKey: ['match', keyword],
    queryFn: () => backend.matchVideos(keyword, 60),
    enabled: from === 'keyword' && keyword.trim().length > 2,
  }).data
  const ids =
    start.videos && start.keyword === keyword
      ? start.videos
      : from === 'keyword'
        ? (matches ?? [])
        : niche
          ? [...new Set([...niche.evidence, ...(more ?? [])])].slice(0, 80)
          : []
  const { rows } = useKnownRows(ids)

  const find = useJob(async (_: void, options) => {
    setSelected(new Set())
    const result = await findTopics(
      {
        niche: niche?.name ?? keyword.trim(),
        ...(niche?.description && { nicheDescription: niche.description }),
        ...(niche?.audience && { audience: niche.audience }),
        ...(project?.details.avoid && { avoid: project.details.avoid }),
        count,
        ...(format.trim() && { format: format.trim() }),
        ...(level !== 'any' && { viewerLevel: level as 'beginner' }),
        ...(timing !== 'any' && { timing: timing as 'evergreen' }),
      },
      rows.map(toAiVideo),
      provider,
      languages,
      options,
    )
    setSelected(new Set(result.topics.keys()))
    return result
  })
  const topics = find.data?.topics ?? []
  const keep = useAction(async () => {
    await records.save(
      'topics',
      topics
        .filter((_, index) => selected.has(index))
        .map((topic) => ({
          fields: {
            ...(niche && { niche_id: niche.id }),
            title: topic.title,
            angle: topic.angle,
            hook: topic.hook,
            outline: topic.outline.join('\n'),
            source: 'ai',
            details: asJson({
              question: topic.question,
              keywords: topic.keywords,
              difference: topic.difference,
              effort: topic.effort,
            }),
          },
          evidence: topic.evidence,
        })),
    )
    find.reset()
  })

  return (
    <div className="flex flex-col gap-6">
      <Card title={t('topics.tabs.find')}>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-4">
            <Select
              label={t('topics.from')}
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              options={[
                ['niche', t('topics.fromNiche')],
                ['keyword', t('topics.fromKeyword')],
              ]}
            />
            {from === 'niche' ? (
              <Select
                className="col-span-2"
                label={t('topics.filterNiche')}
                value={nicheId}
                onChange={(event) => setNicheId(event.target.value)}
                options={[
                  ['', t('library.chooseNiche')],
                  ...niches
                    .filter((n) => n.status !== 'rejected')
                    .map((n) => [n.id, n.name] as const),
                ]}
              />
            ) : (
              <TextField
                className="col-span-2"
                label={t('topics.keyword')}
                hint={t('topics.keywordNote')}
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
              />
            )}
            <Select
              label={t('topics.count')}
              value={count}
              onChange={(event) => setCount(Number(event.target.value) as TopicRequest['count'])}
              options={[
                [10, '10'],
                [20, '20'],
                [30, '30'],
              ]}
            />
            <Select
              label={t('topics.level')}
              value={level}
              onChange={(event) => setLevel(event.target.value)}
              options={(['any', 'beginner', 'intermediate', 'advanced'] as const).map((name) => [
                name,
                t(`topics.levels.${name}`),
              ])}
            />
            <Select
              label={t('topics.timing')}
              value={timing}
              onChange={(event) => setTiming(event.target.value)}
              options={(['any', 'evergreen', 'current'] as const).map((name) => [
                name,
                t(`topics.timings.${name}`),
              ])}
            />
          </div>
          <TextField
            label={t('topics.format')}
            hint={t('topics.formatHint')}
            value={format}
            onChange={(event) => setFormat(event.target.value)}
          />
          {from === 'niche' && !niche ? (
            <p className="text-muted">{t('topics.chooseNiche')}</p>
          ) : (
            <p className="text-muted">
              {t('topics.using', { count: rows.length })}{' '}
              {rows.length < MIN_VIDEOS && t('topics.tooFew')}
            </p>
          )}
          <AiButton job={find} onRun={() => find.mutate()} disabled={rows.length < MIN_VIDEOS}>
            {t('topics.find')}
          </AiButton>
        </div>
      </Card>

      {keep.isSuccess && topics.length === 0 && <SuccessText>{t('common.saved')}</SuccessText>}
      {topics.length > 0 && !find.isPending && (
        <section className="flex flex-col gap-4">
          <AiLabel coverage={find.data?.coverage} />
          <ul className="flex flex-col gap-4">
            {topics.map((topic, index) => {
              const similar = nearlySame(topic.title, [
                ...saved.map((other) => other.title),
                ...rows.map(({ video }) => video.title),
              ])[0]
              return (
                <li key={index} className="border-line bg-surface rounded-lg border p-5">
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      className="accent-accent mt-1.5"
                      aria-label={t('topics.keepOne', { title: topic.title })}
                      checked={selected.has(index)}
                      onChange={(event) => {
                        const next = new Set(selected)
                        if (event.target.checked) next.add(index)
                        else next.delete(index)
                        setSelected(next)
                      }}
                    />
                    <span className="font-semibold">{topic.title}</span>
                  </label>
                  {similar && (
                    <p className="text-danger mt-1">{t('topics.similar', { title: similar })}</p>
                  )}
                  <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                    {(
                      [
                        ['angle', topic.angle],
                        ['question', topic.question],
                        ['hook', topic.hook],
                        ['difference', topic.difference],
                        ['effort', t(`topics.efforts.${topic.effort}`)],
                      ] as const
                    ).map(([name, value]) => (
                      <div key={name} className="contents">
                        <dt className="text-muted">{t(`topics.${name}`)}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <details className="mt-3">
                    <summary className="text-accent cursor-pointer text-sm">
                      {t('common.evidence')}
                    </summary>
                    <div className="mt-3">
                      <Evidence ids={topic.evidence} rows={rows} />
                    </div>
                  </details>
                </li>
              )
            })}
          </ul>
          {keep.isError && <ErrorText error={keep.error} />}
          <Button
            className="self-start"
            disabled={selected.size === 0 || keep.isPending}
            onClick={() => keep.mutate()}
          >
            {t('topics.keep')}
          </Button>
        </section>
      )}
    </div>
  )
}
