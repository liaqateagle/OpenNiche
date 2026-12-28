import { Plus, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useRecords } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { SaveFile } from '../../components/SaveFile'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/states'
import { Button, Checkbox, Select, Tag, TextField } from '../../components/ui'
import { topicsToCsv, topicsToMarkdown } from '../../core/export'
import { records, type Topic, type TopicStatus } from '../../core/records'
import { nearlySame } from '../../core/text'
import { MakeVideo } from './MakeVideo'

/** Three columns are enough for a creator. Older, finer states count to one of them. */
const columns = {
  idea: ['idea', 'researching'],
  filming: ['ready', 'filming'],
  published: ['published'],
  rejected: ['rejected'],
} as const satisfies Partial<Record<TopicStatus, readonly TopicStatus[]>>
type Column = keyof typeof columns
const columnNames = Object.keys(columns) as Column[]
const columnOf = (status: TopicStatus) =>
  columnNames.find((name) => (columns[name] as readonly TopicStatus[]).includes(status)) ?? 'idea'

export function BoardTab() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const topics = useRecords('topics')
  const niches = useRecords('niches').data ?? []
  const [niche, setNiche] = useState('*')
  const [title, setTitle] = useState('')
  const [dropped, setDropped] = useState(false)
  const visible = columnNames.filter((name) => dropped || name !== 'rejected')
  const [over, setOver] = useState<Column | null>(null)
  const move = useAction((row: { id: number; status: TopicStatus }) =>
    records.save('topics', [{ id: row.id, fields: { status: row.status } }]),
  )
  const add = useAction(() =>
    records.save('topics', [
      { fields: { title: title.trim(), ...(Number(niche) > 0 && { niche_id: Number(niche) }) } },
    ]),
  )
  if (topics.isPending) return <Loading />
  if (topics.isError) {
    return <ErrorState error={topics.error} onRetry={() => void topics.refetch()} />
  }
  const shown = topics.data.filter(
    (topic) => niche === '*' || String(topic.niche_id ?? '') === niche,
  )
  const similarTo = (topic: Topic) =>
    nearlySame(
      topic.title,
      topics.data.filter((other) => other.id !== topic.id).map((other) => other.title),
    )[0]

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end gap-4">
        <form
          className="flex flex-1 items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            add.mutate(undefined, { onSuccess: () => setTitle('') })
          }}
        >
          <TextField
            className="min-w-56 flex-1"
            label={t('topics.addLabel')}
            placeholder={t('topics.addExample')}
            maxLength={300}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <Button
            type="submit"
            look="secondary"
            icon={Plus}
            disabled={!title.trim() || add.isPending}
          >
            {t('topics.add')}
          </Button>
        </form>
        {niches.length > 0 && (
          <Select
            label={t('topics.showNiche')}
            value={niche}
            onChange={(event) => setNiche(event.target.value)}
            options={[
              ['*', t('topics.allNiches')],
              ['', t('topics.noNiche')],
              ...niches.map((n) => [n.id, n.name] as const),
            ]}
          />
        )}
      </div>
      {add.isError && <ErrorText error={add.error} />}
      {move.isError && <ErrorText error={move.error} />}
      {topics.data.length === 0 ? (
        <EmptyState section="idea" title={t('topics.emptyTitle')} text={t('topics.emptyText')}>
          <Button icon={Sparkles} onClick={() => void navigate('/topics/new')}>
            {t('topics.tabs.new')}
          </Button>
        </EmptyState>
      ) : (
        <>
          <p className="text-muted">{t('topics.boardText')}</p>
          <div className={`grid gap-4 ${dropped ? 'grid-cols-4' : 'grid-cols-3'}`}>
            {visible.map((status) => {
              const cards = shown.filter((topic) => columnOf(topic.status) === status)
              return (
                <section
                  key={status}
                  aria-label={t(`topics.status.${status}`)}
                  className={`rounded-2xl p-3 ${over === status ? 'bg-selected' : 'bg-hover'}`}
                  onDragOver={(event) => {
                    event.preventDefault()
                    setOver(status)
                  }}
                  onDragLeave={() => setOver(null)}
                  onDrop={(event) => {
                    event.preventDefault()
                    setOver(null)
                    const id = Number(event.dataTransfer.getData('text/plain'))
                    if (topics.data.some((topic) => topic.id === id)) move.mutate({ id, status })
                  }}
                >
                  <h2 className="mb-3 px-1 font-semibold">
                    {t(`topics.status.${status}`)}{' '}
                    <span className="text-muted">{cards.length}</span>
                  </h2>
                  <ul className="flex flex-col gap-3">
                    {cards.map((topic) => {
                      const similar = similarTo(topic)
                      return (
                        <li
                          key={topic.id}
                          draggable
                          onDragStart={(event) =>
                            event.dataTransfer.setData('text/plain', String(topic.id))
                          }
                          className="border-line bg-surface shadow-lift flex cursor-grab flex-col gap-2.5 rounded-xl border p-4"
                        >
                          <Link
                            to={`/topics/topic/${topic.id}`}
                            className="leading-snug font-semibold hover:underline"
                          >
                            {topic.title}
                          </Link>
                          {topic.labels.length > 0 && (
                            <p className="flex flex-wrap gap-1">
                              {topic.labels.map((label) => (
                                <Tag key={label}>{label}</Tag>
                              ))}
                            </p>
                          )}
                          {similar && (
                            <p className="text-danger text-sm">
                              {t('topics.similar', { title: similar })}
                            </p>
                          )}
                          {status !== 'published' && status !== 'rejected' && (
                            <MakeVideo topic={topic} />
                          )}
                          {/* The keyboard way to move a card. */}
                          <Select
                            hideLabel
                            className="text-sm"
                            label={t('topics.move', { title: topic.title })}
                            value={columnOf(topic.status)}
                            onChange={(event) =>
                              move.mutate({
                                id: topic.id,
                                status: event.target.value as TopicStatus,
                              })
                            }
                            options={columnNames.map((name) => [name, t(`topics.status.${name}`)])}
                          />
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )
            })}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {topics.data.some((topic) => topic.status === 'rejected') && (
              <Checkbox
                label={t('topics.showRejected')}
                checked={dropped}
                onChange={(event) => setDropped(event.target.checked)}
              />
            )}
            <SaveFile
              name="openniche-topics"
              kind="csv"
              content={() => topicsToCsv(shown, niches)}
              disabled={shown.length === 0}
            >
              {t('common.exportCsv')}
            </SaveFile>
            <SaveFile
              name="openniche-topics"
              kind="md"
              content={() => topicsToMarkdown(shown, new Date())}
              disabled={shown.length === 0}
            >
              {t('common.exportMd')}
            </SaveFile>
          </div>
        </>
      )}
    </div>
  )
}
