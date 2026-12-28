import { LoaderCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Job } from '../app/hooks'
import { ErrorText } from './states'
import { Button } from './ui'

/** Progress with a stop button, or the problem. */
export function JobStatus({ job }: { job: Job }) {
  const { t } = useTranslation()
  if (job.isPending) {
    const { progress } = job
    return (
      <div className="border-line bg-surface flex max-w-xl items-center gap-4 rounded-2xl border p-4">
        <LoaderCircle
          aria-hidden
          className="text-accent size-6 shrink-0 motion-safe:animate-spin"
        />
        <p role="status" className="flex-1">
          {progress
            ? t(`job.${progress.step}`, { done: progress.done, total: progress.total })
            : t('job.working')}
        </p>
        <Button look="secondary" size="small" onClick={job.stop}>
          {t('job.stop')}
        </Button>
      </div>
    )
  }
  return job.isError ? <ErrorText error={job.error} /> : null
}
