import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import {
  toAiVideo,
  useAi,
  useAnalyticsOn,
  useFormat,
  useJob,
  useKnown,
  useRecords,
} from '../../app/hooks'
import { useKept } from '../../app/memory'
import { useAction } from '../../app/queries'
import { JobStatus } from '../../components/JobStatus'
import { ErrorText, Loading, SuccessText } from '../../components/states'
import { Button, Card, List, PageTitle, Select, Tag, TextArea } from '../../components/ui'
import { VideoTable } from '../../components/VideoTable'
import { summarizeChannel } from '../../core/ai/tasks'
import { backend, type Channel } from '../../core/backend'
import { toRows } from '../../core/filters'
import { sponsorMentions } from '../../core/planner'
import { records } from '../../core/records'
import { AiButton, AiLabel } from '../ai/AiGate'
import { VideoActions } from '../library/VideoActions'
import { ChannelReport } from './ChannelReport'

export function ChannelPage() {
  const { id = '' } = useParams()
  return <ChannelView key={id} id={id} />
}

function ChannelView({ id }: { id: string }) {
  const { t } = useTranslation()
  const format = useFormat()
  const navigate = useNavigate()
  const analytics = useAnalyticsOn()
  const [count, setCount] = useState<50 | 100 | 200>(50)
  const [videoIds, setVideoIds] = useKept<string[]>(`uploads-${id}`, [])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const known = useKnown(videoIds, [id])
  const channel = known.data?.channels.find((item) => item.id === id)
  const rows = known.data ? toRows(known.data.videos, known.data.channels) : []
  const videos = rows.map((row) => row.video)

  const watched = useRecords('watchlist').data?.find((item) => item.channel_id === id)
  const load = useJob(async (_: void, options) => {
    const found = await backend.channelUploads(id, count, options)
    setVideoIds(found.videos.map((video) => video.id))
  })
  const follow = useAction(() =>
    watched
      ? records.remove('watchlist', [watched.id])
      : records.save('watchlist', [{ fields: { channel_id: id } }]),
  )
  const save = useAction(() =>
    records.save('saved_items', [{ fields: { kind: 'channel', youtube_id: id } }]),
  )

  if (known.isPending) return <Loading />
  const tags = new Map<string, number>()
  for (const tag of videos.flatMap((video) => video.tags)) tags.set(tag, (tags.get(tag) ?? 0) + 1)
  const sponsors = videos.flatMap((video) =>
    sponsorMentions(video.description).map((line) => ({ video, line })),
  )

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link to="/channels" className="text-muted hover:underline">
          {t('nav.channels')}
        </Link>
        <PageTitle>{channel?.title ?? id}</PageTitle>
      </div>
      {channel ? <Numbers channel={channel} /> : <p>{t('channels.notLoaded')}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button look={watched ? 'secondary' : 'primary'} onClick={() => follow.mutate()}>
          {t(watched ? 'channels.unfollow' : 'channels.follow')}
        </Button>
        <Button look="secondary" onClick={() => save.mutate()}>
          {t('channels.save')}
        </Button>
        <Button
          look="secondary"
          onClick={() => void backend.openYoutube('channel', id).catch(() => undefined)}
        >
          {t('channels.openYoutube')}
        </Button>
        {save.isSuccess && <SuccessText>{t('common.saved')}</SuccessText>}
      </div>
      {follow.isError && <ErrorText error={follow.error} />}
      {save.isError && <ErrorText error={save.error} />}
      {watched && <Note key={watched.note} id={watched.id} note={watched.note} />}

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">{t('channels.uploads')}</h2>
        <div className="flex items-end gap-3">
          <Select
            label={t('channels.count')}
            value={count}
            onChange={(event) => setCount(Number(event.target.value) as typeof count)}
            options={[
              [50, '50'],
              [100, '100'],
              [200, '200'],
            ]}
          />
          {!load.isPending && (
            <Button look="secondary" onClick={() => load.mutate()}>
              {t(videos.length ? 'channels.reload' : 'channels.load')}
            </Button>
          )}
          <p className="text-muted pb-2 text-sm">{t('channels.cost')}</p>
        </div>
        <JobStatus job={load} />
        {rows.length > 0 && (
          <>
            <VideoActions rows={rows} selected={selected} />
            <VideoTable rows={rows} selected={selected} onSelect={setSelected} />
          </>
        )}
      </section>

      {rows.length > 0 && (
        <>
          <Summary rows={rows} />
          <Button
            look="secondary"
            className="self-start"
            onClick={() =>
              void navigate('/topics/find', {
                state: { videos: videoIds, keyword: channel?.title ?? '' },
              })
            }
          >
            {t('channels.findTopics')}
          </Button>
          <Card title={t('channels.tags')}>
            {tags.size === 0 ? (
              <p className="text-muted">{t('channels.noTags')}</p>
            ) : (
              <p className="flex flex-wrap gap-2">
                {[...tags]
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 40)
                  .map(([tag, times]) => (
                    <Tag key={tag}>
                      {tag} {times > 1 && <span className="text-muted">{times}</span>}
                    </Tag>
                  ))}
              </p>
            )}
          </Card>
          {sponsors.length > 0 && (
            <Card title={t('channels.sponsors')}>
              <p className="text-muted mb-3">{t('channels.sponsorsText')}</p>
              <List
                items={sponsors.slice(0, 20).map(({ video, line }, index) => (
                  <span key={index}>
                    {line} <span className="text-muted">({video.title})</span>
                  </span>
                ))}
              />
            </Card>
          )}
          {analytics && <ChannelReport id={id} videos={videos} />}
          <p className="text-muted text-sm">
            {t('video.source', { date: format.date(channel?.fetchedAt) })}
          </p>
        </>
      )}
    </div>
  )
}

function Numbers({ channel }: { channel: Channel }) {
  const { t } = useTranslation()
  const format = useFormat()
  const items = [
    [t('channels.subscribers'), format.number(channel.subscribers)],
    [t('channels.views'), format.number(channel.views)],
    [t('channels.videos'), format.number(channel.videoCount)],
    [t('channels.created'), format.date(channel.createdAt)],
    [t('channels.country'), channel.country ?? t('state.unknown')],
  ] as const
  return (
    <div className="flex flex-col gap-4">
      <dl className="flex flex-wrap gap-x-10 gap-y-3">
        {items.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted text-sm">{label}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {channel.description && (
        <p className="line-clamp-4 max-w-3xl whitespace-pre-line">{channel.description}</p>
      )}
    </div>
  )
}

function Note({ id, note }: { id: number; note: string }) {
  const { t } = useTranslation()
  const [text, setText] = useState(note)
  const save = useAction(() => records.save('watchlist', [{ id, fields: { note: text } }]))
  return (
    <div className="flex max-w-3xl flex-col items-start gap-3">
      <TextArea
        className="w-full"
        rows={2}
        label={t('channels.noteFor')}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <Button
        look="secondary"
        disabled={text === note || save.isPending}
        onClick={() => save.mutate()}
      >
        {t('common.save')}
      </Button>
      {save.isError && <ErrorText error={save.error} />}
    </div>
  )
}

function Summary({ rows }: { rows: ReturnType<typeof toRows> }) {
  const { t } = useTranslation()
  const { provider, languages } = useAi()
  const job = useJob((_: void, options) =>
    summarizeChannel(rows.map(toAiVideo), provider, languages.answer, options),
  )
  const result = job.data
  const titles = new Map(rows.map(({ video }) => [video.id, video.title]))
  return (
    <Card title={t('channels.summary')}>
      <div className="flex flex-col gap-4">
        <AiButton job={job} onRun={() => job.mutate()}>
          {t('channels.summarize')}
        </AiButton>
        {result && !job.isPending && (
          <>
            <p>{result.summary}</p>
            <div>
              <h3 className="mb-2 font-medium">{t('channels.themes')}</h3>
              <List
                items={result.themes.map((theme) => (
                  <span key={theme.name}>
                    {theme.name}
                    <span className="text-muted block text-sm">
                      {theme.evidence.map((video) => titles.get(video)).join(' · ')}
                    </span>
                  </span>
                ))}
              />
            </div>
            <div>
              <h3 className="mb-2 font-medium">{t('niches.formats')}</h3>
              <List items={result.formats} />
            </div>
            <AiLabel coverage={result.coverage} />
          </>
        )}
      </div>
    </Card>
  )
}
