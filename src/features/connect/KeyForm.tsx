import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorText } from '../../components/states'
import { Button, Checkbox, TextField } from '../../components/ui'

export interface KeyInput {
  key: string
  sessionOnly: boolean
}

/** Asks for a key. The text is forgotten as soon as it has been accepted. */
export function KeyForm({
  label,
  button,
  busyText,
  keychain,
  optional = false,
  busy,
  error,
  onSubmit,
  children,
}: {
  label: string
  button: string
  busyText: string
  keychain: boolean
  optional?: boolean
  busy: boolean
  error: unknown
  onSubmit: (input: KeyInput) => Promise<unknown>
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const [key, setKey] = useState('')
  const [sessionOnly, setSessionOnly] = useState(false)
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit({ key, sessionOnly: sessionOnly || !keychain }).then(
          () => setKey(''),
          () => undefined, // shown through `error`
        )
      }}
    >
      {children}
      <TextField
        type="password"
        label={label}
        hint={keychain ? t('key.safe') : t('key.sessionForced')}
        value={key}
        onChange={(event) => setKey(event.target.value)}
      />
      {keychain && (
        <Checkbox
          label={t('key.session')}
          checked={sessionOnly}
          onChange={(event) => setSessionOnly(event.target.checked)}
        />
      )}
      {error ? <ErrorText error={error} /> : null}
      <Button type="submit" className="self-start" disabled={busy || (!optional && !key.trim())}>
        {busy ? busyText : button}
      </Button>
    </form>
  )
}
