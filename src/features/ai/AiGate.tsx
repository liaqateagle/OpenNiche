import { Sparkles, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useAi, type Job } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { JobStatus } from '../../components/JobStatus'
import { Button, List, More } from '../../components/ui'
import type { Coverage } from '../../core/ai/tasks'
import { backend } from '../../core/backend'

/** Shows its children only when an AI is ready and the user knows what it receives. */
export function AiGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const { provider, ready, noticeSeen } = useAi()
  const accept = useAction(() => backend.setSetting(`ai_notice.${provider}`, 'seen'))
  if (!ready) {
    return (
      <p>
        {t('aiGate.notReady')}{' '}
        <Link to="/settings/ai" className="text-accent underline underline-offset-3">
          {t('aiGate.connect')}
        </Link>
      </p>
    )
  }
  if (noticeSeen) return children
  return (
    <section className="border-accent bg-surface text-ink shadow-lift flex flex-col gap-3 rounded-2xl border p-6">
      <h3 className="font-semibold">{t('aiGate.noticeTitle', { provider })}</h3>
      <List items={[t('aiGate.sent1'), t('aiGate.sent2'), t('aiGate.sent3')]} />
      <p>{t('aiGate.never')}</p>
      <More label={t('aiGate.showExample')}>
        <p className="text-muted font-mono text-sm break-words">{t('aiGate.example')}</p>
      </More>
      {provider === 'gemini' && <p className="font-medium">{t('aiGate.gemini')}</p>}
      <p className="text-muted text-sm">{t('aiGate.noticeIntro')}</p>
      <Button className="self-start" disabled={accept.isPending} onClick={() => accept.mutate()}>
        {t('aiGate.agree')}
      </Button>
    </section>
  )
}

/** A button for an AI task, with its progress and problems. */
export function AiButton({
  job,
  onRun,
  disabled,
  look = 'primary',
  icon = Sparkles,
  children,
}: {
  job: Job
  onRun: () => void
  disabled?: boolean
  look?: 'primary' | 'secondary'
  icon?: LucideIcon
  children: ReactNode
}) {
  return (
    <AiGate>
      <div className="flex flex-col items-start gap-3">
        {!job.isPending && (
          <Button look={look} icon={icon} disabled={disabled} onClick={onRun}>
            {children}
          </Button>
        )}
        <JobStatus job={job} />
      </div>
    </AiGate>
  )
}

export function AiLabel({ coverage }: { coverage?: Coverage }) {
  const { t } = useTranslation()
  return (
    <p className="text-muted text-sm">
      {t('aiGate.label')}{' '}
      {coverage && coverage.used < coverage.total && t('aiGate.used', { ...coverage })}
    </p>
  )
}
