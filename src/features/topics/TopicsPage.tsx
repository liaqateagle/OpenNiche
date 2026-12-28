import { useTranslation } from 'react-i18next'
import { Navigate, useParams } from 'react-router'
import { Tabs } from '../../components/Tabs'
import { PageTitle } from '../../components/ui'
import { BoardTab } from './BoardTab'
import { FindTab } from './FindTab'
import { IdeasTab } from './IdeasTab'
import { LanguageTab } from './LanguageTab'
import { QuestionsTab } from './QuestionsTab'

const tabs = {
  board: BoardTab,
  find: FindTab,
  questions: QuestionsTab,
  ideas: IdeasTab,
  language: LanguageTab,
}

export function TopicsPage() {
  const { t } = useTranslation()
  const { tab = '' } = useParams()
  const Tab = tabs[tab as keyof typeof tabs]
  if (!Tab) return <Navigate to="/topics/board" replace />
  return (
    <>
      <PageTitle>{t('nav.topics')}</PageTitle>
      <Tabs
        label={t('topics.tabs.label')}
        tabs={(['board', 'find', 'questions', 'ideas', 'language'] as const).map((name) => ({
          to: `/topics/${name}`,
          text: t(`topics.tabs.${name}`),
        }))}
      />
      <Tab />
    </>
  )
}
