import { Download } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useAction } from '../app/queries'
import { backend } from '../core/backend'
import { ErrorText, SuccessText } from './states'
import { Button } from './ui'

/** Saves an export where the user chooses. */
export function SaveFile({
  name,
  kind,
  content,
  disabled,
  children,
}: {
  name: string
  kind: 'csv' | 'md' | 'json' | 'ics'
  /** Called when the button is pressed. */
  content: () => string
  disabled?: boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  const save = useAction(() => backend.saveFile(name, kind, content()))
  return (
    <span className="inline-flex items-center gap-3">
      <Button
        look="quiet"
        size="small"
        icon={Download}
        disabled={disabled || save.isPending}
        onClick={() => save.mutate()}
      >
        {children}
      </Button>
      {save.data === true && <SuccessText>{t('common.saved')}</SuccessText>}
      {save.isError && <ErrorText error={save.error} />}
    </span>
  )
}
