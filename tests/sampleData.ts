import type { Channel, Video } from '../src/core/backend'
import { sampleVideos } from '../src/core/ai/sample'

/** Made-up channels and videos. The IDs have the form of real ones but belong to nobody. */
const names = [...new Set(sampleVideos.map((video) => video.channel))]
const fetchedAt = '2026-12-28T10:00:00Z'

export const channels: Channel[] = names.map((title, index) => ({
  id: `UC${String(index).padStart(22, '0')}`,
  handle: `@${title.toLowerCase().replaceAll(' ', '')}`,
  title,
  description: `${title}: short films about the past.`,
  thumbnailUrl: null,
  country: index % 2 ? 'GB' : null,
  createdAt: `20${15 + index}-03-01T00:00:00Z`,
  // One channel hides its number.
  subscribers: index === 3 ? null : 900 * 4 ** index,
  views: 50_000 * 3 ** index,
  videoCount: 40 + index * 11,
  fetchedAt,
}))

const channelId = (name: string) => channels.find((channel) => channel.title === name)?.id ?? ''

export const videos: Video[] = Array.from({ length: 4 }, () => sampleVideos.slice(0, 15))
  .flat()
  .map((video, index) => ({
    id: `sample-${String(index).padStart(4, '0')}`,
    channelId: channelId(video.channel),
    title: index < 15 ? video.title : `${video.title}, part ${Math.floor(index / 15) + 1}`,
    description:
      index % 7 === 0
        ? 'A short look at the past.\nThis video is sponsored by Example Tools, use code PAST.'
        : 'A short look at the past.',
    tags: ['history', index % 2 ? 'medieval' : 'ancient'],
    thumbnailUrl: null,
    publishedAt: new Date(Date.UTC(2026, 11, 20) - index * 4 * 86_400_000).toISOString(),
    durationSeconds: index % 15 === 0 ? 55 : 480 + index * 7,
    language: 'en',
    liveStatus: index === 14 ? 'ended' : null,
    // Unknown for one video, and one that did far better than usual.
    views: index === 4 ? null : index === 6 ? 900_000 : 4_000 + ((index * 7919) % 20_000),
    likes: index * 13,
    comments: index * 2,
    fetchedAt,
  }))
