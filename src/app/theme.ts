import { useEffect } from 'react'
import type { Theme } from '../core/backend'

/** Puts the chosen theme on <html>, and follows the system while it is "system". */
export function useTheme(theme: Theme) {
  useEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && system.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    }
    apply()
    system.addEventListener('change', apply)
    return () => system.removeEventListener('change', apply)
  }, [theme])
}
