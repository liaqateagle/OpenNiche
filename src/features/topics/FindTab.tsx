import { useQuery } from '@tanstack/react-query'
import { Bookmark, Clapperboard } from 'lucide-react'
import { useEffect, useEffectEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router'
import { useAi, useJob, useKnownRows, useMyNiche, useRecords } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { ErrorText, SuccessText } from '../../components/states'
import { Button, Choice, More, Select, TextField } from '../../components/ui'
import { Evidence } from '../../components/VideoTable'
import { findTopics, type TopicRequest } from '../../core/ai/tasks'
import { backend } from '../../core/backend'
import { startVideo, toAiVideo } from '../../core/flow'
import { asJson, records } from '../../core/records'
import { nearlySame } from '../../core/text'
import { AiButton, AiLabel } from '../ai/AiGate'

const MIN_VIDEOS = 5

interface Start {
  niche?: number
  /** Videos chosen on another screen, such as a channel page. */
  videos?: string[]
  keyword?: string
  /** Start at once, when the user already said "yes" on another screen. */
  auto?: boolean
}

export function FindTab() {
  const { t } = useTranslation()
  const start = (useLocation().state ?? {}) as Start
  const navigate = useNavigate()
  const niches = useRecords('niches').data ?? []
  const projects = useRecords('projects').data ?? []
  const saved = useRecords('topics').data ?? []
  const [from, setFrom] = useState(start.keyword ? 'keyword' : 'niche')
  const { niche: mine } = useMyNiche()
  const [chosenNiche, setNicheId] = useState(String(start.niche ?? ''))
  const nicheId = chosenNiche || String(mine?.id ?? '')
  const [changing, setChanging] = useState(false)
  const [keyword, setKeyword] = useState(start.keyword ?? '')
  const [count, setCount] = useState<TopicRequest['count']>(10)
  const [format, setFormat] = useState('')
  const [level, setLevel] = useState('any')
  const [timing, setTiming] = useState('any')

  const niche = from === 'niche' ? niches.find((n) => n.id === Number(nicheId)) : undefined
  const project = projects.find((p) => p.id === niche?.project_id)
  const { provider, languages, ready, noticeSeen } = useAi(project?.language)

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
    return result
  })
  // Runs once, as soon as the videos are here. The mark is removed, so that
  // coming back to this page does not use the AI again.
  const canRun = start.auto && rows.length >= MIN_VIDEOS && ready && noticeSeen && find.isIdle
  const autoRun = useEffectEvent(() => {
    void navigate('/topics/find', { replace: true, state: { niche: start.niche } })
    find.mutate()
  })
  useEffect(() => {
    if (canRun) autoRun()
  }, [canRun])

  const topics = find.data?.topics ?? []
  /** The number of each idea that was saved, by its place in the list. */
  const [kept, setKept] = useState<Record<number, number>>({})
  const keep = useAction(async (indexes: number[]) => {
    const wanted = indexes.filter((index) => !(index in kept))
    const ids = await records.save(
      'topics',
      wanted.flatMap((index) => {
        const topic = topics[index]
        if (!topic) return []
        return {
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
        }
      }),
    )
    const all: Record<number, number> = {
      ...kept,
      ...Object.fromEntries(wanted.map((index, i) => [index, ids[i] ?? 0])),
    }
    setKept(all)
    return all
  })
  const make = useAction(async (index: number) => {
    const all = await keep.mutateAsync([index])
    const topic = (await records.list('topics')).find((item) => item.id === all[index])
    if (topic) await navigate(`/planner/draft/${await startVideo(topic)}`)
  })
  const run = () => {
    setKept({})
    find.mutate()
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="border-line bg-surface shadow-lift flex flex-col gap-6 rounded-2xl border p-7">
        {niche && from === 'niche' && !changing ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="text-lg">
              {t('topics.forNiche')} <span className="font-semibold">{niche.name}</span>
            </p>
            <Button look="quiet" size="small" onClick={() => setChanging(true)}>
              {t('topics.changeNiche')}
            </Button>
          </div>
        ) : (
          <>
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
                  <Link
                    to="/niches"
                    className="text-accent font-medium underline underline-offset-3"
                  >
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
          </>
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
          <AiButton job={find} onRun={run} disabled={rows.length < MIN_VIDEOS}>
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

      {topics.length > 0 && !find.isPending && (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-semibold">{t('topics.resultTitle')}</h2>
              <p className="text-muted">{t('topics.resultText')}</p>
            </div>
            {Object.keys(kept).length < topics.length ? (
              <Button
                look="secondary"
                size="small"
                icon={Bookmark}
                disabled={keep.isPending}
                onClick={() => keep.mutate([...topics.keys()])}
              >
                {t('topics.keepAll')}
              </Button>
            ) : (
              <Button look="secondary" size="small" onClick={() => void navigate('/topics/board')}>
                {t('topics.toBoard')}
              </Button>
            )}
          </div>
          <AiLabel coverage={find.data?.coverage} />
          {keep.isError && <ErrorText error={keep.error} />}
          {make.isError && <ErrorText error={make.error} />}
          <ul className="flex flex-col gap-4">
            {topics.map((topic, index) => {
              const similar = nearlySame(topic.title, [
                ...saved.filter((other) => other.id !== kept[index]).map((other) => other.title),
                ...rows.map(({ video }) => video.title),
              ])[0]
              return (
                <li
                  key={index}
                  className="border-line bg-surface shadow-lift flex flex-col gap-3 rounded-2xl border p-6"
                >
                  <div>
                    <h3 className="text-xl leading-snug font-semibold">{topic.title}</h3>
                    <p className="mt-1">{topic.angle}</p>
                    {similar && (
                      <p className="text-danger mt-1 text-sm">
                        {t('topics.similar', { title: similar })}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="small"
                      icon={Clapperboard}
                      disabled={make.isPending}
                      aria-label={`${t('topics.make')}: ${topic.title}`}
                      onClick={() => make.mutate(index)}
                    >
                      {t('topics.make')}
                    </Button>
                    {index in kept ? (
                      <span className="px-3">
                        <SuccessText>{t('topics.kept')}</SuccessText>
                      </span>
                    ) : (
                      <Button
                        look="quiet"
                        size="small"
                        icon={Bookmark}
                        disabled={keep.isPending}
                        aria-label={`${t('topics.keep')}: ${topic.title}`}
                        onClick={() => keep.mutate([index])}
                      >
                        {t('topics.keep')}
                      </Button>
                    )}
                  </div>
                  <div>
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
        </section>
      )}
    </div>
  )
}
