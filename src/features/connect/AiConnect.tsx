import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAction } from '../../app/queries'
import { ErrorText, SuccessText } from '../../components/states'
import { Button, ExternalLink, TextField } from '../../components/ui'
import {
  backend,
  modelOf,
  type Connections,
  type Model,
  type Provider,
  type ProviderId,
  type Settings,
} from '../../core/backend'
import { KeyForm } from './KeyForm'

const names: Record<ProviderId, string> = {
  groq: 'Groq',
  gemini: 'Gemini',
  deepseek: 'DeepSeek',
  openrouter: 'OpenRouter',
  claude: 'Claude',
  openai: 'OpenAI',
  ollama: 'Ollama',
  custom: 'Other',
}

export function AiConnect({
  connections,
  settings,
}: {
  connections: Connections
  settings: Settings
}) {
  const { t } = useTranslation()
  const { providers, keychain } = connections
  const [chosen, setChosen] = useState(settings.ai_provider)
  const provider = providers.find((p) => p.id === chosen)
  return (
    <div className="flex flex-col gap-6">
      <fieldset>
        <legend className="text-muted mb-3">{t('ai.choose')}</legend>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
          {providers.map((p) => (
            <label
              key={p.id}
              className="border-line bg-surface hover:bg-hover has-checked:border-accent has-checked:bg-selected flex cursor-pointer items-start gap-2.5 rounded-xl border px-4 py-3"
            >
              <input
                type="radio"
                name="ai-provider"
                className="accent-accent mt-1"
                checked={chosen === p.id}
                onChange={() => setChosen(p.id)}
              />
              <span>
                <span className="block font-medium">{names[p.id]}</span>
                <Badge provider={p} inUse={settings.ai_provider === p.id} />
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {provider && (
        <ProviderPanel
          key={provider.id}
          provider={provider}
          settings={settings}
          keychain={keychain}
        />
      )}
    </div>
  )
}

function Badge({ provider, inUse }: { provider: Provider; inUse: boolean }) {
  const { t } = useTranslation()
  const text = inUse
    ? t('ai.connected')
    : provider.key !== 'none'
      ? t('ai.keySaved')
      : provider.freeTier && t('ai.freeTier')
  return text ? <span className="text-accent text-sm">{text}</span> : null
}

function ProviderPanel({
  provider,
  settings,
  keychain,
}: {
  provider: Provider
  settings: Settings
  keychain: boolean
}) {
  const { t } = useTranslation()
  const { id } = provider
  const savedAddress = provider.ownAddress ? (settings[`ai_address.${id}`] ?? '') : ''
  const [address, setAddress] = useState(savedAddress)
  const connect = useAction(backend.connectAi)
  const disconnect = useAction(() => backend.disconnectAi(id))

  const inUse = settings.ai_provider === id
  const hasKey = provider.key !== 'none'
  const model = modelOf(settings, id)
  const start = (key: string, sessionOnly: boolean) =>
    connect.mutateAsync({
      provider: id,
      sessionOnly,
      ...(key.trim() && { key }),
      ...(provider.ownAddress && { address }),
    })

  return (
    <section aria-label={names[id]} className="flex flex-col gap-4">
      <p>
        {t(`ai.notes.${id}`)}{' '}
        {id !== 'custom' && (
          <ExternalLink to={`keys_${id}`}>
            {t(provider.needsKey ? 'ai.getKey' : 'guide.open')}
          </ExternalLink>
        )}
      </p>

      {inUse && model && <p>{t('ai.modelInUse', { model })}</p>}

      {connect.data && inUse && (
        <ModelChoice key={model} provider={id} models={connect.data} current={model} />
      )}

      {hasKey ? (
        <>
          <p>{t(provider.key === 'saved' ? 'key.statusSaved' : 'key.statusSession')}</p>
          {connect.isError && <ErrorText error={connect.error} />}
        </>
      ) : (
        <KeyForm
          label={provider.needsKey ? t('key.label') : t('ai.keyOptional')}
          button={t('ai.connect')}
          busyText={t('ai.connecting')}
          keychain={keychain}
          optional={!provider.needsKey}
          busy={connect.isPending}
          error={connect.error}
          onSubmit={({ key, sessionOnly }) => start(key, sessionOnly)}
        >
          {provider.ownAddress && (
            <TextField
              label={t('ai.address')}
              value={address}
              placeholder="https://"
              onChange={(event) => setAddress(event.target.value)}
            />
          )}
        </KeyForm>
      )}

      {disconnect.isError && <ErrorText error={disconnect.error} />}
      {(hasKey || inUse) && (
        <div className="flex flex-wrap gap-3">
          {hasKey && (
            <Button
              look="secondary"
              disabled={connect.isPending}
              onClick={() => void start('', false).catch(() => undefined)}
            >
              {connect.isPending ? t('ai.connecting') : t('ai.loadModels')}
            </Button>
          )}
          <Button
            look="danger"
            disabled={disconnect.isPending}
            onClick={() => {
              connect.reset()
              disconnect.mutate()
            }}
          >
            {hasKey ? t('key.delete') : t('ai.stop')}
          </Button>
        </div>
      )}
    </section>
  )
}

function ModelChoice({
  provider,
  models,
  current,
}: {
  provider: ProviderId
  models: Model[]
  current: string
}) {
  const { t } = useTranslation()
  const list = useId()
  const [model, setModel] = useState(current)
  const save = useAction(() => backend.setSetting(`ai_model.${provider}`, model.trim()))
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <SuccessText>{t('ai.modelCount', { count: models.length })}</SuccessText>
      <TextField
        label={t('ai.model')}
        hint={t('ai.modelHint')}
        list={list}
        value={model}
        onChange={(event) => setModel(event.target.value)}
      />
      <datalist id={list}>
        {models.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </datalist>
      {save.isError && <ErrorText error={save.error} />}
      <Button
        type="submit"
        className="self-start"
        disabled={save.isPending || !model.trim() || model.trim() === current}
      >
        {t('ai.useModel')}
      </Button>
    </form>
  )
}
