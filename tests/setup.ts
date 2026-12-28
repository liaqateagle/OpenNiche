import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// jsdom has no matchMedia. Tests run as if the system uses the light theme.
window.matchMedia = vi.fn((query: string) => {
  return Object.assign(new EventTarget(), { matches: false, media: query }) as MediaQueryList
})

afterEach(cleanup)
