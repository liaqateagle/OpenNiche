import { clearMocks, mockIPC } from '@tauri-apps/api/mocks'
import { providerIds, type KeyStatus } from '../src/core/backend'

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
      ai_provider: 'none',
      'ai_address.ollama': 'http://localhost:11434/v1',
      'ai_address.custom': '',
      ...settings,
    } as Record<string, string>,
    keychain: true,
    keys: {} as Record<string, KeyStatus>,
    calls: [] as { command: string; args: Record<string, unknown> }[],
    /** Replace a command here to change its answer. */
    handlers: {} as Record<string, Handler>,
  }
  const status = (sessionOnly: unknown): KeyStatus => (sessionOnly ? 'session' : 'saved')

  const commands: Record<string, Handler> = {
    settings_get: () => ({ ...state.settings }),
    settings_set: ({ key, value }) => {
      state.settings[String(key)] = String(value)
      return null
    },
    app_info: () => ({ version: '1.2.3', dataFolder: 'C:\\data', dataBytes: 2_500_000 }),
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
