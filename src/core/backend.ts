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

const settingsSchema = z.object({ theme: z.enum(themes), language: z.enum(['en']) })
export type Settings = z.infer<typeof settingsSchema>

const appInfoSchema = z.object({ version: z.string(), dataFolder: z.string() })

export const backend = {
  appInfo: () => call(appInfoSchema, 'app_info'),
  getSettings: () => call(settingsSchema, 'settings_get'),
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) =>
    call(z.null(), 'settings_set', { key, value }),
}
