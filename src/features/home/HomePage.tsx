import { useTranslation } from 'react-i18next'
import { PageTitle } from '../../components/ui'

export function HomePage() {
  const { t } = useTranslation()
  return (
    <>
      <PageTitle>{t('home.title')}</PageTitle>
      <p className="text-muted max-w-xl">{t('home.intro')}</p>
      <p className="border-line bg-surface mt-6 max-w-xl rounded-lg border p-4">
        {t('home.early')}
      </p>
    </>
  )
}
