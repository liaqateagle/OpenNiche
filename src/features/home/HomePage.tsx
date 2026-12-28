import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useAi, useFormat, useRecords } from '../../app/hooks'
import { useConnections, useQuota } from '../../app/queries'
import { Card, List, PageTitle } from '../../components/ui'
import { dayOf } from '../../core/planner'

export function HomePage() {
  const { t } = useTranslation()
  const format = useFormat()
  const [today] = useState(() => dayOf(new Date()))
  const quota = useQuota().data
  const projects = useRecords('projects').data ?? []
  const drafts = useRecords('drafts').data ?? []
  const saved = useRecords('saved_items').data ?? []
  const soon = drafts
    .filter((draft) => draft.planned_at && draft.planned_at >= today)
    .sort((a, b) => (a.planned_at ?? '').localeCompare(b.planned_at ?? ''))
    .slice(0, 5)
  return (
    <div className="flex flex-col gap-6">
      <div>
        <PageTitle>{t('home.title')}</PageTitle>
        <p className="text-muted max-w-xl">{t('home.intro')}</p>
      </div>
      <NextStep />
      <div className="grid grid-cols-2 gap-5">
        <Card title={t('home.recent')}>
          {projects.length === 0 ? (
            <p className="text-muted">{t('niches.emptyTitle')}</p>
          ) : (
            <List
              items={projects.slice(0, 5).map((project) => (
                <Link
                  key={project.id}
                  to={`/niches/research/${project.id}`}
                  className="hover:underline"
                >
                  {project.name}
                </Link>
              ))}
            />
          )}
        </Card>
        <Card title={t('home.upcoming')}>
          {soon.length === 0 ? (
            <p className="text-muted">{t('planner.emptyTitle')}</p>
          ) : (
            <List
              items={soon.map((draft) => (
                <span key={draft.id}>
                  <Link to={`/planner/draft/${draft.id}`} className="hover:underline">
                    {draft.title || t('planner.untitled')}
                  </Link>{' '}
                  <span className="text-muted">{format.date(draft.planned_at)}</span>
                </span>
              ))}
            />
          )}
        </Card>
        {quota && (
          <Card title={t('home.quota')}>
            <p>
              {t('settings.searches')}:{' '}
              {t('settings.ofLimit', {
                used: format.number(quota.searches),
                limit: format.number(quota.searchLimit),
              })}
            </p>
            <p>
              {t('settings.units')}:{' '}
              {t('settings.ofLimit', {
                used: format.number(quota.units),
                limit: format.number(quota.unitLimit),
              })}
            </p>
          </Card>
        )}
        <Card title={t('home.saved')}>
          <Link to="/library/saved" className="hover:underline">
            {t('home.savedCount', { count: saved.length })}
          </Link>
        </Card>
      </div>
    </div>
  )
}

function NextStep() {
  const { t } = useTranslation()
  const connections = useConnections()
  const ai = useAi()
  const projects = useRecords('projects')
  const niches = useRecords('niches')
  const topics = useRecords('topics')
  const drafts = useRecords('drafts')
  const alerts = useRecords('alerts', { column: 'is_read', value: 0 })
  if ([connections, projects, niches, topics, drafts, alerts].some((query) => !query.data)) {
    return null
  }
  const steps = [
    ['youtube', '/settings/youtube', connections.data?.youtube === 'none'],
    ['ai', '/settings/ai', !ai.ready && projects.data?.length === 0],
    ['alerts', '/channels/alerts', !!alerts.data?.length],
    ['research', '/niches', projects.data?.length === 0],
    ['niches', `/niches/research/${projects.data?.[0]?.id}`, niches.data?.length === 0],
    ['topics', '/topics/find', topics.data?.length === 0],
    ['plan', '/topics/board', drafts.data?.length === 0],
  ] as const
  const next = steps.find(([, , open]) => open)
  if (!next) return null
  const [name, to] = next
  return (
    <section className="border-accent bg-surface flex items-center justify-between gap-4 rounded-lg border p-5">
      <div>
        <h2 className="font-semibold">{t('home.next')}</h2>
        <p>{t(`home.step.${name}`)}</p>
      </div>
      <Link
        to={to}
        className="bg-accent text-on-accent rounded-md px-4 py-2 font-medium hover:brightness-110"
      >
        {t('home.go')}
      </Link>
    </section>
  )
}
