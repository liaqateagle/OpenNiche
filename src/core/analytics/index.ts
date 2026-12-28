/**
 * OpenNiche estimates, calculated on this computer. They are not YouTube data,
 * and YouTube has not approved them. Used only when the user turns on Analytics,
 * and no other part of the app depends on this folder.
 */
import type { Channel, Video } from '../backend'
import type { VideoRow } from '../filters'
import { words } from '../text'

const DAY = 86_400_000

/** Fewer comparable uploads than this give no result. */
export const MIN_UPLOADS = 5
/** Younger videos are still collecting views. */
const MIN_AGE_DAYS = 3
/** Videos of 3 minutes or less are compared with each other. */
const SHORT_SECONDS = 180

export function median(values: readonly number[]) {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const upper = sorted[middle] ?? 0
  return sorted.length % 2 ? upper : ((sorted[middle - 1] ?? 0) + upper) / 2
}

export function ageInDays(video: Video, now: Date) {
  if (!video.publishedAt) return null
  const days = (now.getTime() - Date.parse(video.publishedAt)) / DAY
  return days >= 0 ? days : null
}

const isShort = (video: Video) =>
  video.durationSeconds === null ? null : video.durationSeconds <= SHORT_SECONDS

/**
 * Share of the views of the first 30 days that a video usually has at a given
 * age. The values come from youtube-niche-finder, see THIRD_PARTY_NOTICES.md.
 */
const growth = [
  [0, 0.2],
  [1, 0.35],
  [2, 0.45],
  [3, 0.52],
  [5, 0.61],
  [7, 0.68],
  [10, 0.75],
  [14, 0.82],
  [21, 0.91],
  [30, 1],
] as const

export function expectedShare(age: number) {
  if (age >= 30) return 1
  const next = growth.findIndex(([day]) => day >= age)
  const [endDay, end] = growth[next] ?? [30, 1]
  const [startDay, start] = growth[next - 1] ?? [endDay, end]
  return endDay === startDay
    ? end
    : start + ((age - startDay) / (endDay - startDay)) * (end - start)
}

// ---------------------------------------------------------------- outliers

export interface Outlier {
  /** Views compared with what is usual for this channel. 2 means twice as many. */
  multiplier: number
  usualViews: number
  /** How many uploads were compared. */
  sample: number
}

/** `null` means "not enough data". */
export function outlier(video: Video, uploads: readonly Video[], now: Date): Outlier | null {
  const age = ageInDays(video, now)
  const short = isShort(video)
  if (video.views === null || age === null || short === null) return null
  const compared = uploads.filter(
    (other) =>
      other.id !== video.id &&
      other.liveStatus === null &&
      isShort(other) === short &&
      (ageInDays(other, now) ?? 0) >= MIN_AGE_DAYS,
  )
  const views = compared.flatMap((other) => other.views ?? [])
  const usualViews = median(views)
  if (views.length < MIN_UPLOADS || !usualViews) return null
  return {
    // A young video is compared with the part of its views that it should have by now.
    multiplier: video.views / (usualViews * expectedShare(age)),
    usualViews,
    sample: views.length,
  }
}

export function viewsPerDay(video: Video, now: Date) {
  const age = ageInDays(video, now)
  return video.views === null || age === null ? null : video.views / Math.max(age, 1)
}

export const viewsPerSubscriber = (video: Video, channel?: Channel) =>
  video.views === null || !channel?.subscribers ? null : video.views / channel.subscribers

// ----------------------------------------------------------------- channel

export interface ChannelReport {
  usualViews: number | null
  sample: number
  uploadsPerWeek: number | null
  /** Newer uploads compared with older ones. 1 means the same. */
  trend: number | null
  /** 0 is Sunday. */
  bestDays: { day: number; multiplier: number; sample: number }[]
  /** Uploads far above the usual views. */
  breakouts: { video: Video; outlier: Outlier }[]
}

export function channelReport(uploads: readonly Video[], now: Date): ChannelReport {
  const settled = uploads
    .filter((video) => video.views !== null && (ageInDays(video, now) ?? 0) >= MIN_AGE_DAYS)
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
  const views = settled.map((video) => video.views ?? 0)
  const usualViews = views.length >= MIN_UPLOADS ? median(views) : null

  const dates = uploads.flatMap((video) => (video.publishedAt ? Date.parse(video.publishedAt) : []))
  const weeks = dates.length > 1 ? (Math.max(...dates) - Math.min(...dates)) / (7 * DAY) : 0

  const half = Math.floor(settled.length / 2)
  const newer = median(views.slice(0, half))
  const older = median(views.slice(half))

  const all = uploads.flatMap((video) => {
    const result = outlier(video, uploads, now)
    return result ? [{ video, outlier: result }] : []
  })
  const byDay = new Map<number, number[]>()
  for (const { video, outlier } of all) {
    const day = new Date(video.publishedAt ?? 0).getDay()
    byDay.set(day, [...(byDay.get(day) ?? []), outlier.multiplier])
  }
  return {
    usualViews,
    sample: views.length,
    uploadsPerWeek: weeks >= 1 ? (dates.length - 1) / weeks : null,
    trend: half >= MIN_UPLOADS && newer !== null && older ? newer / older : null,
    bestDays:
      all.length < 20
        ? []
        : [...byDay]
            .filter(([, values]) => values.length >= 3)
            .map(([day, values]) => ({
              day,
              multiplier: median(values) ?? 0,
              sample: values.length,
            }))
            .sort((a, b) => b.multiplier - a.multiplier)
            .slice(0, 3),
    breakouts: all
      .filter(({ outlier }) => outlier.multiplier >= 3)
      .sort((a, b) => b.outlier.multiplier - a.outlier.multiplier)
      .slice(0, 10),
  }
}

// ------------------------------------------------------------------ niches

export const parts = ['demand', 'space', 'newcomers', 'small'] as const
export type Part = (typeof parts)[number]
export type Weights = Record<Part, number>
export const equalWeights: Weights = { demand: 25, space: 25, newcomers: 25, small: 25 }

export interface NicheReport {
  sample: number
  /** The measured values behind the points, or `null` when unknown. */
  values: Record<Part, number | null>
  /** 0 to 100 for each part. */
  points: Record<Part, number | null>
}

/** Fewer videos than this say little about a niche. */
export const MIN_NICHE_VIDEOS = 20

const ramp = (value: number, low: number, high: number) =>
  Math.round(Math.min(1, Math.max(0, (value - low) / (high - low))) * 100)

/**
 * Four parts of a niche, from loaded videos only:
 * demand: usual views per day; space: how few of the videos are from the last 30 days;
 * newcomers: share of videos from channels younger than a year;
 * small: share of videos from channels under 100,000 subscribers.
 */
export function nicheReport(rows: readonly VideoRow[], now: Date): NicheReport {
  const none = { demand: null, space: null, newcomers: null, small: null }
  if (rows.length < MIN_NICHE_VIDEOS) return { sample: rows.length, values: none, points: none }
  const share = (known: readonly VideoRow[], test: (row: VideoRow) => boolean) =>
    known.length < MIN_NICHE_VIDEOS / 2 ? null : known.filter(test).length / known.length

  const demand = median(rows.flatMap(({ video }) => viewsPerDay(video, now) ?? []))
  const recent = share(
    rows.filter(({ video }) => ageInDays(video, now) !== null),
    ({ video }) => (ageInDays(video, now) ?? 0) <= 30,
  )
  const newcomers = share(
    rows.filter(({ channel }) => channel?.createdAt),
    ({ channel }) => now.getTime() - Date.parse(channel?.createdAt ?? '') < 365 * DAY,
  )
  const small = share(
    rows.filter(({ channel }) => channel?.subscribers != null),
    ({ channel }) => (channel?.subscribers ?? 0) < 100_000,
  )
  return {
    sample: rows.length,
    values: { demand, space: recent === null ? null : 1 - recent, newcomers, small },
    points: {
      // From 10 to 10,000 views a day, in steps of ten.
      demand: demand === null ? null : ramp(Math.log10(Math.max(demand, 1)), 1, 4),
      space: recent === null ? null : ramp(1 - recent, 0.3, 1),
      newcomers: newcomers === null ? null : ramp(newcomers, 0, 0.4),
      small: small === null ? null : ramp(small, 0.1, 0.8),
    },
  }
}

/** The weighted average of the known parts. `null` when a part with weight is unknown. */
export function nicheScore(report: NicheReport, weights: Weights) {
  const used = parts.filter((part) => weights[part] > 0)
  const total = used.reduce((sum, part) => sum + weights[part], 0)
  if (total === 0 || used.some((part) => report.points[part] === null)) return null
  return Math.round(
    used.reduce((sum, part) => sum + (report.points[part] ?? 0) * weights[part], 0) / total,
  )
}

/** Word pairs that several channels use, with the usual views per day of their videos. */
export function risingPhrases(rows: readonly VideoRow[], now: Date) {
  const found = new Map<string, { channels: Set<string>; speeds: number[] }>()
  for (const { video } of rows) {
    const speed = viewsPerDay(video, now)
    if (speed === null || (ageInDays(video, now) ?? 999) > 90) continue
    const list = words(video.title)
    const pairs = new Set(list.slice(1).map((word, index) => `${list[index]} ${word}`))
    for (const pair of pairs) {
      const entry = found.get(pair) ?? { channels: new Set<string>(), speeds: [] }
      entry.channels.add(video.channelId)
      entry.speeds.push(speed)
      found.set(pair, entry)
    }
  }
  return [...found]
    .filter(([, { channels }]) => channels.size >= 3)
    .map(([phrase, { channels, speeds }]) => ({
      phrase,
      channels: channels.size,
      videos: speeds.length,
      viewsPerDay: median(speeds) ?? 0,
    }))
    .sort((a, b) => b.viewsPerDay - a.viewsPerDay)
    .slice(0, 15)
}

// ------------------------------------------------------------------- money

export interface MoneyInput {
  viewsPerVideo: number
  videosPerMonth: number
  /** Income for 1,000 views: careful, middle and hopeful. */
  rpm: readonly [number, number, number]
  costPerVideo: number
  costPerMonth: number
}

export function money({ viewsPerVideo, videosPerMonth, rpm, ...costs }: MoneyInput) {
  const monthlyCost = costs.costPerVideo * videosPerMonth + costs.costPerMonth
  return rpm.map((rate) => {
    const income = ((viewsPerVideo * videosPerMonth) / 1000) * rate
    return {
      income,
      profit: income - monthlyCost,
      /** Views each video needs to pay for everything. */
      breakEven:
        rate > 0 && videosPerMonth > 0
          ? Math.ceil(((monthlyCost / rate) * 1000) / videosPerMonth)
          : null,
    }
  })
}

// ---------------------------------------------------------------- warnings

export type Warning = 'sameTitles' | 'sameLength' | 'manyUploads'

/** Patterns that can look mass-produced. Reasons to look closer, not accusations. */
export function warnings(uploads: readonly Video[]): Warning[] {
  if (uploads.length < 10) return []
  const found: Warning[] = []
  const starts = new Map<string, number>()
  for (const video of uploads) {
    const start = words(video.title.replace(/\d+/g, '')).slice(0, 3).join(' ')
    if (start) starts.set(start, (starts.get(start) ?? 0) + 1)
  }
  if (Math.max(0, ...starts.values()) / uploads.length > 0.5) found.push('sameTitles')

  const lengths = uploads.flatMap((video) => video.durationSeconds ?? [])
  const usual = median(lengths)
  if (usual && usual > SHORT_SECONDS && lengths.length >= 10) {
    const near = lengths.filter((length) => Math.abs(length - usual) <= 5).length
    if (near / lengths.length > 0.8) found.push('sameLength')
  }
  const dates = uploads.flatMap((video) => (video.publishedAt ? Date.parse(video.publishedAt) : []))
  const days = (Math.max(...dates) - Math.min(...dates)) / DAY
  if (dates.length >= 10 && dates.length / Math.max(days, 1) > 3) found.push('manyUploads')
  return found
}
