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

const queryField = () => screen.findByLabelText('What are you looking for?')

describe('searching and saving', () => {
  it('searches, narrows the results, saves and finds the video again', async () => {
    const user = open('#/library/search')
    await user.type(await queryField(), 'history')
    expect(await screen.findByText('Uses 1 of your 97 free searches today.')).toBeVisible()
    await user.click(await button('Search'))
    expect(await screen.findByRole('heading', { name: '30 videos' })).toBeVisible()

    await user.click(screen.getByText('Narrow the results'))
    await user.type(screen.getByLabelText('Views from'), '500000')
    expect(await screen.findByRole('heading', { name: '1 of 30 videos' })).toBeVisible()
    expect(screen.getByText('30 videos → 1 after views')).toBeVisible()

    const title = videos[6]?.title ?? ''
    await user.click(await button(`Save ${title}`))
    await waitFor(() => expect(fake.tables.saved_items).toHaveLength(1))

    await user.click(screen.getByRole('link', { name: 'Saved videos' }))
    expect(await screen.findByRole('link', { name: title })).toBeVisible()
  })

  it('starts from an example, so nobody faces an empty page', async () => {
    const user = open('#/library/search')
    await user.click(await button('learn drawing'))
    expect(await screen.findByRole('heading', { name: '30 videos' })).toBeVisible()
    expect(await queryField()).toHaveValue('learn drawing')
  })

  it('shows actions only for ticked videos', async () => {
    const user = open('#/library/search')
    await user.click(await button('learn drawing'))
    const tick = await screen.findByRole('checkbox', { name: `Select ${videos[0]?.title}` })
    expect(screen.queryByRole('region', { name: /ticked videos/ })).toBeNull()
    await user.click(tick)
    const bar = await screen.findByRole('region', { name: /ticked videos/ })
    await user.click(within(bar).getByRole('button', { name: 'Save' }))
    expect(await within(bar).findByText(/1 video saved/)).toBeVisible()
    await user.click(within(bar).getByRole('button', { name: 'Untick all' }))
    expect(screen.queryByRole('region', { name: /ticked videos/ })).toBeNull()
  })

  it('shows estimates only after the user turned them on', async () => {
    const user = open('#/library/search')
    await user.click(await button('learn drawing'))
    expect(await screen.findByRole('link', { name: 'Turn on estimates' })).toBeVisible()
    expect(screen.queryByText('Which videos did unusually well?')).toBeNull()

    fake.settings.analytics = 'on'
    await user.click(await button('Keep this search'))
    await user.click(await button('Check these videos'))
    await user.selectOptions(await screen.findByLabelText('Sort by'), 'multiplier')
    const first = (await screen.findAllByRole('listitem')).find((item) =>
      within(item).queryByText(/the usual views/),
    )
    expect(first).toHaveTextContent(videos[6]?.title ?? '')
  })

  it('sorts unknown numbers last in the table', async () => {
    const user = open('#/library/search')
    await user.click(await button('learn drawing'))
    await user.click(await button('Numbers'))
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
    await user.type(
      await screen.findByLabelText('What do you like, or know a lot about?'),
      'history for beginners',
    )
    await user.click(await button('Next: choose searches'))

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
    await user.click(await button('Suggest searches'))
    expect(await screen.findByLabelText('Search 2')).toHaveValue('castle life')
    await user.click(await button('Find videos'))
    expect(await screen.findByRole('heading', { name: 'We found 30 videos' })).toBeVisible()
    await user.click(await button('Find my niches'))
    await user.click(await screen.findByRole('link', { name: 'Old kitchens' }))

    // The invented reference is gone.
    expect(fake.tables.niches?.[0]?.evidence).toEqual(ids.slice(0, 2))
    await user.click(await button('Get video ideas'))
    await user.click(await button('Give me 10 ideas'))
    await user.click(await button('Save the ticked ideas'))
    await waitFor(() => expect(fake.tables.topics).toHaveLength(1))

    await user.click(await button('Go to My ideas'))
    await user.click(await screen.findByRole('link', { name: 'One night with a baker' }))
    await user.click(await button('Plan this video'))
    await user.click(await button(/2. Plan/))
    expect(await screen.findByLabelText('Steps of the video')).toHaveValue('Night\nMorning')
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
    await user.click(await button('Find videos'))
    expect(await screen.findByText('The search "bad" did not work:')).toBeVisible()
    await user.click(await button('Continue with 3 videos'))
    expect(await screen.findByText(/not enough to find good niches/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Find my niches' })).toBeNull()
  })

  it('shows what an AI provider receives before the first run', async () => {
    fake.settings['ai_notice.groq'] = 'new'
    fake.tables.topics = []
    const user = open('#/topics/language')
    expect(await screen.findByText(/what groq will see/)).toBeVisible()
    expect(screen.queryByRole('button', { name: /Translate/ })).toBeNull()
    await user.click(await button('OK, continue'))
    expect(await button(/Translate/)).toBeVisible()
  })
})

describe('topics', () => {
  it('moves a topic with the keyboard control', async () => {
    fake.tables.topics = []
    const user = open('#/topics/board')
    await user.type(await screen.findByLabelText('Have an idea? Write it down'), 'Castle stairs')
    await user.click(await button('Add'))
    await user.selectOptions(await screen.findByLabelText('Status of Castle stairs'), 'ready')
    const column = await screen.findByRole('region', { name: 'Ready to film' })
    expect(await within(column).findByText('Castle stairs')).toBeVisible()
  })

  it('never claims that nobody made an idea', async () => {
    const user = open('#/topics/ideas')
    await user.type(await screen.findByLabelText('Your ideas'), 'Zebra{enter}Viking dinner')
    await user.click(await button('Check my ideas'))
    expect(await screen.findByText(/That does not mean nobody made it/)).toBeVisible()
    expect((await screen.findAllByText(/A Viking Dinner/))[0]).toBeVisible()
  })

  it('collects viewer questions from comments', async () => {
    answers({ viewer_questions: { questions: [{ question: 'How long?', evidence: ['c1'] }] } })
    const user = open('#/topics/questions')
    await user.type(await screen.findByLabelText('Links of YouTube videos'), ids[0] ?? '')
    await user.click(await button('Read the comments'))
    await user.click(await button('Find the questions'))
    await user.click(await button('Save as my idea'))
    await waitFor(() => expect(fake.tables.topics?.[0]?.evidence).toEqual([ids[0]]))
  })
})

describe('channels and planner', () => {
  it('follows a channel and shows its uploads', async () => {
    const id = channels[0]?.id ?? ''
    const user = open(`#/channels/${id}`)
    await user.click(await button('Follow'))
    await waitFor(() => expect(fake.tables.watchlist).toHaveLength(1))
    await user.click(await button('Show its videos'))
    expect(await screen.findByText('Possible advertising')).toBeVisible()
    const menu = screen.getByRole('navigation', { name: 'Main menu' })
    await user.click(within(menu).getByRole('link', { name: 'Channels' }))
    expect(await screen.findByRole('link', { name: channels[0]?.title })).toBeVisible()
  })

  it('plans, checks and exports a video', async () => {
    const user = open('#/planner/drafts')
    await user.click(await button('Plan a video'))
    await user.type(await screen.findByLabelText('Title'), 'Castle stairs')
    await user.click(await button('Next: Plan'))
    await user.click(await button('Next: Script'))
    await user.type(screen.getByLabelText('What you say'), 'Hello friends, today')
    await user.click(await button('Next: Check'))
    const greeting = screen.getByText(/not with a greeting/)
    expect(greeting).toHaveTextContent('Look at this')
    // Nobody has to press a save button.
    await waitFor(() => expect(fake.tables.drafts?.[0]?.title).toBe('Castle stairs'), {
      timeout: 3000,
    })
    await user.click(screen.getByText('More options'))
    await user.click(await button('Save as a text file'))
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
