import { Clapperboard } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useRecords } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { ErrorText } from '../../components/states'
import { Button } from '../../components/ui'
import { startVideo } from '../../core/flow'
import type { Topic } from '../../core/records'

/** The step from an idea to a video, wherever an idea is shown. */
export function MakeVideo({
  topic,
  look = 'secondary',
  size = 'small',
}: {
  topic: Topic
  look?: 'primary' | 'secondary'
  size?: 'normal' | 'small'
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const started = useRecords('drafts').data?.some((draft) => draft.topic_id === topic.id)
  const start = useAction(() => startVideo(topic))
  return (
    <>
      <Button
        look={look}
        size={size}
        icon={Clapperboard}
        disabled={start.isPending}
        aria-label={`${t(started ? 'topics.goOn' : 'topics.make')}: ${topic.title}`}
        onClick={() =>
          start.mutate(undefined, { onSuccess: (id) => void navigate(`/planner/draft/${id}`) })
        }
      >
        {t(started ? 'topics.goOn' : 'topics.make')}
      </Button>
      {start.isError && <ErrorText error={start.error} />}
    </>
  )
}
