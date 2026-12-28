import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { fail, startFakeBackend, stopFakeBackend } from '../../tests/fakeBackend'
import en from '../locales/en.json'
import { backend, toBackendError } from './backend'

afterEach(stopFakeBackend)

describe('backend', () => {
  it('returns checked settings', async () => {
    startFakeBackend({ theme: 'dark' })
    await expect(backend.getSettings()).resolves.toMatchObject({ theme: 'dark', language: 'en' })
  })

  it('refuses a response with the wrong shape', async () => {
    startFakeBackend({ theme: 'purple' })
    await expect(backend.getSettings()).rejects.toMatchObject({ code: 'unknown' })
  })

  it('keeps the error code from Rust', async () => {
    startFakeBackend().handlers.settings_get = fail('database_too_new')
    await expect(backend.getSettings()).rejects.toMatchObject({ code: 'database_too_new' })
  })

  it('does not pass on the text of unexpected errors', () => {
    const { message } = toBackendError('request to https://x/?key=SECRET failed')
    expect(message).not.toContain('SECRET')
  })
})

it('explains every error code that Rust can send', () => {
  const folder = 'src-tauri/src'
  const codes = new Set<string>()
  for (const file of readdirSync(folder)) {
    const code = readFileSync(`${folder}/${file}`, 'utf8').split('#[cfg(test)]')[0] ?? ''
    const pattern = /(?:(?:AppError|Self)::new|retryable)\(\s*"([a-z_]+)"|code: "([a-z_]+)"/g
    for (const match of code.matchAll(pattern)) codes.add(match[1] ?? match[2] ?? '')
  }
  expect(codes).toContain('youtube_key_invalid')
  expect(codes).toContain('offline_midway')
  const missing = [...codes].filter((code) => !Object.hasOwn(en.error, code))
  expect(missing).toEqual([])
})
