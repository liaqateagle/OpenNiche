import { useTranslation } from 'react-i18next'
import { Navigate, useLocation } from 'react-router'
import { useRecords } from '../../app/hooks'
import { PageHeader } from '../../components/PageHeader'
import { Tabs } from '../../components/Tabs'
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
  const followed = useRecords('watchlist').data
  const Tab = tabs[name as keyof typeof tabs]
  if (!Tab) return <Navigate to="/channels/following" replace />
  return (
    <>
      <PageHeader
        section="channel"
        title={t('nav.channels')}
        intro={t('channels.intro')}
        steps={[t('channels.how1'), t('channels.how2'), t('channels.how3')]}
        showSteps={followed?.length === 0}
      />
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
