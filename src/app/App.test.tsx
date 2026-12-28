import { clearMocks, mockIPC } from '@tauri-apps/api/mocks'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { App } from './App'

let saved: Record<string, string>
let failSaving: boolean

beforeEach(() => {
  saved = { theme: 'light', language: 'en' }
  failSaving = false
  window.location.hash = ''
  Object.assign(globalThis, { isTauri: true })
  mockIPC((command, args) => {
    if (command === 'settings_get') return { ...saved }
    if (command === 'app_info') return { version: '1.2.3', dataFolder: 'C:\\data' }
    if (command === 'settings_set') {
      if (failSaving) throw { code: 'database', message: 'disk full', retryable: false }
      const { key, value } = args as { key: string; value: string }
      saved[key] = value
      return null
    }
    throw new Error(`Unexpected command ${command}`)
  })
})
afterEach(() => {
  clearMocks()
  Object.assign(globalThis, { isTauri: false })
})

it('opens every screen from the menu', async () => {
  const user = userEvent.setup()
  render(<App />)
  for (const name of ['Niches', 'Topics', 'Library', 'Channels', 'Planner', 'Settings']) {
    await user.click(await screen.findByRole('link', { name }))
    expect(screen.getByRole('heading', { level: 1, name })).toBeVisible()
    expect(screen.getByRole('link', { name })).toHaveAttribute('aria-current', 'page')
  }
})

it('applies and saves the theme', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('link', { name: 'Settings' }))
  expect(document.documentElement.dataset.theme).toBe('light')

  await user.click(screen.getByRole('radio', { name: 'Dark' }))

  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(saved.theme).toBe('dark')
  expect(await screen.findByText('1.2.3')).toBeVisible()
})

it('says so when the theme cannot be saved', async () => {
  failSaving = true
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('link', { name: 'Settings' }))
  await user.click(screen.getByRole('radio', { name: 'Dark' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved')
})

it('explains a database problem and can try again', async () => {
  let broken = true
  mockIPC(() => {
    if (broken) throw { code: 'database_too_new', message: 'x', retryable: false }
    return { ...saved }
  })
  const user = userEvent.setup()
  render(<App />)
  expect(await screen.findByRole('alert')).toHaveTextContent('newer version of OpenNiche')

  broken = false
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('navigation')).toBeVisible()
})
