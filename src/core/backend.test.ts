import { clearMocks, mockIPC } from '@tauri-apps/api/mocks'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { backend, toBackendError } from './backend'

beforeEach(() => Object.assign(globalThis, { isTauri: true }))
afterEach(() => {
  clearMocks()
  Object.assign(globalThis, { isTauri: false })
})

describe('backend', () => {
  it('returns checked settings', async () => {
    mockIPC(() => ({ theme: 'dark', language: 'en' }))
    await expect(backend.getSettings()).resolves.toEqual({ theme: 'dark', language: 'en' })
  })

  it('refuses a response with the wrong shape', async () => {
    mockIPC(() => ({ theme: 'purple' }))
    await expect(backend.getSettings()).rejects.toMatchObject({ code: 'unknown' })
  })

  it('keeps the error code from Rust', async () => {
    mockIPC(() => {
      throw { code: 'database_too_new', message: 'schema version 9', retryable: false }
    })
    await expect(backend.getSettings()).rejects.toMatchObject({ code: 'database_too_new' })
  })

  it('does not pass on the text of unexpected errors', () => {
    expect(toBackendError('request to https://x/?key=SECRET failed').message).not.toContain(
      'SECRET',
    )
  })
})
