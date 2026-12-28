import type { Channel, Video } from './backend'

export interface VideoRow {
  video: Video
  /** Missing when the channel no longer exists. */
  channel?: Channel
}

export function toRows(videos: readonly Video[], channels: readonly Channel[]): VideoRow[] {
  const byId = new Map(channels.map((channel) => [channel.id, channel]))
  return videos.map((video) => ({ video, channel: byId.get(video.channelId) }))
}

/** Filters that YouTube does not have. They work on loaded videos and cost nothing. */
export interface LocalFilters {
  minViews: number | null
  maxViews: number | null
  minSubscribers: number | null
  maxSubscribers: number | null
  /** Keep channels that hide their subscriber count. */
  hiddenSubscribers: boolean
  /** Date such as 2026-01-31. */
  channelAfter: string
  words: string[]
  channels: string[]
  noLive: boolean
}

export const noFilters: LocalFilters = {
  minViews: null,
  maxViews: null,
  minSubscribers: null,
  maxSubscribers: null,
  hiddenSubscribers: true,
  channelAfter: '',
  words: [],
  channels: [],
  noLive: false,
}

export type FilterStep = 'views' | 'subscribers' | 'channelAge' | 'words' | 'channels' | 'live'

const within = (value: number, min: number | null, max: number | null) =>
  (min === null || value >= min) && (max === null || value <= max)

/** Applies the filters one by one, so that the user sees which one removed what. */
export function applyFilters(rows: readonly VideoRow[], filters: LocalFilters) {
  const { minViews, maxViews, minSubscribers, maxSubscribers, channelAfter } = filters
  const words = filters.words.map((word) => word.toLowerCase()).filter(Boolean)
  const channels = filters.channels.map((name) => name.toLowerCase().trim()).filter(Boolean)

  const tests: [FilterStep, boolean, (row: VideoRow) => boolean][] = [
    [
      'views',
      minViews !== null || maxViews !== null,
      // An unknown number cannot be shown to pass.
      ({ video }) => video.views !== null && within(video.views, minViews, maxViews),
    ],
    [
      'subscribers',
      minSubscribers !== null || maxSubscribers !== null || !filters.hiddenSubscribers,
      ({ channel }) =>
        channel?.subscribers == null
          ? filters.hiddenSubscribers
          : within(channel.subscribers, minSubscribers, maxSubscribers),
    ],
    [
      'channelAge',
      channelAfter !== '',
      ({ channel }) => !!channel?.createdAt && channel.createdAt >= channelAfter,
    ],
    [
      'words',
      words.length > 0,
      ({ video }) => !words.some((word) => video.title.toLowerCase().includes(word)),
    ],
    [
      'channels',
      channels.length > 0,
      ({ channel }) =>
        !channels.some((name) =>
          [channel?.title, channel?.handle].some((known) => known?.toLowerCase() === name),
        ),
    ],
    ['live', filters.noLive, ({ video }) => video.liveStatus === null],
  ]

  let left = [...rows]
  const steps: { step: FilterStep; left: number }[] = []
  for (const [step, active, keep] of tests) {
    if (!active) continue
    left = left.filter(keep)
    steps.push({ step, left: left.length })
  }
  return { rows: left, steps }
}
