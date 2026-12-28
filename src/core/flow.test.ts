import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { aiAnswers } from '../../tests/aiAnswers'
import { startFakeBackend, stopFakeBackend } from '../../tests/fakeBackend'
import { channels, videos } from '../../tests/sampleData'
import type { AiTask } from './backend'
import { createProject, findMyNiches, nextPart, videoProgress, type FlowStep } from './flow'
import { records } from './records'

const ai = { provider: 'groq', languages: { content: 'en', answer: 'en' } }
let fake: ReturnType<typeof startFakeBackend>

beforeEach(() => {
  fake = startFakeBackend()
  fake.videos = videos
  fake.channels = channels
  fake.found = videos.slice(0, 30).map((video) => video.id)
})
afterEach(() => {
  vi.useRealTimers()
  stopFakeBackend()
})

const answer = (task: unknown) => ({
  text: JSON.stringify(aiAnswers[(task as AiTask).name]),
  provider: 'groq',
  model: 'm',
  inputTokens: null,
  outputTokens: null,
})
const start = () => createProject({ name: 'History', goal: 'History', language: 'en', region: '' })

it('waits by itself when a free AI asks for a short break', async () => {
  const project = await start()
  vi.useFakeTimers()
  let refused = false
  fake.handlers.ai_ask = ({ task }) => {
    if ((task as AiTask).name === 'find_niches' && !refused) {
      refused = true
      throw { code: 'ai_rate_limited', message: '', retryable: true, retryAfter: 20 }
    }
    return answer(task)
  }
  const steps: string[] = []
  const running = findMyNiches(project, ai, {
    signal: new AbortController().signal,
    onStep: (step: FlowStep) => steps.push(step.step),
  })
  await vi.advanceTimersByTimeAsync(22_000)
  await expect(running).resolves.toBe(3)
  expect(steps).toEqual(['thinking', 'searching', 'searching', 'searching', 'sorting'])
  expect((await records.list('projects'))[0]?.details.runs).toHaveLength(1)
})

it('says so when there are too few videos, and names the real problem', async () => {
  fake.handlers.ai_ask = ({ task }) => answer(task)
  const project = await start()
  const options = { signal: new AbortController().signal, onStep: () => undefined }
  fake.found = fake.found.slice(0, 5)
  await expect(findMyNiches(project, ai, options)).rejects.toMatchObject({ code: 'too_few_videos' })
  fake.handlers.search_run = () => {
    throw { code: 'quota_finished', message: '', retryable: false }
  }
  await expect(findMyNiches(project, ai, options)).rejects.toMatchObject({ code: 'quota_finished' })
})

it('knows what is done in a video', async () => {
  await records.save('drafts', [{ fields: { title: '' } }])
  const [draft] = await records.list('drafts')
  if (!draft) throw new Error('missing')
  expect(nextPart(draft)).toBe('title')
  const titled = { ...draft, title: 'Bread' }
  expect(nextPart(titled)).toBe('brief')
  const brief = { ...draft.details.brief, promise: 'x', outline: 'a\nb' }
  const planned = { ...titled, details: { ...draft.details, brief } }
  expect(nextPart(planned)).toBe('script')
  const written = { ...planned, script: 'word '.repeat(40) }
  expect(videoProgress(written)).toEqual({
    title: true,
    brief: true,
    script: true,
    publish: false,
  })
  expect(nextPart({ ...written, published_video_id: 'dQw4w9WgXcQ' })).toBeUndefined()
})
