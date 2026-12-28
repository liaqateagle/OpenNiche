import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../components/states'
import { PageTitle } from '../../components/ui'

type Page = 'niches' | 'topics' | 'library' | 'channels' | 'planner'

/** Stands in for a screen until its phase in plan.md is built. */
export function UpcomingPage({ page }: { page: Page }) {
  const { t } = useTranslation()
  return (
    <>
      <PageTitle>{t(`nav.${page}`)}</PageTitle>
      <EmptyState title={t('upcoming.title')} text={t(`upcoming.${page}`)} />
    </>
  )
}
