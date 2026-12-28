import type { TFunction } from 'i18next'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toBackendError } from '../core/backend'
import en from '../locales/en.json'
import { Button } from './ui'

type ErrorCode = Exclude<keyof typeof en.error, 'title'>

const hasText = (code: string): code is ErrorCode =>
  code !== 'title' && Object.hasOwn(en.error, code)

const waitText = (t: TFunction, seconds: number) =>
  seconds < 120
    ? t('state.waitSeconds', { count: seconds })
    : t('state.waitMinutes', { count: Math.ceil(seconds / 60) })

export function Loading() {
  const { t } = useTranslation()
  return (
    <p role="status" className="text-muted p-10">
      {t('state.loading')}
    </p>
  )
}

export function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="border-line rounded-lg border border-dashed px-6 py-14 text-center">
      <h2 className="font-semibold">{title}</h2>
      <p className="text-muted mx-auto mt-2 max-w-md">{text}</p>
    </div>
  )
}

/** What went wrong and what to do next, for the place where it happened. */
export function ErrorText({ error }: { error: unknown }) {
  const { t } = useTranslation()
  const { code, retryAfter } = toBackendError(error)
  return (
    <p role="alert" className="text-danger">
      {t(`error.${hasText(code) ? code : 'unknown'}`)}
      {retryAfter ? ` ${waitText(t, retryAfter)}` : null}
    </p>
  )
}

export function SuccessText({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="text-accent">
      {children}
    </p>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useTranslation()
  const { code } = toBackendError(error)
  return (
    <div role="alert" className="border-danger bg-surface rounded-lg border p-5">
      <h2 className="font-semibold">{t('error.title')}</h2>
      <p className="text-muted mt-2">{t(`error.${hasText(code) ? code : 'unknown'}`)}</p>
      {onRetry && (
        <Button className="mt-4" onClick={onRetry}>
          {t('state.retry')}
        </Button>
      )}
    </div>
  )
}
