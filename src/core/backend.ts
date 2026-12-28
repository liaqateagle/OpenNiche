import { invoke, isTauri } from '@tauri-apps/api/core'
import { z } from 'zod'

/** The one error shape that every Rust command returns. */
const errorSchema = z.object({
  code: z.string(),
  message: z.string(),
  retryable: z.boolean(),
})

export class BackendError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly retryable: boolean,
  ) {
    super(message)
    this.name = 'BackendError'
  }
}

export function toBackendError(error: unknown): BackendError {
  if (error instanceof BackendError) return error
  const parsed = errorSchema.safeParse(error)
  if (parsed.success) {
    return new BackendError(parsed.data.code, parsed.data.message, parsed.data.retryable)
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
})

export type LinkName =
  | 'google_project'
  | 'google_api'
  | 'google_credentials'
  | 'youtube_terms'
  | 'google_privacy'
  | `keys_${Exclude<ProviderId, 'custom'>}`

export interface AiConnection {
  provider: ProviderId
  /** Leave out to use the saved key. */
  key?: string
  address?: string
  sessionOnly: boolean
}

const nothing = z.null()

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
  connectAi: (connection: AiConnection) => call(modelsSchema, 'ai_connect', { ...connection }),
  disconnectAi: (provider: ProviderId) => call(nothing, 'ai_disconnect', { provider }),
  backup: () => call(z.boolean(), 'data_backup'),
  restore: () => call(z.boolean(), 'data_restore'),
  clearYoutube: () => call(nothing, 'data_clear_youtube'),
  erase: () => call(nothing, 'data_erase'),
  openLink: (name: LinkName) => call(nothing, 'link_open', { name }),
}
