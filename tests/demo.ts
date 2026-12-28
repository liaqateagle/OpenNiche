/** The app in a normal browser, with made-up data and no keys: `npm run demo`. */
import { nicheDetailsSchema } from '../src/core/records'
import type { AiTask } from '../src/core/backend'
import { aiAnswers } from './aiAnswers'
import { startFakeBackend } from './fakeBackend'
import { channels, videos } from './sampleData'

const state = startFakeBackend({
  analytics: 'on',
  ai_provider: 'groq',
  'ai_model.groq': 'demo-model',
  'ai_notice.groq': 'seen',
})
state.keys = { youtube: 'saved', groq: 'saved' }
state.videos = videos
state.channels = channels
state.found = videos.slice(0, 40).map((video) => video.id)
state.projectVideos = { 1: videos.map((video) => video.id) }

const created_at = '2026-12-28T10:00:00Z'
const niche = (id: number, name: string, description: string, evidence: string[]) => ({
  id,
  project_id: 1,
  name,
  description,
  audience: 'Curious beginners who like short stories.',
  reason: 'Suits a faceless style with simple editing.',
  details: JSON.stringify(
    nicheDetailsSchema.parse({
      formats: ['Step by step', 'Story'],
      risks: ['Good sources take time to find.'],
      searches: ['roman food', 'medieval kitchen'],
      unsure: 'The data shows few videos from new channels.',
    }),
  ),
  source: 'ai',
  status: id === 1 ? 'shortlisted' : 'new',
  notes: '',
  evidence,
  labels: [],
  created_at,
})
const topic = (id: number, title: string, status: string) => ({
  id,
  niche_id: 1,
  title,
  angle: 'Through one ordinary day.',
  hook: 'You wake up at three, and the oven is already hot.',
  outline: 'Night work\nThe oven\nSelling the bread',
  details: '{}',
  source: 'ai',
  status,
  notes: '',
  evidence: videos.slice(0, 2).map((video) => video.id),
  labels: id === 1 ? ['food'] : [],
  created_at,
})
const today = new Date()
const day = (offset: number) =>
  new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset).toLocaleDateString('sv')

// Slow enough to see what the app shows while it works.
const wait = () => new Promise((done) => setTimeout(done, 900))
state.handlers.ai_ask = async ({ task }) => {
  await wait()
  return {
    text: JSON.stringify(aiAnswers[(task as AiTask).name]),
    provider: 'groq',
    model: 'demo-model',
    inputTokens: 1200,
    outputTokens: 300,
  }
}
state.settings.my_niche = '1'
state.tables = {
  projects: [
    {
      id: 1,
      name: 'history for beginners',
      goal: 'history for beginners',
      language: 'en',
      region: null,
      details: JSON.stringify({
        searches: [
          { text: 'daily life in ancient rome', reason: 'Shows everyday subjects.' },
          { text: 'medieval cooking', reason: 'Shows food as a way into history.' },
        ],
      }),
      created_at,
    },
  ],
  niches: [
    niche(1, 'Old kitchens', 'Food of the past, cooked and explained.', state.found.slice(0, 5)),
    niche(
      2,
      'How it was built',
      'Old buildings and machines, step by step.',
      state.found.slice(5, 10),
    ),
    niche(3, 'Small mysteries', 'Short unsolved stories from archives.', state.found.slice(10, 14)),
  ],
  topics: [
    topic(1, 'One night with a Roman baker', 'idea'),
    topic(2, 'Why castle stairs turn right', 'researching'),
    topic(3, 'The lighthouse with no keeper', 'ready'),
  ],
  drafts: [
    { ...draft(1, 'One night with a Roman baker', day(2)) },
    { ...draft(2, 'Why castle stairs turn right', null) },
  ],
  saved_items: state.found.slice(0, 6).map((youtube_id, index) => ({
    id: index + 1,
    kind: 'video',
    youtube_id,
    folder: index % 2 ? 'Food' : '',
    note: index === 0 ? 'Good opening' : '',
    labels: index === 1 ? ['idea'] : [],
    created_at,
  })),
  watchlist: channels.slice(0, 4).map((channel, index) => ({
    id: index + 1,
    channel_id: channel.id,
    group_name: '',
    auto_refresh: index === 0 ? 1 : 0,
    note: '',
    added_at: created_at,
    checked_at: null,
  })),
  alerts: [
    {
      id: 1,
      kind: 'title',
      channel_id: channels[0]?.id,
      video_id: videos[0]?.id,
      old_title: 'Roman Breakfast',
      search_query: null,
      is_read: 0,
      fetched_at: created_at,
    },
  ],
}
state.handlers.stats_history = () =>
  [1, 2, 3, 4, 5].map((n) => ({
    at: `2026-12-2${n}T10:00:00Z`,
    views: 40_000 + n * n * 900,
    subscribers: 900 + n * 12,
  }))

function draft(id: number, title: string, planned_at: string | null) {
  return {
    id,
    topic_id: id,
    title,
    description: '',
    tags: '["history"]',
    script: 'Hello friends, welcome back.',
    planned_at,
    published_video_id: null,
    details: JSON.stringify({ references: videos.slice(0, 2).map((video) => video.id) }),
    notes: '',
    created_at,
  }
}

// `demo.html?new` shows what a new user sees after the setup, `?setup` the setup.
if (location.search) {
  state.tables = {}
  state.projectVideos = {}
  state.settings.my_niche = '0'
}
if (location.search === '?setup') {
  state.settings.onboarding = 'pending'
  state.settings.ai_provider = 'none'
  state.keys = {}
}

await import('../src/main')
