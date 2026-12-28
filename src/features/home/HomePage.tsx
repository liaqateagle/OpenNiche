import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useConnections } from '../../app/queries'
import { PageTitle } from '../../components/ui'

export function HomePage() {
  const { t } = useTranslation()
  const connections = useConnections()
  return (
    <>
      <PageTitle>{t('home.title')}</PageTitle>
      <p className="text-muted max-w-xl">{t('home.intro')}</p>
      <p className="border-line bg-surface mt-6 max-w-xl rounded-lg border p-4">
        {t('home.early')}
      </p>
      {connections.data?.youtube === 'none' && (
        <p className="mt-6">
          {t('home.needsKey')}{' '}
          <Link to="/settings/youtube" className="text-accent underline underline-offset-3">
            {t('home.connectYoutube')}
          </Link>
        </p>
      )}
    </>
  )
}
