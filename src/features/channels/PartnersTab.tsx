import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useFormat, useKnownRows, useRecords } from '../../app/hooks'
import { useKept } from '../../app/memory'
import { Card, List, TextField } from '../../components/ui'
import type { SearchResult } from '../../core/backend'
import { useFollowing } from './useFollowing'

/** A shortlist for working together, and channels worth following. */
export function PartnersTab() {
  const { t } = useTranslation()
  const format = useFormat()
  const [size, setSize] = useState('')
  const { channels } = useFollowing()
  const niches = useRecords('niches').data ?? []
  const [lastSearch] = useKept<SearchResult | null>('search-result', null)

  const own = Number(size)
  const close = channels
    .flatMap(({ channel }) => (channel?.subscribers ? channel : []))
    .map((channel) => ({ channel, distance: Math.abs(Math.log((channel.subscribers ?? 1) / own)) }))
    .sort((a, b) => a.distance - b.distance)

  const followed = new Set(channels.map(({ watched }) => watched.channel_id))
  const { rows } = useKnownRows([
    ...new Set([
      ...niches.flatMap((niche) => niche.evidence),
      ...(lastSearch?.videos.map((video) => video.id) ?? []),
    ]),
  ])
  const seen = new Map<string, { title: string; times: number }>()
  for (const { video, channel } of rows) {
    if (!channel || followed.has(channel.id)) continue
    const times = (seen.get(video.channelId)?.times ?? 0) + 1
    seen.set(video.channelId, { title: channel.title, times })
  }
  const often = [...seen]
    .filter(([, { times }]) => times > 1)
    .sort((a, b) => b[1].times - a[1].times)
    .slice(0, 20)

  return (
    <div className="flex flex-col gap-6">
      <Card title={t('channels.tabs.partners')}>
        <div className="flex flex-col gap-4">
          <p>{t('channels.partnersText')}</p>
          <TextField
            className="max-w-56"
            type="number"
            min={1}
            label={t('channels.yourSize')}
            value={size}
            onChange={(event) => setSize(event.target.value)}
          />
          {own > 0 && (
            <List
              items={close.slice(0, 20).map(({ channel }) => (
                <span key={channel.id}>
                  <Link to={`/channels/${channel.id}`} className="font-medium hover:underline">
                    {channel.title}
                  </Link>{' '}
                  <span className="text-muted">{format.compact(channel.subscribers)}</span>
                </span>
              ))}
            />
          )}
        </div>
      </Card>
      {often.length > 0 && (
        <Card title={t('channels.seen')}>
          <p className="text-muted mb-3">{t('channels.seenText')}</p>
          <List
            items={often.map(([id, { title, times }]) => (
              <span key={id}>
                <Link to={`/channels/${id}`} className="font-medium hover:underline">
                  {title}
                </Link>{' '}
                <span className="text-muted">{t('channels.times', { count: times })}</span>
              </span>
            ))}
          />
        </Card>
      )}
    </div>
  )
}
