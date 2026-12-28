import { Compass, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useMyNiche, useRecords } from '../../app/hooks'
import { useConnections, useSettings } from '../../app/queries'
import { SectionIcon, Steps, type Section } from '../../components/PageHeader'
import { Loading } from '../../components/states'
import { Button } from '../../components/ui'
import { nextPart } from '../../core/flow'
import { modelOf, type Settings } from '../../core/backend'
import type { Niche } from '../../core/records'
import { StartForm } from '../niches/StartForm'
import { VideoCard } from '../planner/VideoCard'
import { MakeVideo } from '../topics/MakeVideo'

/** Home always shows one next step: set up, find a niche, choose an idea, or go on with a video. */
export function HomePage() {
  const connections = useConnections()
  const settings = useSettings().data
  const { niche, isPending } = useMyNiche()
  const niches = useRecords('niches').data
  if (!settings || !connections.data || !niches || isPending) return <Loading />
  if (niche) return <Dashboard niche={niche} />
  return (
    <Welcome settings={settings} connected={connections.data.youtube !== 'none'} niches={niches} />
  )
}

function Welcome({
  settings,
  connected,
  niches,
}: {
  settings: Settings
  connected: boolean
  niches: Niche[]
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const aiReady = modelOf(settings, settings.ai_provider) !== ''
  const open = niches.filter((niche) => niche.status !== 'rejected')
  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="max-w-2xl text-4xl leading-tight font-bold">{t('home.title')}</h1>
        <p className="text-muted mt-2 max-w-2xl text-lg">{t('home.intro')}</p>
      </header>
      {!connected || !aiReady ? (
        <CallOut
          title={t('home.setupTitle')}
          text={t(connected ? 'home.setupAi' : 'home.setupYoutube')}
          button={t('home.setupButton')}
          onClick={() => void navigate(connected ? '/settings/ai' : '/settings/youtube')}
        />
      ) : (
        open.length > 0 && (
          <CallOut
            title={t('home.chooseTitle', { count: open.length })}
            text={open
              .slice(0, 4)
              .map((niche) => niche.name)
              .join(' · ')}
            button={t('home.chooseButton')}
            onClick={() => void navigate(`/niches/research/${open[0]?.project_id}`)}
          />
        )
      )}
      {open.length === 0 && (
        <>
          <Steps steps={[t('home.how1'), t('home.how2'), t('home.how3')]} />
          <StartForm />
        </>
      )}
    </div>
  )
}

function CallOut({
  title,
  text,
  button,
  onClick,
}: {
  title: string
  text: string
  button: string
  onClick: () => void
}) {
  return (
    <section className="bg-niche text-on-niche flex flex-wrap items-center gap-5 rounded-2xl p-6">
      <Compass aria-hidden className="size-10 shrink-0" />
      <div className="min-w-60 flex-1">
        <h2 className="text-xl font-semibold">{title}</h2>
        <p>{text}</p>
      </div>
      <Button onClick={onClick}>{button}</Button>
    </section>
  )
}

function Dashboard({ niche }: { niche: Niche }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const drafts = useRecords('drafts').data
  const topics = useRecords('topics').data
  const news = useRecords('alerts', { column: 'is_read', value: 0 }).data?.length ?? 0
  if (!drafts || !topics) return <Loading />

  // Videos with a date come first, the nearest day on top.
  const open = drafts
    .filter((draft) => nextPart(draft) !== undefined)
    .sort((a, b) => (a.planned_at ?? '9999').localeCompare(b.planned_at ?? '9999'))
  const started = new Set(drafts.map((draft) => draft.topic_id))
  const ideas = topics.filter(
    (topic) =>
      !started.has(topic.id) && topic.status !== 'published' && topic.status !== 'rejected',
  )
  const getIdeas = () => void navigate('/topics/find', { state: { niche: niche.id, auto: true } })
  const first = open.length === 0

  return (
    <div className="flex flex-col gap-10">
      <header>
        <h1 className="text-4xl leading-tight font-bold">
          {t(first ? 'home.readyTitle' : 'home.workTitle')}
        </h1>
        <p className="text-muted mt-2 text-lg">
          {t('home.myNiche')}{' '}
          <Link
            to={`/niches/${niche.id}`}
            className="text-accent font-semibold underline underline-offset-3"
          >
            {niche.name}
          </Link>
        </p>
      </header>

      {open.length > 0 && (
        <section>
          <h2 className="mb-4 text-xl font-semibold">{t('home.videos')}</h2>
          <div className="flex flex-col gap-4">
            {open.slice(0, 3).map((draft) => (
              <VideoCard key={draft.id} draft={draft} />
            ))}
          </div>
          {open.length > 3 && (
            <Link
              to="/planner/drafts"
              className="text-accent mt-3 inline-block font-medium underline underline-offset-3"
            >
              {t('home.allVideos', { count: open.length })}
            </Link>
          )}
        </section>
      )}

      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">
            {t(ideas.length > 0 ? 'home.ideas' : 'home.noIdeas')}
          </h2>
          <Button
            look={ideas.length === 0 && first ? 'primary' : 'secondary'}
            icon={Sparkles}
            onClick={getIdeas}
          >
            {t(ideas.length > 0 ? 'home.moreIdeas' : 'home.getIdeas')}
          </Button>
        </div>
        {ideas.length > 0 && (
          <ul className="flex flex-col gap-3">
            {ideas.slice(0, 4).map((topic) => (
              <li
                key={topic.id}
                className="border-line bg-surface shadow-lift flex flex-wrap items-center gap-4 rounded-2xl border p-5"
              >
                <div className="min-w-60 flex-1">
                  <Link
                    to={`/topics/topic/${topic.id}`}
                    className="font-display text-lg font-semibold hover:underline"
                  >
                    {topic.title}
                  </Link>
                  <p className="text-muted">{topic.angle}</p>
                </div>
                <MakeVideo topic={topic} />
              </li>
            ))}
          </ul>
        )}
        {ideas.length > 4 && (
          <Link
            to="/topics/board"
            className="text-accent mt-3 inline-block font-medium underline underline-offset-3"
          >
            {t('home.allIdeas', { count: ideas.length })}
          </Link>
        )}
      </section>

      <section>
        <h2 className="mb-4 text-xl font-semibold">{t('home.explore')}</h2>
        <ul className="grid grid-cols-3 gap-4">
          {(
            [
              ['search', 'search', '/library/search'],
              ['questions', 'idea', '/topics/questions'],
              ['channel', 'channel', news > 0 ? '/channels/alerts' : '/channels'],
            ] as const satisfies readonly (readonly [string, Section, string])[]
          ).map(([key, section, to]) => (
            <li key={key}>
              <Link
                to={to}
                className="border-line bg-surface hover:border-accent flex h-full items-start gap-3 rounded-2xl border p-4 transition-colors"
              >
                <SectionIcon section={section} size="small" />
                <span>
                  <span className="block font-semibold">{t(`home.tool.${key}`)}</span>
                  <span className="text-muted text-sm">
                    {key === 'channel' && news > 0
                      ? t('home.news', { count: news })
                      : t(`home.toolText.${key}`)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
