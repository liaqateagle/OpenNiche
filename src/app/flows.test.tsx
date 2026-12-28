import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fail, startFakeBackend, stopFakeBackend } from '../../tests/fakeBackend'
import { aiAnswers } from '../../tests/aiAnswers'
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

describe('more tools', () => {
  it('opens an offer only when its button is pressed', async () => {
    const opened: unknown[] = []
    fake.handlers.link_open = ({ name }) => {
      opened.push(name)
      return null
    }
    const user = open('#/tools')
    const offers = await screen.findAllByRole('button', { name: /^See the offer/ })
    expect(offers).toHaveLength(4)
    expect(screen.getByText(/OpenNiche is free and works without these apps/)).toBeVisible()
    expect(opened).toEqual([])
    await user.click(await button('See the offer: ClipSonic'))
    await waitFor(() => expect(opened).toEqual(['tool_clipsonic']))
  })
})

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

describe('the way of a creator', () => {
  const menu = () => screen.findByRole('navigation', { name: 'Main menu' })

  it('goes from one sentence to a script with a few clicks', async () => {
    answers(aiAnswers)
    const user = open('')
    await user.type(
      await screen.findByLabelText('What do you like, or know a lot about?'),
      'history for beginners',
    )
    await user.click(await button('Find my niches'))

    // One click did everything: three searches and sorting.
    await user.click(await button('Choose this niche: Old kitchens'))
    expect(fake.calls.filter((call) => call.command === 'search_run')).toHaveLength(3)
    expect(fake.tables.niches?.map((niche) => niche.name)).toContain('Small mysteries')
    // The reference that the AI invented is gone.
    const chosen = fake.tables.niches?.find((niche) => niche.name === 'Old kitchens')
    expect(chosen?.evidence).toEqual(ids.slice(0, 3))
    expect(fake.settings.my_niche).toBe(String(chosen?.id))

    // Ideas come without another question.
    await user.click(await button('Save for later: Bread before ovens'))
    await user.click(await button('Make this video: One night with a Roman baker'))
    expect(await screen.findByRole('heading', { level: 1, name: /Roman baker/ })).toBeVisible()
    expect(fake.tables.topics).toHaveLength(2)

    // It opens at the plan, because the title is there already.
    await user.click(await button('Write a first plan for me'))
    await waitFor(() =>
      expect(screen.getByLabelText('Who is it for?')).toHaveValue('Beginners who like stories.'),
    )
    await user.click(await button('Next: Script'))
    await user.click(await button('Write a first script for me'))
    await waitFor(() => expect(screen.getByLabelText('What you say')).toHaveTextContent('oven'))

    // Leaving at once loses nothing, and Home knows what comes next.
    await user.click(within(await menu()).getByRole('link', { name: 'Home' }))
    expect(await screen.findByText("Let's finish your next video")).toBeVisible()
    expect(await screen.findByText('Check and publish')).toBeVisible()
    expect(await screen.findByRole('link', { name: 'Bread before ovens' })).toBeVisible()
  })

  it('starts from an existing channel', async () => {
    answers(aiAnswers)
    const user = open('#/niches')
    await user.click(await screen.findByRole('radio', { name: /I already have a channel/ }))
    await user.type(await screen.findByLabelText('Link of your channel'), channels[0]?.id ?? '')
    await user.click(await button('Find my niches'))
    expect(await button('Choose this niche: Old kitchens')).toBeVisible()
    expect(fake.tables.projects?.[0]?.name).toBe(channels[0]?.title)
    expect(fake.tables.projects?.[0]?.goal).toContain('daily life in the past')
  })

  it('offers to go on by hand after a problem, and keeps what was found', async () => {
    answers(aiAnswers)
    const good = fake.handlers.ai_ask
    fake.handlers.ai_ask = (args) =>
      (args.task as AiTask).name === 'find_niches' ? fail('service_down')() : good?.(args)
    const user = open('')
    await user.click(await button('Learning English'))
    await user.click(await button('Find my niches'))
    expect(await screen.findByRole('alert')).toHaveTextContent('has a problem')
    await user.click(await button('Continue with what we have'))
    expect(await screen.findByRole('heading', { name: 'We found 30 videos' })).toBeVisible()
  })

  it('asks which niche, when several were found and none was chosen', async () => {
    answers(aiAnswers)
    const user = open('#/niches')
    await user.click(await button('Learning English'))
    await user.click(await button('Find my niches'))
    await button('Choose this niche: Old kitchens')
    await user.click(within(await menu()).getByRole('link', { name: 'Home' }))
    await user.click(await button('Choose my niche'))
    expect(await button('Choose this niche: Old kitchens')).toBeVisible()
  })

  it('sends a new user to the setup first', async () => {
    fake.keys = {}
    const user = open('')
    await user.click(await button('Set up now'))
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeVisible()
  })

  it('marks the idea as published together with the video', async () => {
    answers(aiAnswers)
    fake.tables.topics = [
      {
        id: 5,
        niche_id: null,
        title: 'Castle stairs',
        angle: '',
        hook: '',
        outline: '',
        details: '{}',
        source: 'user',
        status: 'idea',
        notes: '',
        evidence: [],
        labels: [],
        created_at: '2026-12-28T10:00:00Z',
      },
    ]
    const user = open('#/topics/board')
    await user.click(await button('Make this video: Castle stairs'))
    await user.click(await button(/5. After/))
    await user.type(screen.getByLabelText('Link of your video'), 'https://youtu.be/dQw4w9WgXcQ')
    await waitFor(() => expect(fake.tables.topics?.[0]?.status).toBe('published'), {
      timeout: 3000,
    })
  })
})

describe('research by hand', () => {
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
    await user.selectOptions(await screen.findByLabelText('Status of Castle stairs'), 'filming')
    const column = await screen.findByRole('region', { name: 'Making it' })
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
    await user.click(within(menu).getByRole('link', { name: 'Other channels' }))
    expect(await screen.findByRole('link', { name: channels[0]?.title })).toBeVisible()
  })

  it('plans, checks and exports a video', async () => {
    const user = open('#/planner/drafts')
    await user.click(await button('New video'))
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
