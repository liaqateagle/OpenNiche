import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { useRecords } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { PageHeader } from '../../components/PageHeader'
import { SaveFile } from '../../components/SaveFile'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/states'
import { Tabs } from '../../components/Tabs'
import { Button } from '../../components/ui'
import { draftsToCalendar } from '../../core/export'
import { addDays, addMonths, dayOf, monthDays, weekDays } from '../../core/planner'
import { nextPart } from '../../core/flow'
import { records, type Draft } from '../../core/records'
import { TranscriptsTab } from './TranscriptsTab'
import { VideoCard } from './VideoCard'

const tabs = { drafts: DraftsTab, calendar: CalendarTab, transcripts: TranscriptsTab }

export function PlannerPage() {
  const { t } = useTranslation()
  const { tab = '' } = useParams()
  const drafts = useRecords('drafts').data
  const Tab = tabs[tab as keyof typeof tabs]
  if (!Tab) return <Navigate to="/planner/drafts" replace />
  return (
    <>
      <PageHeader
        section="plan"
        title={t('nav.planner')}
        intro={t('planner.intro')}
        steps={[t('planner.how1'), t('planner.how2'), t('planner.how3')]}
        showSteps={drafts?.length === 0}
        action={tab !== 'transcripts' && <NewDraft />}
      />
      <Tabs
        label={t('planner.tabs.label')}
        tabs={(['drafts', 'calendar', 'transcripts'] as const).map((name) => ({
          to: `/planner/${name}`,
          text: t(`planner.tabs.${name}`),
        }))}
      />
      <Tab />
    </>
  )
}

function NewDraft() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const add = useAction(async () => {
    const [id] = await records.save('drafts', [{ fields: { title: '', planned_at: null } }])
    await navigate(`/planner/draft/${id}`)
  })
  return (
    <>
      <Button icon={Plus} disabled={add.isPending} onClick={() => add.mutate()}>
        {t('planner.new')}
      </Button>
      {add.isError && <ErrorText error={add.error} />}
    </>
  )
}

function DraftLink({ draft }: { draft: Draft }) {
  const { t } = useTranslation()
  return (
    <Link to={`/planner/draft/${draft.id}`} className="hover:underline">
      {draft.title || t('planner.untitled')}
    </Link>
  )
}

function CalendarTab() {
  const { t, i18n } = useTranslation()
  const drafts = useRecords('drafts')
  const [view, setView] = useState<'week' | 'month'>('month')
  const [today] = useState(() => dayOf(new Date()))
  const [day, setDay] = useState(today)
  if (drafts.isPending) return <Loading />
  if (drafts.isError) {
    return <ErrorState error={drafts.error} onRetry={() => void drafts.refetch()} />
  }
  const days = view === 'week' ? weekDays(day) : monthDays(day)
  const step = (direction: 1 | -1) =>
    setDay(view === 'week' ? addDays(day, 7 * direction) : addMonths(day, direction))
  const format = (options: Intl.DateTimeFormatOptions) => {
    const formatter = new Intl.DateTimeFormat(i18n.language, options)
    return (value: string) => formatter.format(new Date(`${value}T00:00:00`))
  }
  const weekday = format({ weekday: 'short' })
  const full = format({ dateStyle: 'full' })
  const undated = drafts.data.filter((draft) => !draft.planned_at)
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="me-auto text-2xl font-semibold">
          {format({ month: 'long', year: 'numeric' })(day)}
        </h2>
        <Button
          look="secondary"
          size="small"
          icon={ChevronLeft}
          className="px-2"
          title={t('planner.previous')}
          aria-label={t('planner.previous')}
          onClick={() => step(-1)}
        />
        <Button look="secondary" size="small" onClick={() => setDay(today)}>
          {t('planner.today')}
        </Button>
        <Button
          look="secondary"
          size="small"
          icon={ChevronRight}
          className="px-2"
          title={t('planner.next')}
          aria-label={t('planner.next')}
          onClick={() => step(1)}
        />
        {(['week', 'month'] as const).map((name) => (
          <Button
            key={name}
            look="secondary"
            size="small"
            aria-pressed={view === name}
            className="aria-pressed:border-accent aria-pressed:bg-selected"
            onClick={() => setView(name)}
          >
            {t(`planner.${name}`)}
          </Button>
        ))}
      </div>
      <div>
        <div className="text-muted grid grid-cols-7 pb-1 text-sm" aria-hidden>
          {days.slice(0, 7).map((name) => (
            <span key={name} className="px-2">
              {weekday(name)}
            </span>
          ))}
        </div>
        <ol className="border-line shadow-lift grid grid-cols-7 overflow-hidden rounded-2xl border">
          {days.map((name) => (
            <li
              key={name}
              aria-label={full(name)}
              className={`border-line min-h-24 border-e border-b p-2 text-sm nth-[7n]:border-e-0 ${
                name === today
                  ? 'bg-selected'
                  : view === 'month' && name.slice(0, 7) !== day.slice(0, 7)
                    ? 'bg-page'
                    : 'bg-surface'
              }`}
            >
              <span className="text-muted">{Number(name.slice(8))}</span>
              <ul className="mt-1 flex flex-col gap-1">
                {drafts.data
                  .filter((draft) => draft.planned_at === name)
                  .map((draft) => (
                    <li
                      key={draft.id}
                      className="bg-plan text-on-plan rounded-lg px-2 py-1 font-semibold"
                    >
                      <DraftLink draft={draft} />
                    </li>
                  ))}
              </ul>
            </li>
          ))}
        </ol>
      </div>
      {undated.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold">{t('planner.noDate')}</h2>
          <div className="flex flex-wrap gap-2">
            {undated.map((draft) => (
              <span
                key={draft.id}
                className="border-line bg-surface rounded-full border px-4 py-1.5 font-medium"
              >
                <DraftLink draft={draft} />
              </span>
            ))}
          </div>
        </section>
      )}
      <SaveFile
        name="openniche-calendar"
        kind="ics"
        content={() => draftsToCalendar(drafts.data, new Date())}
        disabled={undated.length === drafts.data.length}
      >
        {t('planner.ics')}
      </SaveFile>
    </div>
  )
}

function DraftsTab() {
  const { t } = useTranslation()
  const drafts = useRecords('drafts')
  if (drafts.isPending) return <Loading />
  if (drafts.isError) {
    return <ErrorState error={drafts.error} onRetry={() => void drafts.refetch()} />
  }
  if (drafts.data.length === 0) {
    return (
      <EmptyState section="plan" title={t('planner.emptyTitle')} text={t('planner.emptyText')} />
    )
  }
  const open = drafts.data.filter((draft) => nextPart(draft) !== undefined)
  const done = drafts.data.filter((draft) => nextPart(draft) === undefined)
  return (
    <div className="flex flex-col gap-8">
      {(
        [
          ['planner.open', open],
          ['planner.finished', done],
        ] as const
      ).map(
        ([title, list]) =>
          list.length > 0 && (
            <section key={title}>
              <h2 className="mb-3 text-xl font-semibold">{t(title)}</h2>
              <div className="flex flex-col gap-4">
                {list.map((draft) => (
                  <VideoCard key={draft.id} draft={draft} />
                ))}
              </div>
            </section>
          ),
      )}
    </div>
  )
}
