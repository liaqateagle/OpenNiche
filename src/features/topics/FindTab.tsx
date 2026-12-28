import { useQuery } from '@tanstack/react-query'
import { Bookmark } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router'
import { toAiVideo, useAi, useJob, useKnownRows, useRecords } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { ErrorText, SuccessText } from '../../components/states'
import { Button, Choice, More, Select, TextField } from '../../components/ui'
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
  const navigate = useNavigate()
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
      <div className="border-line bg-surface shadow-lift flex flex-col gap-6 rounded-2xl border p-7">
        <Choice
          label={t('topics.from')}
          name="from"
          value={from}
          onChange={setFrom}
          options={[
            { value: 'niche', title: t('topics.fromNiche'), text: t('topics.fromNicheText') },
            { value: 'keyword', title: t('topics.fromKeyword'), text: t('topics.keywordNote') },
          ]}
        />
        {from === 'niche' ? (
          niches.length === 0 ? (
            <p>
              {t('topics.noNiches')}{' '}
              <Link to="/niches" className="text-accent font-medium underline underline-offset-3">
                {t('nav.niches')}
              </Link>
            </p>
          ) : (
            <Select
              label={t('topics.whichNiche')}
              value={nicheId}
              onChange={(event) => setNicheId(event.target.value)}
              options={[
                ['', t('topics.chooseNiche')],
                ...niches
                  .filter((n) => n.status !== 'rejected')
                  .map((n) => [n.id, n.name] as const),
              ]}
            />
          )
        ) : (
          <TextField
            label={t('topics.keyword')}
            placeholder={t('library.placeholder')}
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
        )}
        <More label={t('library.more')}>
          <div className="grid grid-cols-2 gap-4">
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
            <TextField
              label={t('topics.format')}
              placeholder={t('topics.formatHint')}
              value={format}
              onChange={(event) => setFormat(event.target.value)}
            />
          </div>
        </More>
        <div className="flex flex-col gap-2">
          <AiButton job={find} onRun={() => find.mutate()} disabled={rows.length < MIN_VIDEOS}>
            {t('topics.find', { count })}
          </AiButton>
          {(niche || keyword.trim()) && (
            <p className="text-muted text-sm">
              {rows.length < MIN_VIDEOS
                ? t('topics.tooFew')
                : t('topics.using', { count: rows.length })}
            </p>
          )}
        </div>
      </div>

      {keep.isSuccess && topics.length === 0 && (
        <div className="flex flex-wrap items-center gap-4">
          <SuccessText>{t('topics.kept')}</SuccessText>
          <Button look="secondary" onClick={() => void navigate('/topics/board')}>
            {t('topics.toBoard')}
          </Button>
        </div>
      )}
      {topics.length > 0 && !find.isPending && (
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="text-2xl font-semibold">{t('topics.resultTitle')}</h2>
            <p className="text-muted">{t('topics.resultText')}</p>
          </div>
          <AiLabel coverage={find.data?.coverage} />
          <ul className="flex flex-col gap-4">
            {topics.map((topic, index) => {
              const similar = nearlySame(topic.title, [
                ...saved.map((other) => other.title),
                ...rows.map(({ video }) => video.title),
              ])[0]
              return (
                <li
                  key={index}
                  className="border-line bg-surface shadow-lift has-checked:border-accent rounded-2xl border-2 p-5"
                >
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      className="accent-accent mt-1 size-5 shrink-0"
                      aria-label={t('topics.keepOne', { title: topic.title })}
                      checked={selected.has(index)}
                      onChange={(event) => {
                        const next = new Set(selected)
                        if (event.target.checked) next.add(index)
                        else next.delete(index)
                        setSelected(next)
                      }}
                    />
                    <span className="font-display text-lg leading-snug font-semibold">
                      {topic.title}
                    </span>
                  </label>
                  {similar && (
                    <p className="text-danger mt-1">{t('topics.similar', { title: similar })}</p>
                  )}
                  <p className="ms-8 mt-1">{topic.angle}</p>
                  <div className="ms-8 mt-2">
                    <More label={t('topics.details')}>
                      <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2">
                        {(
                          [
                            ['question', topic.question],
                            ['hook', topic.hook],
                            ['difference', topic.difference],
                            ['effort', t(`topics.efforts.${topic.effort}`)],
                          ] as const
                        ).map(([name, value]) => (
                          <div key={name} className="contents">
                            <dt className="font-semibold">{t(`topics.${name}`)}</dt>
                            <dd>{value}</dd>
                          </div>
                        ))}
                      </dl>
                      <h3 className="mt-4 mb-2 font-semibold">{t('common.evidence')}</h3>
                      <Evidence ids={topic.evidence} rows={rows} />
                    </More>
                  </div>
                </li>
              )
            })}
          </ul>
          {keep.isError && <ErrorText error={keep.error} />}
          <div className="border-accent bg-surface shadow-lift sticky bottom-4 flex items-center gap-4 rounded-2xl border-2 p-4">
            <p className="me-auto font-semibold">
              {t('selection.count', { count: selected.size })}
            </p>
            <Button
              icon={Bookmark}
              disabled={selected.size === 0 || keep.isPending}
              onClick={() => keep.mutate()}
            >
              {t('topics.keep')}
            </Button>
          </div>
        </section>
      )}
    </div>
  )
}
