import { useTranslation } from 'react-i18next'
import { Navigate, useLocation } from 'react-router'
import { useRecords } from '../../app/hooks'
import { Tabs } from '../../components/Tabs'
import { PageTitle } from '../../components/ui'
import { AlertsTab } from './AlertsTab'
import { ComparePanel } from './ComparePanel'
import { FollowingTab } from './FollowingTab'
import { PartnersTab } from './PartnersTab'

const tabs = {
  following: FollowingTab,
  alerts: AlertsTab,
  compare: ComparePanel,
  partners: PartnersTab,
}

export function ChannelsPage() {
  const { t } = useTranslation()
  const name = useLocation().pathname.split('/')[2] ?? ''
  const unread = useRecords('alerts', { column: 'is_read', value: 0 }).data?.length ?? 0
  const Tab = tabs[name as keyof typeof tabs]
  if (!Tab) return <Navigate to="/channels/following" replace />
  return (
    <>
      <PageTitle>{t('nav.channels')}</PageTitle>
      <Tabs
        label={t('channels.tabs.label')}
        tabs={(['following', 'alerts', 'compare', 'partners'] as const).map((tab) => ({
          to: `/channels/${tab}`,
          text: t(`channels.tabs.${tab}`),
          count: tab === 'alerts' ? unread : 0,
        }))}
      />
      <Tab />
    </>
  )
}
