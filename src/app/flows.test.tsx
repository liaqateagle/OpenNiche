import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fail, startFakeBackend, stopFakeBackend } from '../../tests/fakeBackend'
import { channels, videos } from '../../tests/sampleData'
import type { AiTask } from '../core/backend'
import { App } from './App'
import { forgetAll } from './memory'

let fake: ReturnType<typeof startFakeBackend>
const ids = videos.map((video) => video.id)

/** Answers each AI task by its name. */
function answers(byTask: Record<string, unknown>) {
  fake.handlers.ai_ask = ({ task }) => ({
    text: JSON.stringify(byTask[(task as AiTask).name]),
    provider: 'groq',
    model: 'm',
    inputTokens: 10,
    outputTokens: 5,
  })
}

function open(hash: string) {
  window.location.hash = hash
  render(<App />)
  return userEvent.setup()
}
const button = (name: string | RegExp) => screen.findByRole('button', { name })

beforeEach(() => {
  forgetAll()
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  fake = startFakeBackend({
    ai_provider: 'groq',
    'ai_model.groq': 'm',
    'ai_notice.groq': 'seen',
  })
  fake.keys = { youtube: 'saved', groq: 'saved' }
  fake.videos = videos
  fake.channels = channels
  fake.found = ids.slice(0, 30)
})
afterEach(stopFakeBackend)

describe('library', () => {
  it('searches, filters, saves and finds the item again', async () => {
    const user = open('#/library/search')
    await user.type(await screen.findByLabelText('Search for'), 'history')
    expect(await screen.findByText(/Uses 1 of your 97 searches left/)).toBeVisible()
    await user.click(await button('Search'))
    expect(await screen.findByText('30 videos found')).toBeVisible()

    await user.click(screen.getByText('Filters on the results'))
    await user.type(screen.getByLabelText('Views from'), '500000')
    expect(await screen.findByText('30 videos found → 1 after views')).toBeVisible()

    await user.click(screen.getByRole('checkbox', { name: 'Select all' }))
    await user.click(await button('Save to library'))
    await waitFor(() => expect(fake.tables.saved_items).toHaveLength(1))

    await user.click(screen.getByRole('link', { name: 'Saved' }))
    expect(await screen.findByText(videos[6]?.title ?? '')).toBeVisible()
    // Without Analytics there are no estimates anywhere.
    expect(screen.queryByText('Compare with the channel')).toBeNull()
  })

  it('shows estimates only after the user turned them on', async () => {
    fake.settings.analytics = 'on'
    const user = open('#/library/search')
    await user.type(await screen.findByLabelText('Search for'), 'history')
    await user.click(await button('Search'))
    await user.click(await button('Compare'))
    await user.click(await button('Compared with usual'))
    const first = screen.getAllByRole('row')[1]
    expect(first).toHaveTextContent(videos[6]?.title ?? '')
    expect(first).toHaveTextContent('×')
  })

  it('sorts unknown numbers last', async () => {
    const user = open('#/library/search')
    await user.type(await screen.findByLabelText('Search for'), 'history')
    await user.click(await button('Search'))
    for (let round = 0; round < 2; round++) {
      await user.click(await button('Views'))
      expect(screen.getAllByRole('row').at(-1)).toHaveTextContent('Unknown')
    }
  })
})

describe('research', () => {
  const niche = {
    name: 'Old kitchens',
    description: 'Food of the past.',
    audience: 'Beginners.',
    fit: 'Simple to film.',
    formats: ['Story'],
    evidence: ['v1', 'v2', 'v999'],
    risks: [],
    searches: ['roman food'],
    unsure: '',
  }

  it('goes from an interest to a saved topic and a plan', async () => {
    const user = open('#/niches')
    await user.click(await button('New research'))
    await user.type(screen.getByLabelText('Interest'), 'history for beginners')
    await user.click(await button('Continue'))

    answers({
      expand_searches: {
        searches: [
          { text: 'roman food', reason: 'Food.' },
          { text: 'castle life', reason: 'Buildings.' },
        ],
      },
      find_niches: { niches: [niche] },
      find_topics: {
        topics: [
          {
            title: 'One night with a baker',
            angle: 'One day.',
            question: 'What was it like?',
            hook: 'You wake up at three.',
            outline: ['Night', 'Morning'],
            keywords: ['bread'],
            evidence: ['v1'],
            difference: 'One person.',
            effort: 'low',
          },
        ],
      },
    })
    await user.click(await button('Suggest searches with AI'))
    expect(await screen.findByLabelText('Search 2')).toHaveValue('castle life')
    await user.click(await button('Run these searches'))
    expect(await screen.findByText('30 videos collected')).toBeVisible()
    await user.click(await button('Find niches with AI'))
    await user.click(await screen.findByRole('link', { name: 'Old kitchens' }))

    // The invented reference is gone.
    expect(fake.tables.niches?.[0]?.evidence).toEqual(ids.slice(0, 2))
    await user.click(await button('Find topics'))
    await user.click(await button('Find topics with AI'))
    await user.click(await button('Save selected topics'))
    await waitFor(() => expect(fake.tables.topics).toHaveLength(1))

    await user.click(screen.getByRole('link', { name: 'Board' }))
    await user.click(await screen.findByRole('link', { name: 'One night with a baker' }))
    await user.click(await button('Plan this video'))
    expect(await screen.findByLabelText('Outline, one step per line')).toHaveValue('Night\nMorning')
  })

  it('keeps the other searches when one fails', async () => {
    fake.tables.projects = [
      {
        id: 1,
        name: 'History',
        goal: 'history',
        language: 'en',
        region: null,
        created_at: '2026-12-28T10:00:00Z',
        details: JSON.stringify({ searches: [{ text: 'bad' }, { text: 'good' }] }),
      },
    ]
    const user = open('#/niches/research/1')
    fake.handlers.search_run = ({ query }) => {
      if (query === 'bad') return fail('timeout')()
      fake.projectVideos[1] = ids.slice(0, 3)
      return {
        searchId: 1,
        searchedAt: '',
        reused: false,
        incomplete: null,
        videos: [],
        channels: [],
      }
    }
    await user.click(await button('Run these searches'))
    expect(await screen.findByText('"bad" did not work:')).toBeVisible()
    expect(await screen.findByText('3 videos collected')).toBeVisible()
    expect(screen.getByText(/not enough data/)).toBeVisible()
    expect(await button('Find niches with AI')).toBeDisabled()
  })

  it('shows what an AI provider receives before the first run', async () => {
    fake.settings['ai_notice.groq'] = 'new'
    fake.tables.topics = []
    const user = open('#/topics/language')
    expect(await screen.findByText('What groq will receive')).toBeVisible()
    expect(screen.queryByRole('button', { name: /Translate/ })).toBeNull()
    await user.click(await button('I understand, continue'))
    expect(await button(/Translate/)).toBeVisible()
  })
})

describe('topics', () => {
  it('moves a topic with the keyboard control', async () => {
    fake.tables.topics = []
    const user = open('#/topics/board')
    await user.type(await screen.findByLabelText('Title'), 'Castle stairs')
    await user.click(await button('Add a topic'))
    await user.selectOptions(await screen.findByLabelText('Status of Castle stairs'), 'ready')
    const column = await screen.findByRole('region', { name: 'Ready' })
    expect(await within(column).findByText('Castle stairs')).toBeVisible()
  })

  it('never claims that nobody made an idea', async () => {
    const user = open('#/topics/ideas')
    await user.type(await screen.findByLabelText(/Your ideas/), 'Zebra{enter}Viking dinner')
    await user.click(await button('Check'))
    expect(await screen.findByText(/None in your library. That does not mean/)).toBeVisible()
    expect((await screen.findAllByText(/A Viking Dinner/))[0]).toBeVisible()
  })

  it('collects viewer questions from comments', async () => {
    answers({ viewer_questions: { questions: [{ question: 'How long?', evidence: ['c1'] }] } })
    const user = open('#/topics/questions')
    await user.type(await screen.findByLabelText(/Video links/), ids[0] ?? '')
    await user.click(await button('Read comments'))
    await user.click(await button('Find questions with AI'))
    await user.click(await button('Save as topic'))
    await waitFor(() => expect(fake.tables.topics?.[0]?.evidence).toEqual([ids[0]]))
  })
})

describe('channels and planner', () => {
  it('follows a channel and shows its uploads', async () => {
    const id = channels[0]?.id ?? ''
    const user = open(`#/channels/${id}`)
    await user.click(await button('Follow'))
    await waitFor(() => expect(fake.tables.watchlist).toHaveLength(1))
    await user.click(await button('Load uploads'))
    expect(await screen.findByText('Possible advertising in descriptions')).toBeVisible()
    const menu = screen.getByRole('navigation', { name: 'Main menu' })
    await user.click(within(menu).getByRole('link', { name: 'Channels' }))
    expect(await screen.findByRole('link', { name: channels[0]?.title })).toBeVisible()
  })

  it('plans, checks and exports a video', async () => {
    const user = open('#/planner/drafts')
    await user.click(await button('Plan a video'))
    await user.type(await screen.findByLabelText('Title'), 'Castle stairs')
    await user.type(screen.getByLabelText('Script'), 'Hello friends, today')
    const greeting = screen.getByText(/not with a greeting/)
    expect(greeting).toHaveTextContent('Consider')
    await user.click(await button('Save'))
    await waitFor(() => expect(fake.tables.drafts?.[0]?.title).toBe('Castle stairs'))
    await user.click(await button('Export Markdown'))
    await waitFor(() => expect(fake.files[0]?.content).toContain('# Castle stairs'))
  })

  it('asks before saving something that a website sent', async () => {
    let sent = [{ kind: 'video', id: ids[0] }]
    fake.handlers.sent_take = () => {
      const now = sent
      sent = []
      return now
    }
    const user = open('')
    const dialog = await screen.findByRole('alertdialog')
    expect(fake.tables.saved_items ?? []).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.tables.saved_items).toHaveLength(1))
  })
})
