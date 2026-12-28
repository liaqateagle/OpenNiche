import { useTranslation } from 'react-i18next'
import { Navigate, useParams } from 'react-router'
import { useRecords } from '../../app/hooks'
import { PageHeader } from '../../components/PageHeader'
import { Tabs } from '../../components/Tabs'
import { SavedTab } from './SavedTab'
import { SearchesTab } from './SearchesTab'
import { SearchTab } from './SearchTab'

export function LibraryPage() {
  const { t } = useTranslation()
  const { tab = '' } = useParams()
  const saved = useRecords('saved_items').data
  if (tab === 'saved') {
    return (
      <>
        <PageHeader section="saved" title={t('nav.saved')} intro={t('library.savedIntro')} />
        <SavedTab />
      </>
    )
  }
  if (tab !== 'search' && tab !== 'searches') return <Navigate to="/library/search" replace />
  return (
    <>
      <PageHeader
        section="search"
        title={t('nav.search')}
        intro={t('library.searchIntro')}
        steps={[t('library.how1'), t('library.how2'), t('library.how3')]}
        showSteps={saved?.length === 0}
      />
      <Tabs
        label={t('library.tabs.label')}
        tabs={(['search', 'searches'] as const).map((name) => ({
          to: `/library/${name}`,
          text: t(`library.tabs.${name}`),
        }))}
      />
      {tab === 'search' ? <SearchTab /> : <SearchesTab />}
    </>
  )
}
