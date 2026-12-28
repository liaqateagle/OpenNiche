import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAction } from '../../app/queries'
import { ErrorText, SuccessText } from '../../components/states'
import { Button, ExternalLink } from '../../components/ui'
import { backend, type Connections } from '../../core/backend'
import { KeyForm, type KeyInput } from './KeyForm'

export function YoutubeConnect({ connections }: { connections: Connections }) {
  const { t } = useTranslation()
  const [replacing, setReplacing] = useState(false)
  const connect = useAction(({ key, sessionOnly }: KeyInput) =>
    backend.connectYoutube(key, sessionOnly),
  )
  const test = useAction(backend.testYoutube)
  const remove = useAction(backend.disconnectYoutube)

  if (connections.youtube !== 'none' && !replacing) {
    const justTested = test.isSuccess || (connect.isSuccess && test.isIdle)
    return (
      <div className="flex flex-col gap-4">
        <p>{t(connections.youtube === 'saved' ? 'key.statusSaved' : 'key.statusSession')}</p>
        {test.isPending && <p role="status">{t('key.connecting')}</p>}
        {justTested && <SuccessText>{t('key.works')}</SuccessText>}
        {test.isError && <ErrorText error={test.error} />}
        {remove.isError && <ErrorText error={remove.error} />}
        <div className="flex flex-wrap gap-3">
          <Button look="secondary" disabled={test.isPending} onClick={() => test.mutate()}>
            {t('key.test')}
          </Button>
          <Button
            look="secondary"
            onClick={() => {
              connect.reset()
              test.reset()
              setReplacing(true)
            }}
          >
            {t('key.replace')}
          </Button>
          <Button
            look="danger"
            disabled={remove.isPending}
            onClick={() => {
              connect.reset()
              test.reset()
              remove.mutate()
            }}
          >
            {t('key.delete')}
          </Button>
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-6">
      <Guide />
      <KeyForm
        label={t('key.label')}
        button={t('key.connect')}
        busyText={t('key.connecting')}
        keychain={connections.keychain}
        busy={connect.isPending}
        error={connect.error}
        onSubmit={async (input) => {
          await connect.mutateAsync(input)
          setReplacing(false)
        }}
      />
      {replacing && (
        <Button look="secondary" className="self-start" onClick={() => setReplacing(false)}>
          {t('key.cancel')}
        </Button>
      )}
    </div>
  )
}

function Guide() {
  const { t } = useTranslation()
  const steps = [
    { text: t('guide.project'), link: 'google_project' },
    { text: t('guide.api'), link: 'google_api' },
    { text: t('guide.credentials'), link: 'google_credentials' },
    { text: t('guide.copy') },
  ] as const
  return (
    <section>
      <h3 className="mb-3 font-medium">{t('guide.title')}</h3>
      <ol className="ms-5 flex list-decimal flex-col gap-2.5">
        {steps.map((step) => (
          <li key={step.text} className="ps-1">
            {step.text}{' '}
            {'link' in step && <ExternalLink to={step.link}>{t('guide.open')}</ExternalLink>}
          </li>
        ))}
      </ol>
    </section>
  )
}
