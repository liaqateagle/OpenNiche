import { ArrowRight, Check } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useAi, useFormat, useRecords } from '../../app/hooks'
import { useConnections } from '../../app/queries'
import { SectionIcon, type Section } from '../../components/PageHeader'
import { dayOf } from '../../core/planner'

const goals = [
  { key: 'niche', section: 'niche', to: '/niches' },
  { key: 'idea', section: 'idea', to: '/topics/new' },
  { key: 'search', section: 'search', to: '/library/search' },
  { key: 'channel', section: 'channel', to: '/channels' },
  { key: 'plan', section: 'plan', to: '/planner' },
] as const satisfies readonly { key: string; section: Section; to: string }[]

export function HomePage() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-10">
      <header>
        <h1 className="max-w-2xl text-4xl leading-tight font-bold">{t('home.title')}</h1>
        <p className="text-muted mt-2 max-w-2xl text-lg">{t('home.intro')}</p>
      </header>
      <Journey />
      <section>
        <h2 className="mb-4 text-xl font-semibold">{t('home.goals')}</h2>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-4">
          {goals.map(({ key, section, to }) => (
            <li key={key}>
              <Link
                to={to}
                className="border-line bg-surface shadow-lift hover:border-accent flex h-full flex-col gap-3 rounded-2xl border p-5 transition-colors"
              >
                <SectionIcon section={section} />
                <span className="font-display text-lg leading-snug font-semibold">
                  {t(`home.goal.${key}`)}
                </span>
                <span className="text-muted">{t(`home.goalText.${key}`)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <Recent />
      <p className="text-muted">
        {t('home.help')}{' '}
        <Link to="/help" className="text-accent font-medium underline underline-offset-3">
          {t('home.helpLink')}
        </Link>
      </p>
    </div>
  )
}

/** The way from nothing to a planned video, with the next step highlighted. */
function Journey() {
  const { t } = useTranslation()
  const connections = useConnections()
  const ai = useAi()
  const projects = useRecords('projects')
  const niches = useRecords('niches')
  const topics = useRecords('topics')
  const drafts = useRecords('drafts')
  if ([connections, projects, niches, topics, drafts].some((query) => !query.data)) return null

  const project = projects.data?.[0]
  const steps = [
    {
      key: 'connect',
      done: connections.data?.youtube !== 'none' && ai.ready,
      to: ai.ready
        ? '/settings/youtube'
        : connections.data?.youtube === 'none'
          ? '/settings/youtube'
          : '/settings/ai',
    },
    {
      key: 'niche',
      done: !!niches.data?.length,
      to: project ? `/niches/research/${project.id}` : '/niches',
    },
    { key: 'idea', done: !!topics.data?.length, to: '/topics/find' },
    { key: 'plan', done: !!drafts.data?.length, to: '/topics/board' },
  ] as const
  const next = steps.findIndex((step) => !step.done)
  if (next === -1) return null
  return (
    <section
      aria-label={t('home.journey')}
      className="border-line bg-surface shadow-lift rounded-2xl border p-6"
    >
      <h2 className="text-xl font-semibold">{t('home.journey')}</h2>
      <ol className="mt-5 grid grid-cols-4 gap-4">
        {steps.map(({ key, done }, index) => (
          <li key={key} className="flex flex-col gap-2">
            <span className="flex items-center gap-2">
              <span
                className={`grid size-9 shrink-0 place-items-center rounded-full font-bold ${
                  done
                    ? 'bg-accent text-on-accent'
                    : index === next
                      ? 'bg-idea text-on-idea'
                      : 'bg-hover text-muted'
                }`}
              >
                {done ? <Check aria-hidden className="size-5" /> : index + 1}
              </span>
              <span aria-hidden className="bg-line h-0.5 flex-1 rounded-full" />
            </span>
            <span className={index === next ? 'font-semibold' : done ? '' : 'text-muted'}>
              {t(`home.stage.${key}`)}
              {done && <span className="sr-only"> ({t('home.done')})</span>}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-6 flex flex-wrap items-center gap-5">
        <Link
          to={steps[next]?.to ?? '/'}
          className="bg-accent text-on-accent shadow-lift inline-flex min-h-11 items-center gap-2 rounded-xl px-5 py-2.5 font-semibold hover:brightness-110"
        >
          {t(`home.stageButton.${steps[next]?.key ?? 'niche'}`)}
          <ArrowRight aria-hidden className="size-5 rtl:rotate-180" />
        </Link>
        <p className="text-muted max-w-md">{t(`home.stageText.${steps[next]?.key ?? 'niche'}`)}</p>
      </div>
    </section>
  )
}

function Recent() {
  const { t } = useTranslation()
  const format = useFormat()
  const [today] = useState(() => dayOf(new Date()))
  const projects = (useRecords('projects').data ?? []).slice(0, 4)
  const soon = (useRecords('drafts').data ?? [])
    .filter((draft) => draft.planned_at && draft.planned_at >= today)
    .sort((a, b) => (a.planned_at ?? '').localeCompare(b.planned_at ?? ''))
    .slice(0, 4)
  if (projects.length + soon.length === 0) return null
  const line = (to: string, title: string, note: string) => (
    <li key={to}>
      <Link
        to={to}
        className="hover:bg-hover flex items-center justify-between gap-4 rounded-xl px-3 py-2.5"
      >
        <span className="font-medium">{title}</span>
        <span className="text-muted text-sm whitespace-nowrap">{note}</span>
      </Link>
    </li>
  )
  return (
    <div className="grid grid-cols-2 gap-8">
      {projects.length > 0 && (
        <section>
          <h2 className="mb-2 text-xl font-semibold">{t('home.recent')}</h2>
          <ul className="-mx-3">
            {projects.map((project) =>
              line(`/niches/research/${project.id}`, project.name, format.date(project.created_at)),
            )}
          </ul>
        </section>
      )}
      {soon.length > 0 && (
        <section>
          <h2 className="mb-2 text-xl font-semibold">{t('home.upcoming')}</h2>
          <ul className="-mx-3">
            {soon.map((draft) =>
              line(
                `/planner/draft/${draft.id}`,
                draft.title || t('planner.untitled'),
                format.date(draft.planned_at),
              ),
            )}
          </ul>
        </section>
      )}
    </div>
  )
}
