import { useState } from 'react'

/** Keeps the state of a screen while the user visits another one. */
const kept = new Map<string, unknown>()

export function useKept<T>(name: string, initial: T) {
  const [value, setValue] = useState<T>(() => (kept.has(name) ? (kept.get(name) as T) : initial))
  const set = (next: T) => {
    kept.set(name, next)
    setValue(next)
  }
  return [value, set] as const
}

/** After deleting or restoring data, nothing old may stay on screen. */
export const forgetAll = () => kept.clear()
