import {
  Languages,
  ListChecks,
  MessageCircleQuestion,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'
import type { ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useParams } from 'react-router'
import { useRecords } from '../../app/hooks'
import { PageHeader } from '../../components/PageHeader'
import { Tabs } from '../../components/Tabs'
import { BoardTab } from './BoardTab'
import { FindTab } from './FindTab'
import { IdeasTab } from './IdeasTab'
import { LanguageTab } from './LanguageTab'
import { QuestionsTab } from './QuestionsTab'

/** Four ways to get ideas. Each explains itself on its own page. */
const ways = {
  find: { icon: Sparkles, Page: FindTab },
  questions: { icon: MessageCircleQuestion, Page: QuestionsTab },
  ideas: { icon: ListChecks, Page: IdeasTab },
  language: { icon: Languages, Page: LanguageTab },
} as const satisfies Record<string, { icon: LucideIcon; Page: ComponentType }>
type Way = keyof typeof ways

export function TopicsPage() {
  const { t } = useTranslation()
  const { tab = '' } = useParams()
  const topics = useRecords('topics').data
  if (Object.hasOwn(ways, tab)) {
    const way = tab as Way
    const { Page } = ways[way]
    return (
      <>
        <PageHeader
          section="idea"
          title={t(`topics.way.${way}.title`)}
          intro={t(`topics.way.${way}.intro`)}
          back={{ to: '/topics/new', text: t('topics.tabs.new') }}
        />
        <Page />
      </>
    )
  }
  if (tab !== 'board' && tab !== 'new') return <Navigate to="/topics/board" replace />
  return (
    <>
      <PageHeader
        section="idea"
        title={t('nav.topics')}
        intro={t('topics.intro')}
        steps={[t('topics.how1'), t('topics.how2'), t('topics.how3')]}
        showSteps={topics?.length === 0}
      />
      <Tabs
        label={t('topics.tabs.label')}
        tabs={(['board', 'new'] as const).map((name) => ({
          to: `/topics/${name}`,
          text: t(`topics.tabs.${name}`),
        }))}
      />
      {tab === 'board' ? <BoardTab /> : <Ways />}
    </>
  )
}

export function Ways() {
  const { t } = useTranslation()
  return (
    <ul className="grid grid-cols-[repeat(auto-fit,minmax(19rem,1fr))] gap-5">
      {(Object.keys(ways) as Way[]).map((way) => {
        const { icon: Icon } = ways[way]
        return (
          <li key={way}>
            <Link
              to={`/topics/${way}`}
              className="border-line bg-surface shadow-lift hover:border-accent flex h-full items-start gap-4 rounded-2xl border p-6 transition-colors"
            >
              <span className="bg-idea text-on-idea grid size-12 shrink-0 place-items-center rounded-2xl">
                <Icon aria-hidden className="size-6" />
              </span>
              <span>
                <span className="font-display block text-lg leading-snug font-semibold">
                  {t(`topics.way.${way}.title`)}
                </span>
                <span className="text-muted mt-1 block">{t(`topics.way.${way}.intro`)}</span>
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
