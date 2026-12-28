import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './ui'

/** A button that asks before it acts. */
export function ConfirmButton({
  label,
  question,
  danger = false,
  disabled,
  onConfirm,
}: {
  label: string
  question: string
  danger?: boolean
  disabled?: boolean
  onConfirm: () => void
}) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <Button
        look={danger ? 'danger' : 'secondary'}
        disabled={disabled}
        onClick={() => dialog.current?.showModal()}
      >
        {label}
      </Button>
      <dialog
        ref={dialog}
        aria-label={label}
        className="border-line bg-surface text-ink m-auto max-w-md rounded-lg border p-6 backdrop:bg-black/50"
      >
        <p>{question}</p>
        <div className="mt-6 flex justify-end gap-3">
          <Button look="secondary" autoFocus onClick={() => dialog.current?.close()}>
            {t('data.cancel')}
          </Button>
          <Button
            look={danger ? 'danger' : 'primary'}
            onClick={() => {
              dialog.current?.close()
              onConfirm()
            }}
          >
            {label}
          </Button>
        </div>
      </dialog>
    </>
  )
}
