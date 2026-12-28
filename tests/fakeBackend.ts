import { clearMocks, mockIPC } from '@tauri-apps/api/mocks'
import {
  providerIds,
  type Channel,
  type KeyStatus,
  type SaveRow,
  type Video,
} from '../src/core/backend'

type FakeRow = Record<string, unknown> & { id: number }

/** The columns that Rust fills in. */
const defaults: Record<string, Record<string, unknown>> = {
  projects: { goal: '', language: null, region: null, details: '{}' },
  niches: {
    description: '',
    audience: '',
    reason: '',
    details: '{}',
    source: 'user',
    status: 'new',
    notes: '',
    evidence: [],
    labels: [],
  },
  topics: {
    niche_id: null,
    angle: '',
    hook: '',
    outline: '',
    details: '{}',
    source: 'user',
    status: 'idea',
    notes: '',
    evidence: [],
    labels: [],
  },
  drafts: {
    topic_id: null,
    title: '',
    description: '',
    tags: '[]',
    script: '',
    planned_at: null,
    published_video_id: null,
    details: '{}',
    notes: '',
  },
  transcripts: { video_id: null, details: '{}' },
  saved_items: { folder: '', note: '', labels: [] },
  watchlist: { group_name: '', auto_refresh: 0, note: '', added_at: '', checked_at: null },
}

type Handler = (args: Record<string, unknown>) => unknown

/** Stands in for the Rust side, with the same commands and answers. */
export function startFakeBackend(settings: Record<string, string> = {}) {
  const state = {
    settings: {
      theme: 'light',
      language: 'en',
      onboarding: 'done',
      search_limit: '100',
      unit_limit: '10000',
      ai_timeout: '5',
      ai_answer_limit: '0',
      region: '',
      content_language: '',
      analytics: 'off',
      mcp: 'off',
      notifications: 'on',
      my_niche: '0',
      quiet_from: '22',
      quiet_to: '8',
      search_days: '0',
      search_length: 'any',
      search_pages: '1',
      ai_provider: 'none',
      'ai_address.ollama': 'http://localhost:11434/v1',
      'ai_address.custom': '',
      ...settings,
    } as Record<string, string>,
    keychain: true,
    keys: {} as Record<string, KeyStatus>,
    videos: [] as Video[],
    channels: [] as Channel[],
    /** Video IDs that every search finds. */
    found: [] as string[],
    projectVideos: {} as Record<number, string[]>,
    tables: {} as Record<string, FakeRow[]>,
    /** What was saved with `file_save`. */
    files: [] as { name: string; kind: string; content: string }[],
    calls: [] as { command: string; args: Record<string, unknown> }[],
    /** Replace a command here to change its answer. */
    handlers: {} as Record<string, Handler>,
  }
  const status = (sessionOnly: unknown): KeyStatus => (sessionOnly ? 'session' : 'saved')

  const details = (videoIds: string[], channelIds: string[] = []) => {
    const videos = videoIds.flatMap((id) => state.videos.find((video) => video.id === id) ?? [])
    const wanted = new Set([...channelIds, ...videos.map((video) => video.channelId)])
    return { videos, channels: state.channels.filter((channel) => wanted.has(channel.id)) }
  }
  let lastId = 100
  const change = (table: string, save: SaveRow[], remove: number[]) => {
    const rows = (state.tables[table] ??= [])
    const ids = save.map((row) => {
      const parts = {
        ...row.fields,
        ...(row.evidence && { evidence: row.evidence }),
        ...(row.tags && { labels: row.tags }),
      }
      const known = rows.find(
        (old) =>
          old.id === row.id ||
          (row.id === undefined &&
            ((table === 'saved_items' && old.youtube_id === row.fields?.youtube_id) ||
              (table === 'watchlist' && old.channel_id === row.fields?.channel_id))),
      )
      if (known) {
        if (row.id !== undefined) Object.assign(known, parts)
        return known.id
      }
      const created_at = '2026-12-28T10:00:00Z'
      rows.unshift({ ...defaults[table], created_at, ...parts, id: ++lastId })
      return lastId
    })
    state.tables[table] = rows.filter((row) => !remove.includes(row.id))
    return ids
  }

  const commands: Record<string, Handler> = {
    records_list: ({ table, filter }) => {
      const wanted = filter as { column: string; value: unknown } | null
      return structuredClone(
        (state.tables[String(table)] ?? []).filter(
          (row) => !wanted || row[wanted.column] === wanted.value,
        ),
      )
    },
    records_change: ({ table, save, remove }) =>
      change(String(table), save as SaveRow[], remove as number[]),
    project_videos: ({ project }) => state.projectVideos[Number(project)] ?? [],
    details_known: ({ videos, channels }) => details(videos as string[], channels as string[]),
    videos_load: ({ ids }) => details(ids as string[]),
    videos_match: ({ text }) =>
      state.videos
        .filter((video) =>
          String(text)
            .toLowerCase()
            .split(' ')
            .some((word) => word.length > 3 && video.title.toLowerCase().includes(word)),
        )
        .map((video) => video.id),
    search_estimate: ({ filters }) => {
      const { pages } = filters as { pages: number }
      return { searches: pages, units: pages * 2 }
    },
    search_run: ({ project }) => {
      if (typeof project === 'number') {
        const known = state.projectVideos[project] ?? []
        state.projectVideos[project] = [...new Set([...known, ...state.found])]
      }
      return {
        searchId: 1,
        searchedAt: '2026-12-28T10:00:00Z',
        reused: false,
        incomplete: null,
        ...details(state.found),
      }
    },
    channel_uploads: ({ channel }) => ({
      channel: state.channels.find((c) => c.id === channel || c.handle === channel),
      videos: state.videos.filter((video) => video.channelId === channel),
    }),
    uploads_many: ({ channels }) =>
      (channels as string[]).map((channelId) => ({
        channelId,
        videos: state.videos.filter((video) => video.channelId === channelId),
      })),
    channels_check: ({ channels }) => ({
      checked: (channels as string[]).length,
      failed: [],
      alerts: 0,
    }),
    comments_load: ({ videos }) => ({
      comments: (videos as string[]).map((videoId, index) => ({
        id: `comment-${index}`,
        videoId,
        text: 'How long did this take to build?',
        likes: 3,
      })),
      unavailable: [],
    }),
    stats_history: () => [],
    file_save: ({ name, kind, content }) => {
      state.files.push({ name: String(name), kind: String(kind), content: String(content) })
      return true
    },
    file_open: () => null,
    sent_take: () => [],
    notify: () => null,
    youtube_open: () => null,
    settings_get: () => ({ ...state.settings }),
    settings_set: ({ key, value }) => {
      state.settings[String(key)] = String(value)
      return null
    },
    app_info: () => ({
      version: '1.2.3',
      dataFolder: 'C:\\data',
      dataBytes: 2_500_000,
      program: 'C:\\openniche.exe',
    }),
    quota_get: () => ({ searches: 3, searchLimit: 100, units: 1200, unitLimit: 10000 }),
    connections_get: () => ({
      keychain: state.keychain,
      youtube: state.keys.youtube ?? 'none',
      providers: providerIds.map((id) => ({
        id,
        needsKey: id !== 'ollama' && id !== 'custom',
        ownAddress: id === 'ollama' || id === 'custom',
        freeTier: id === 'groq' || id === 'gemini',
        key: state.keys[id] ?? 'none',
      })),
    }),
    youtube_connect: ({ sessionOnly }) => {
      state.keys.youtube = status(sessionOnly)
      return null
    },
    youtube_test: () => null,
    youtube_disconnect: () => {
      delete state.keys.youtube
      return null
    },
    ai_connect: ({ provider, key, sessionOnly }) => {
      if (key) state.keys[String(provider)] = status(sessionOnly)
      state.settings.ai_provider = String(provider)
      return [
        { id: 'fast-model', name: 'Fast' },
        { id: 'big-model', name: 'Big' },
      ]
    },
    data_erase: () => {
      state.tables = {}
      state.settings.onboarding = 'pending'
      state.keys = {}
      return null
    },
    link_open: () => null,
  }

  Object.assign(globalThis, { isTauri: true })
  mockIPC((command, payload) => {
    const args = (payload ?? {}) as Record<string, unknown>
    state.calls.push({ command, args })
    const handler = state.handlers[command] ?? commands[command]
    if (!handler) throw new Error(`Unexpected command ${command}`)
    return handler(args)
  })
  return state
}

export function stopFakeBackend() {
  clearMocks()
  Object.assign(globalThis, { isTauri: false })
}

export const fail = (code: string) => () => {
  throw { code, message: 'technical detail', retryable: false }
}
