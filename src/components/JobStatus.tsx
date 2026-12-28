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
      <div className="flex items-center gap-4">
        <p role="status">
          {progress
            ? t(`job.${progress.step}`, { done: progress.done, total: progress.total })
            : t('job.working')}
        </p>
        <Button look="secondary" onClick={job.stop}>
          {t('job.stop')}
        </Button>
      </div>
    )
  }
  return job.isError ? <ErrorText error={job.error} /> : null
}
