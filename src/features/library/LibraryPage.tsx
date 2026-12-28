import { useTranslation } from 'react-i18next'
import { Navigate, useParams } from 'react-router'
import { Tabs } from '../../components/Tabs'
import { PageTitle } from '../../components/ui'
import { SavedTab } from './SavedTab'
import { SearchesTab } from './SearchesTab'
import { SearchTab } from './SearchTab'

const tabs = { search: SearchTab, saved: SavedTab, searches: SearchesTab }

export function LibraryPage() {
  const { t } = useTranslation()
  const { tab = '' } = useParams()
  const Tab = tabs[tab as keyof typeof tabs]
  if (!Tab) return <Navigate to="/library/search" replace />
  return (
    <>
      <PageTitle>{t('nav.library')}</PageTitle>
      <Tabs
        label={t('library.tabs.label')}
        tabs={(['search', 'saved', 'searches'] as const).map((name) => ({
          to: `/library/${name}`,
          text: t(`library.tabs.${name}`),
        }))}
      />
      <Tab />
    </>
  )
}
