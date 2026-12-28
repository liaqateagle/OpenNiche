import type { TFunction } from 'i18next'
import { CircleCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toBackendError } from '../core/backend'
import en from '../locales/en.json'
import { SectionIcon, type Section } from './PageHeader'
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

/** An empty page says what will be here and offers the way to fill it. */
export function EmptyState({
  title,
  text,
  section,
  children,
}: {
  title: string
  text: string
  section?: Section
  /** The button that starts it. */
  children?: ReactNode
}) {
  return (
    <div className="border-line bg-surface flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-12 text-center">
      {section && <SectionIcon section={section} />}
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="text-muted max-w-md">{text}</p>
      {children && <div className="mt-2">{children}</div>}
    </div>
  )
}

/** What went wrong and what to do next, for the place where it happened. */
export function ErrorText({ error }: { error: unknown }) {
  const { t } = useTranslation()
  const { code, retryAfter } = toBackendError(error)
  return (
    <p role="alert" className="text-danger font-medium">
      {t(`error.${hasText(code) ? code : 'unknown'}`)}
      {retryAfter ? ` ${waitText(t, retryAfter)}` : null}
    </p>
  )
}

export function SuccessText({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="text-accent inline-flex items-center gap-1.5 font-medium">
      <CircleCheck aria-hidden className="size-4.5 shrink-0" />
      <span>{children}</span>
    </p>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useTranslation()
  const { code } = toBackendError(error)
  return (
    <div role="alert" className="border-danger bg-surface rounded-2xl border p-6">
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
