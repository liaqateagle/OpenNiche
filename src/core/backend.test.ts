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

describe('jobs', () => {
  const search = { query: 'roads', filters: { pages: 1 }, refresh: false }
  const empty = { searchId: 1, searchedAt: 'now', reused: false, incomplete: null }

  it('run a search and check the answer', async () => {
    const fake = startFakeBackend()
    fake.handlers.search_run = () => ({ ...empty, videos: [], channels: [] })
    await expect(backend.search(search)).resolves.toMatchObject({ searchId: 1 })
    expect(fake.calls[0]?.args).toMatchObject({ query: 'roads', job: expect.any(String) })

    fake.handlers.search_run = () => ({ ...empty, videos: [{ id: 'a', views: 'many' }] })
    await expect(backend.search(search)).rejects.toMatchObject({ code: 'unknown' })
  })

  it('tell Rust to stop when cancelled', async () => {
    const fake = startFakeBackend()
    let stop: (reason: unknown) => void = () => undefined
    fake.handlers.search_run = () => new Promise((_, reject) => (stop = reject))
    fake.handlers.job_cancel = () => {
      stop({ code: 'cancelled', message: '', retryable: false })
      return null
    }
    const controller = new AbortController()
    const running = backend.search(search, { signal: controller.signal })
    controller.abort()
    await expect(running).rejects.toMatchObject({ code: 'cancelled' })
    const [run, cancel] = fake.calls
    expect(cancel?.args.job).toBe(run?.args.job)

    await expect(backend.search(search, { signal: controller.signal })).rejects.toMatchObject({
      code: 'cancelled',
    })
    expect(fake.calls).toHaveLength(2)
  })
})

it('explains every error code that Rust can send', () => {
  const folder = 'src-tauri/src'
  const codes = new Set<string>()
  for (const file of readdirSync(folder).filter((name) => name.endsWith('.rs'))) {
    const code = readFileSync(`${folder}/${file}`, 'utf8').split('#[cfg(test)]')[0] ?? ''
    const pattern = /(?:(?:AppError|Self)::new|retryable)\(\s*"([a-z_]+)"|code: "([a-z_]+)"/g
    for (const match of code.matchAll(pattern)) codes.add(match[1] ?? match[2] ?? '')
  }
  for (const file of ['backend.ts', 'flow.ts', 'ai/run.ts', 'ai/tasks.ts']) {
    const code = readFileSync(`src/core/${file}`, 'utf8')
    for (const match of code.matchAll(/new BackendError\(\s*'([a-z_]+)'/g))
      codes.add(match[1] ?? '')
  }
  expect(codes).toContain('ai_bad_answer')
  expect(codes).toContain('youtube_key_invalid')
  expect(codes).toContain('offline_midway')
  const missing = [...codes].filter((code) => !Object.hasOwn(en.error, code))
  expect(missing).toEqual([])
})
