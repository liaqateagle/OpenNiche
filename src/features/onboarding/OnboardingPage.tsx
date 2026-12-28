import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useAction, useConnections } from '../../app/queries'
import { Steps } from '../../components/PageHeader'
import { ErrorState, ErrorText, Loading } from '../../components/states'
import { Button, Checkbox, ExternalLink } from '../../components/ui'
import { backend, modelOf, type Settings } from '../../core/backend'
import { AiConnect } from '../connect/AiConnect'
import { YoutubeConnect } from '../connect/YoutubeConnect'

const TOTAL = 4

export function OnboardingPage({ settings }: { settings: Settings }) {
  const { t } = useTranslation()
  const [step, setStep] = useState(1)
  const [agreed, setAgreed] = useState(false)
  const connections = useConnections()
  const finish = useAction(() => backend.setSetting('onboarding', 'done'))

  if (connections.isPending) return <Loading />
  if (connections.isError) {
    return (
      <main className="mx-auto max-w-xl p-10">
        <ErrorState error={connections.error} onRetry={() => void connections.refetch()} />
      </main>
    )
  }

  const { youtube } = connections.data
  const aiReady = settings.ai_provider !== 'none' && modelOf(settings, settings.ai_provider) !== ''
  const next = () => setStep(step + 1)

  return (
    <main className="relative h-screen overflow-y-auto">
      <div className="mx-auto flex max-w-2xl flex-col gap-6 px-8 py-10">
        <div className="flex items-center gap-4">
          <img src="/icon.svg" alt="" className="size-11" />
          <div className="flex-1">
            <p className="text-muted text-sm">
              {t('onboarding.step', { current: step, total: TOTAL })}
            </p>
            <div className="bg-line mt-1.5 h-2 overflow-hidden rounded-full" aria-hidden>
              <div
                className="bg-accent h-full rounded-full transition-[width]"
                style={{ width: `${(step / TOTAL) * 100}%` }}
              />
            </div>
          </div>
        </div>
        {step === 1 && (
          <Step title={t('onboarding.welcomeTitle')} text={t('onboarding.welcomeText')}>
            <Steps steps={[t('help.step1'), t('help.step2'), t('help.step3')]} />
            <p className="text-muted">{t('onboarding.setup')}</p>
          </Step>
        )}
        {step === 2 && (
          <Step title={t('onboarding.termsTitle')}>
            <ul className="ms-5 flex list-disc flex-col gap-2">
              <li>{t('onboarding.privacy1')}</li>
              <li>{t('onboarding.privacy2')}</li>
              <li>{t('onboarding.privacy3')}</li>
              <li>{t('onboarding.privacy4')}</li>
            </ul>
            <p>{t('onboarding.termsText')}</p>
            <p className="flex flex-wrap gap-5">
              <ExternalLink to="youtube_terms">{t('onboarding.youtubeTerms')}</ExternalLink>
              <ExternalLink to="google_privacy">{t('onboarding.googlePrivacy')}</ExternalLink>
            </p>
            <Checkbox
              label={t('onboarding.agree')}
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
            />
          </Step>
        )}
        {step === 3 && (
          <Step title={t('onboarding.youtubeTitle')} text={t('onboarding.youtubeText')}>
            <YoutubeConnect connections={connections.data} />
          </Step>
        )}
        {step === 4 && (
          <Step title={t('onboarding.aiTitle')} text={t('onboarding.aiText')}>
            <AiConnect connections={connections.data} settings={settings} />
          </Step>
        )}

        {finish.isError && <ErrorText error={finish.error} />}
        <div className="border-line flex justify-between gap-3 border-t pt-6">
          {step > 1 ? (
            <Button look="secondary" onClick={() => setStep(step - 1)}>
              {t('onboarding.back')}
            </Button>
          ) : (
            <span />
          )}
          {step < 3 && (
            <Button disabled={step === 2 && !agreed} onClick={next}>
              {t('onboarding.next')}
            </Button>
          )}
          {step === 3 && (
            <Button look={youtube === 'none' ? 'secondary' : 'primary'} onClick={next}>
              {t(youtube === 'none' ? 'onboarding.skip' : 'onboarding.next')}
            </Button>
          )}
          {step === 4 && (
            <Button
              look={aiReady ? 'primary' : 'secondary'}
              disabled={finish.isPending}
              onClick={() => finish.mutate()}
            >
              {t(aiReady ? 'onboarding.finish' : 'onboarding.skip')}
            </Button>
          )}
        </div>
      </div>
    </main>
  )
}

function Step({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)
  // Tells screen reader users that a new step is on screen.
  useEffect(() => heading.current?.focus(), [title])
  return (
    <>
      <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold outline-none">
        {title}
      </h1>
      {text && <p className="text-muted text-lg">{text}</p>}
      {children}
    </>
  )
}
