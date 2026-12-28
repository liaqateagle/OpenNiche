import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useAction } from '../../app/queries'
import { ErrorText, SuccessText } from '../../components/states'
import { Button, Card } from '../../components/ui'
import { sampleProfile, sampleVideos } from '../../core/ai/sample'
import { findNiches } from '../../core/ai/tasks'

/** Runs the real niche task on made-up videos, so users can judge a model. */
export function AiTest({ provider }: { provider: string }) {
  const { t, i18n } = useTranslation()
  const running = useRef<AbortController>(null)
  const test = useAction(() => {
    const controller = new AbortController()
    running.current = controller
    const languages = { content: 'en', answer: i18n.language }
    return findNiches(sampleProfile, sampleVideos, provider, languages, controller)
  })
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 })
  const result = test.data
  return (
    <Card title={t('aiTest.title')}>
      <div className="flex flex-col items-start gap-4">
        <p className="text-muted">{t('aiTest.text')}</p>
        {test.isPending ? (
          <>
            <p role="status">{t('aiTest.running')}</p>
            <Button look="secondary" onClick={() => running.current?.abort()}>
              {t('aiTest.stop')}
            </Button>
          </>
        ) : (
          <Button look="secondary" onClick={() => test.mutate()}>
            {t('aiTest.run')}
          </Button>
        )}
        {test.isError && <ErrorText error={test.error} />}
        {result && !test.isPending && (
          <>
            <SuccessText>{t('aiTest.good', { count: result.niches.length })}</SuccessText>
            <ul className="flex flex-col gap-3">
              {result.niches.map((niche) => (
                <li key={niche.name}>
                  <p className="font-medium">{niche.name}</p>
                  <p>{niche.description}</p>
                  <p className="text-muted text-sm">
                    {t('aiTest.evidence', { count: niche.evidence.length })}
                  </p>
                </li>
              ))}
            </ul>
            {result.unsupported > 0 && (
              <p>{t('aiTest.unsupported', { count: result.unsupported })}</p>
            )}
            <p className="text-muted flex flex-wrap gap-x-5 text-sm">
              <span>{result.model}</span>
              <span>{t('aiTest.seconds', { value: number.format(result.seconds) })}</span>
              <span>
                {result.tokens === null
                  ? t('aiTest.tokensUnknown')
                  : t('aiTest.tokens', { value: number.format(result.tokens) })}
              </span>
            </p>
          </>
        )}
      </div>
    </Card>
  )
}
