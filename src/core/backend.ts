import { Channel as IpcChannel, invoke, isTauri } from '@tauri-apps/api/core'
import { z } from 'zod'

/** The one error shape that every Rust command returns. */
const errorSchema = z.object({
  code: z.string(),
  message: z.string(),
  retryable: z.boolean(),
  retryAfter: z.number().nullish(),
})

export class BackendError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly retryable: boolean,
    /** Seconds to wait, when the service said so. */
    readonly retryAfter?: number,
  ) {
    super(message)
    this.name = 'BackendError'
  }
}

export function toBackendError(error: unknown): BackendError {
  if (error instanceof BackendError) return error
  const parsed = errorSchema.safeParse(error)
  if (parsed.success) {
    const { code, message, retryable, retryAfter } = parsed.data
    return new BackendError(code, message, retryable, retryAfter ?? undefined)
  }
  return new BackendError('unknown', 'Unexpected error', false)
}

async function call<T>(schema: z.ZodType<T>, command: string, args?: Record<string, unknown>) {
  if (!isTauri()) {
    throw new BackendError('not_in_app', 'This page was opened outside the desktop app', false)
  }
  try {
    return schema.parse(await invoke(command, args))
  } catch (error) {
    throw toBackendError(error)
  }
}

export const themes = ['system', 'light', 'dark'] as const
export type Theme = (typeof themes)[number]

/** Rust sends every setting as text. */
const limit = z.string().regex(/^\d+$/)

const settingsSchema = z.object({
  theme: z.enum(themes),
  language: z.enum(['en']),
  onboarding: z.enum(['pending', 'done']),
  search_limit: limit,
  unit_limit: limit,
  ai_timeout: limit,
  ai_answer_limit: limit,
  region: z.string(),
  content_language: z.string(),
  analytics: z.enum(['off', 'on']),
  mcp: z.enum(['off', 'on']),
  notifications: z.enum(['off', 'on']),
  my_niche: limit,
  quiet_from: limit,
  quiet_to: limit,
  search_days: limit,
  search_length: z.enum(['any', 'short', 'medium', 'long']),
  search_pages: limit,
  ai_provider: z.string(),
  'ai_address.ollama': z.string(),
  'ai_address.custom': z.string(),
})
const allSettingsSchema = settingsSchema.catchall(z.string())
export type Settings = z.infer<typeof allSettingsSchema>

/** The chosen model of a provider, or an empty string. */
export const modelOf = (settings: Settings, provider: string) =>
  settings[`ai_model.${provider}`] ?? ''

const keyStatusSchema = z.enum(['none', 'saved', 'session'])
export type KeyStatus = z.infer<typeof keyStatusSchema>

export const providerIds = [
  'groq',
  'gemini',
  'deepseek',
  'openrouter',
  'claude',
  'openai',
  'ollama',
  'custom',
] as const
export type ProviderId = (typeof providerIds)[number]

const providerSchema = z.object({
  id: z.enum(providerIds),
  needsKey: z.boolean(),
  ownAddress: z.boolean(),
  freeTier: z.boolean(),
  key: keyStatusSchema,
})
export type Provider = z.infer<typeof providerSchema>

const connectionsSchema = z.object({
  keychain: z.boolean(),
  youtube: keyStatusSchema,
  providers: z.array(providerSchema),
})
export type Connections = z.infer<typeof connectionsSchema>

const quotaSchema = z.object({
  searches: z.number(),
  searchLimit: z.number(),
  units: z.number(),
  unitLimit: z.number(),
})

const modelsSchema = z.array(z.object({ id: z.string(), name: z.string() }))
export type Model = z.infer<typeof modelsSchema>[number]

const appInfoSchema = z.object({
  version: z.string(),
  dataFolder: z.string(),
  dataBytes: z.number(),
  program: z.string(),
})

/** Other apps by the maker of OpenNiche. */
export type ToolId = 'musatts' | 'vidoptimus' | 'clipsonic' | 'scribeforge'

export type LinkName =
  | 'google_project'
  | 'google_api'
  | 'google_credentials'
  | 'youtube_terms'
  | 'google_privacy'
  | `keys_${Exclude<ProviderId, 'custom'>}`
  | `tool_${ToolId}`

/** `null` means that YouTube does not show the number. It is not zero. */
const count = z.number().nullable()
const optionalText = z.string().nullable()

const videoSchema = z.object({
  id: z.string(),
  channelId: z.string(),
  title: z.string(),
  description: z.string(),
  tags: z.array(z.string()),
  thumbnailUrl: optionalText,
  publishedAt: optionalText,
  durationSeconds: count,
  language: optionalText,
  liveStatus: z.enum(['live', 'upcoming', 'ended']).nullable(),
  views: count,
  likes: count,
  comments: count,
  fetchedAt: z.string(),
})
export type Video = z.infer<typeof videoSchema>

const channelSchema = z.object({
  id: z.string(),
  handle: optionalText,
  title: z.string(),
  description: z.string(),
  thumbnailUrl: optionalText,
  country: optionalText,
  createdAt: optionalText,
  subscribers: count,
  views: count,
  videoCount: count,
  fetchedAt: z.string(),
})
export type Channel = z.infer<typeof channelSchema>

export interface SearchFilters {
  order?: 'relevance' | 'date' | 'views'
  /** Under 4 minutes, 4 to 20, or over 20. */
  length?: 'any' | 'short' | 'medium' | 'long'
  withinDays?: number
  /** Dates such as 2026-01-31, used when `withinDays` is not set. */
  after?: string
  before?: string
  region?: string
  language?: string
  /** 1 to 5. Each page uses one search. */
  pages: number
}

export interface Search {
  query: string
  filters: SearchFilters
  /** Search again, even when the same search ran in the last 24 hours. */
  refresh: boolean
  /** Keeps the search and its results with a research project. */
  project?: number
}

const estimateSchema = z.object({ searches: z.number(), units: z.number() })

const detailsSchema = z.object({
  videos: z.array(videoSchema),
  channels: z.array(channelSchema),
})

const searchResultSchema = detailsSchema.extend({
  searchId: z.number(),
  searchedAt: z.string(),
  reused: z.boolean(),
  /** The error code that stopped later pages. */
  incomplete: optionalText,
})
export type SearchResult = z.infer<typeof searchResultSchema>

const uploadsSchema = z.object({ channel: channelSchema, videos: z.array(videoSchema) })

const uploadsManySchema = z.array(z.object({ channelId: z.string(), videos: z.array(videoSchema) }))
export type ChannelUploads = z.infer<typeof uploadsManySchema>[number]

const commentsSchema = z.object({
  comments: z.array(
    z.object({ id: z.string(), videoId: z.string(), text: z.string(), likes: count }),
  ),
  /** Videos with comments turned off, or that no longer exist. */
  unavailable: z.array(z.string()),
})
export type Comments = z.infer<typeof commentsSchema>

const checkedSchema = z.object({
  checked: z.number(),
  failed: z.array(z.tuple([z.string(), z.string()])),
  alerts: z.number(),
})

const momentsSchema = z.array(z.object({ at: z.string(), views: count, subscribers: count }))
export type Moment = z.infer<typeof momentsSchema>[number]

const sentSchema = z.array(
  z.object({ kind: z.enum(['video', 'channel', 'handle']), id: z.string() }),
)
export type Sent = z.infer<typeof sentSchema>[number]

export interface SaveRow {
  /** Leave out to create a new item. */
  id?: number
  fields?: Record<string, string | number | null>
  /** Video IDs. Leave out to keep them. */
  evidence?: string[]
  tags?: string[]
}

const progressSchema = z.object({
  step: z.enum(['searching', 'videos', 'channels', 'comments']),
  done: z.number(),
  total: z.number(),
})
export type Progress = z.infer<typeof progressSchema>

export interface JobOptions {
  /** Stops the job. The promise then fails with the code `cancelled`. */
  signal?: AbortSignal
  onProgress?: (progress: Progress) => void
}

const nothing = z.null()

/** Runs a long command that can be cancelled. */
async function runJob<T>(
  schema: z.ZodType<T>,
  command: string,
  args: Record<string, unknown>,
  { signal, onProgress }: JobOptions = {},
) {
  if (signal?.aborted) throw new BackendError('cancelled', 'Stopped before it started', false)
  const job = crypto.randomUUID()
  const cancel = () => void call(nothing, 'job_cancel', { job }).catch(() => undefined)
  const progress = new IpcChannel<unknown>((message) => {
    const parsed = progressSchema.safeParse(message)
    if (parsed.success) onProgress?.(parsed.data)
  })
  signal?.addEventListener('abort', cancel)
  try {
    return await call(schema, command, { ...args, job, progress })
  } finally {
    signal?.removeEventListener('abort', cancel)
  }
}

export interface AiMessage {
  role: 'user' | 'assistant'
  content: string
}

/** Use `runTask` in `ai/run.ts`, which also checks the answer. */
export interface AiTask {
  name: string
  promptVersion: string
  system: string
  messages: AiMessage[]
  schema: Record<string, unknown>
}

const aiAnswerSchema = z.object({
  text: z.string(),
  provider: z.string(),
  model: z.string(),
  inputTokens: count,
  outputTokens: count,
})

export interface AiConnection {
  provider: ProviderId
  /** Leave out to use the saved key. */
  key?: string
  address?: string
  sessionOnly: boolean
}

export const backend = {
  appInfo: () => call(appInfoSchema, 'app_info'),
  getSettings: () => call(allSettingsSchema, 'settings_get'),
  setSetting: (key: string, value: string) => call(nothing, 'settings_set', { key, value }),
  connections: () => call(connectionsSchema, 'connections_get'),
  quota: () => call(quotaSchema, 'quota_get'),
  connectYoutube: (key: string, sessionOnly: boolean) =>
    call(nothing, 'youtube_connect', { key, sessionOnly }),
  testYoutube: () => call(nothing, 'youtube_test'),
  disconnectYoutube: () => call(nothing, 'youtube_disconnect'),
  estimateSearch: (search: Search) => call(estimateSchema, 'search_estimate', { ...search }),
  search: (search: Search, options?: JobOptions) =>
    runJob(searchResultSchema, 'search_run', { ...search }, options),
  channelUploads: (channel: string, count: 50 | 100 | 200, options?: JobOptions) =>
    runJob(uploadsSchema, 'channel_uploads', { channel, count }, options),
  /** Loads details again after the 30-day cleanup. */
  loadVideos: (ids: string[], options?: Pick<JobOptions, 'signal'>) =>
    runJob(detailsSchema, 'videos_load', { ids }, options),
  /** Details that are already here. Never uses quota. */
  knownDetails: (videos: string[], channels: string[] = []) =>
    call(detailsSchema, 'details_known', { videos, channels }),
  matchVideos: (text: string, limit: number) =>
    call(z.array(z.string()), 'videos_match', { text, limit }),
  projectVideos: (project: number) => call(z.array(z.string()), 'project_videos', { project }),
  history: (id: string) => call(momentsSchema, 'stats_history', { id }),
  /** The last 50 uploads of up to 500 channels, about 2 units each. */
  uploadsMany: (channels: string[], options?: JobOptions) =>
    runJob(uploadsManySchema, 'uploads_many', { channels }, options),
  /** Up to 10 videos, 1 unit each. */
  loadComments: (videos: string[], options?: JobOptions) =>
    runJob(commentsSchema, 'comments_load', { videos }, options),
  checkChannels: (channels: string[], options?: JobOptions) =>
    runJob(checkedSchema, 'channels_check', { channels }, options),
  /** Use `records` in `records.ts`, which knows the columns. */
  listRecords: (table: string, filter?: { column: string; value: string | number }) =>
    call(z.array(z.unknown()), 'records_list', { table, filter: filter ?? null }),
  changeRecords: (table: string, save: SaveRow[], remove: number[]) =>
    call(z.array(z.number()), 'records_change', { table, save, remove }),
  importProject: (file: unknown) => call(z.number(), 'project_import', { file }),
  /** False when the user closes the dialog. */
  saveFile: (name: string, kind: 'csv' | 'md' | 'json' | 'ics', content: string) =>
    call(z.boolean(), 'file_save', { name, kind, content }),
  openFile: () => call(z.string().nullable(), 'file_open'),
  notify: (text: string) => call(nothing, 'notify', { text }),
  openYoutube: (kind: 'video' | 'channel', id: string) =>
    call(nothing, 'youtube_open', { kind, id }),
  takeSent: () => call(sentSchema, 'sent_take'),
  connectAi: (connection: AiConnection) => call(modelsSchema, 'ai_connect', { ...connection }),
  askAi: (task: AiTask, options?: Pick<JobOptions, 'signal'>) =>
    runJob(aiAnswerSchema, 'ai_ask', { task }, options),
  disconnectAi: (provider: ProviderId) => call(nothing, 'ai_disconnect', { provider }),
  backup: () => call(z.boolean(), 'data_backup'),
  restore: () => call(z.boolean(), 'data_restore'),
  clearYoutube: () => call(nothing, 'data_clear_youtube'),
  erase: () => call(nothing, 'data_erase'),
  openLink: (name: LinkName) => call(nothing, 'link_open', { name }),
}
