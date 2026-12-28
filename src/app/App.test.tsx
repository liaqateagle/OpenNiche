import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fail, startFakeBackend, stopFakeBackend } from '../../tests/fakeBackend'
import { App } from './App'

let backend: ReturnType<typeof startFakeBackend>

function open(hash = '', settings: Record<string, string> = {}) {
  window.location.hash = hash
  backend = startFakeBackend(settings)
  render(<App />)
  return userEvent.setup()
}

beforeEach(() => {
  // jsdom does not implement modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
})
afterEach(stopFakeBackend)

const button = (name: string) => screen.findByRole('button', { name })

describe('app', () => {
  it('opens every screen from the menu', async () => {
    const user = open()
    for (const name of [
      'Find a niche',
      'Video ideas',
      'Search YouTube',
      'Saved videos',
      'Channels',
      'Plan my videos',
      'Help',
      'Settings',
    ]) {
      const menu = await screen.findByRole('navigation', { name: 'Main menu' })
      await user.click(within(menu).getByRole('link', { name }))
      expect(await screen.findByRole('heading', { level: 1, name })).toBeVisible()
      expect(within(menu).getByRole('link', { name })).toHaveAttribute('aria-current', 'page')
    }
  })

  it('explains a database problem and can try again', async () => {
    window.location.hash = ''
    backend = startFakeBackend()
    backend.handlers.settings_get = fail('database_too_new')
    render(<App />)
    expect(await screen.findByRole('alert')).toHaveTextContent('newer version of OpenNiche')

    delete backend.handlers.settings_get
    await userEvent.click(await button('Try again'))
    expect(await screen.findByRole('navigation', { name: 'Main menu' })).toBeVisible()
  })
})

describe('welcome steps', () => {
  it('lead a new user from start to finish', async () => {
    const user = open('', { onboarding: 'pending' })
    await user.click(await button('Continue'))

    expect(await button('Continue')).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /agree/ }))
    await user.click(await button('Continue'))

    await user.type(await screen.findByLabelText('Paste your key'), 'my-youtube-key')
    await user.click(await button('Check and save'))
    expect(await screen.findByText('The key works.')).toBeVisible()
    expect(document.body.innerHTML).not.toContain('my-youtube-key')
    await user.click(await button('Continue'))

    await user.click(await screen.findByRole('radio', { name: /Groq/ }))
    await user.type(await screen.findByLabelText('Paste your key'), 'my-ai-key')
    await user.click(await button('Connect'))
    await user.type(await screen.findByLabelText('Model'), 'fast-model')
    await user.click(await button('Use this model'))
    expect(await screen.findByText('Model in use: fast-model')).toBeVisible()

    await user.click(await button('Start using OpenNiche'))
    expect(await screen.findByRole('navigation', { name: 'Main menu' })).toBeVisible()
    expect(backend.keys).toEqual({ youtube: 'saved', groq: 'saved' })
  })

  it('can be finished without any key', async () => {
    const user = open('', { onboarding: 'pending' })
    await user.click(await button('Continue'))
    await user.click(await screen.findByRole('checkbox', { name: /agree/ }))
    await user.click(await button('Continue'))
    await user.click(await button('Skip for now'))
    await user.click(await button('Skip for now'))
    expect(await screen.findByRole('link', { name: /Finish the setup/ })).toBeVisible()
  })
})

describe('YouTube settings', () => {
  it('explain a refused key and keep the text for another try', async () => {
    const user = open('#/settings/youtube')
    backend.handlers.youtube_connect = fail('youtube_api_disabled')
    const field = await screen.findByLabelText('Paste your key')
    expect(field).toHaveAttribute('type', 'password')
    await user.type(field, 'some-key')
    await user.click(await button('Check and save'))
    expect(await screen.findByRole('alert')).toHaveTextContent('press Enable')
    expect(field).toHaveValue('some-key')
  })

  it('use a key for one session when there is no password store', async () => {
    window.location.hash = '#/settings/youtube'
    backend = startFakeBackend()
    backend.keychain = false
    render(<App />)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Paste your key'), 'some-key')
    expect(screen.getByText(/no password store/)).toBeVisible()
    await user.click(await button('Check and save'))
    expect(await screen.findByText('A key is set until you close the app.')).toBeVisible()
  })

  it('test, replace and delete a saved key', async () => {
    window.location.hash = '#/settings/youtube'
    backend = startFakeBackend()
    backend.keys.youtube = 'saved'
    backend.handlers.youtube_test = fail('quota_finished')
    render(<App />)
    const user = userEvent.setup()
    await user.click(await button('Check again'))
    expect(await screen.findByRole('alert')).toHaveTextContent('used up')

    await user.click(await button('Replace key'))
    await user.click(await button('Cancel'))
    await user.click(await button('Delete key'))
    expect(await screen.findByLabelText('Paste your key')).toBeVisible()
  })

  it('show the quota and save limits', async () => {
    const user = open('#/settings/youtube')
    expect(await screen.findByText('1,200 of 10,000')).toBeVisible()
    await user.click(screen.getByText('Set lower limits'))
    const field = await screen.findByLabelText(/Searches a day/)
    await user.clear(field)
    await user.type(field, '40')
    await user.click(await button('Save'))
    expect(await screen.findByText('Saved')).toBeVisible()
    expect(backend.settings.search_limit).toBe('40')
  })
})

describe('AI settings', () => {
  it('offer every provider and warn about the free Gemini tier', async () => {
    const user = open('#/settings/ai')
    for (const name of ['Groq', 'Gemini', 'DeepSeek', 'OpenRouter', 'Claude', 'OpenAI', 'Ollama']) {
      expect(await screen.findByRole('radio', { name: new RegExp(name) })).toBeVisible()
    }
    await user.click(screen.getByRole('radio', { name: /Gemini/ }))
    expect(await screen.findByText(/people may review it/)).toBeVisible()
  })

  it('connect a service on this computer without a key', async () => {
    const user = open('#/settings/ai')
    await user.click(await screen.findByRole('radio', { name: /Ollama/ }))
    expect(await screen.findByLabelText('Address')).toHaveValue('http://localhost:11434/v1')
    await user.click(await button('Connect'))
    expect(await screen.findByText('Connected. 2 models found.')).toBeVisible()
    const call = backend.calls.find((c) => c.command === 'ai_connect')
    expect(call?.args).toEqual({
      provider: 'ollama',
      address: 'http://localhost:11434/v1',
      sessionOnly: false,
    })
  })
})

describe('AI test', () => {
  const ready = { ai_provider: 'groq', 'ai_model.groq': 'fast-model' }

  it('is offered only when a model is chosen', async () => {
    open('#/settings/ai')
    expect(await screen.findByText('Your AI')).toBeVisible()
    expect(screen.queryByText('Does it work well?')).toBeNull()
  })

  it('shows what the model found', async () => {
    const user = open('#/settings/ai', ready)
    const words = { name: 'Old kitchens', description: 'Food.', audience: 'All.', fit: '' }
    const lists = { formats: [], risks: [], searches: [], unsure: '', evidence: ['v1', 'v2'] }
    backend.handlers.ai_ask = () => ({
      text: JSON.stringify({ niches: [{ ...words, ...lists }] }),
      provider: 'groq',
      model: 'fast-model',
      inputTokens: 1000,
      outputTokens: 234,
    })
    await user.click(await button('Test it'))
    expect(await screen.findByText('Old kitchens')).toBeVisible()
    expect(screen.getByText('Based on 2 videos')).toBeVisible()
    expect(screen.getByText('Tokens: 1,234')).toBeVisible()
  })

  it('can be stopped, and says how long to wait', async () => {
    const user = open('#/settings/ai', ready)
    let stop: (reason: unknown) => void = () => undefined
    backend.handlers.ai_ask = () => new Promise((_, reject) => (stop = reject))
    backend.handlers.job_cancel = () => {
      stop({ code: 'cancelled', message: '', retryable: false })
      return null
    }
    await user.click(await button('Test it'))
    await user.click(await button('Stop'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Stopped.')

    backend.handlers.ai_ask = () => {
      throw { code: 'ai_rate_limited', message: '', retryable: true, retryAfter: 7 }
    }
    await user.click(await button('Test it'))
    expect(await screen.findByText(/Wait 7 seconds/)).toBeVisible()
  })
})

describe('other settings', () => {
  it('apply and save the theme', async () => {
    const user = open('#/settings/app')
    await user.click(await screen.findByRole('radio', { name: 'Dark' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    await waitFor(() => expect(backend.settings.theme).toBe('dark'))
  })

  it('say so when the theme cannot be saved', async () => {
    const user = open('#/settings/app')
    backend.handlers.settings_set = fail('database')
    await user.click(await screen.findByRole('radio', { name: 'Dark' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved')
  })

  it('ask before deleting everything, then start from the beginning', async () => {
    const user = open('#/settings/data')
    await user.click(await button('Delete everything'))
    const dialog = screen.getByRole('dialog')
    expect(backend.calls.some((c) => c.command === 'data_erase')).toBe(false)
    await user.click(within(dialog).getByRole('button', { name: 'Delete everything' }))
    expect(await screen.findByRole('heading', { name: 'Welcome to OpenNiche' })).toBeVisible()
  })
})
