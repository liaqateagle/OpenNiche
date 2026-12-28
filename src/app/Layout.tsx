import {
  CalendarDays,
  Compass,
  House,
  Library,
  Lightbulb,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useRef } from 'react'
import { Reminders } from './Reminders'
import { SentItems } from './SentItems'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet } from 'react-router'

const items = [
  { to: '/', key: 'home', icon: House },
  { to: '/niches', key: 'niches', icon: Compass },
  { to: '/topics', key: 'topics', icon: Lightbulb },
  { to: '/library', key: 'library', icon: Library },
  { to: '/channels', key: 'channels', icon: Users },
  { to: '/planner', key: 'planner', icon: CalendarDays },
  { to: '/settings', key: 'settings', icon: Settings },
] as const satisfies readonly { to: string; key: string; icon: LucideIcon }[]

export function Layout() {
  const { t } = useTranslation()
  const main = useRef<HTMLElement>(null)
  return (
    <div className="flex h-screen">
      <button
        type="button"
        onClick={() => main.current?.focus()}
        className="bg-accent text-on-accent sr-only z-10 rounded-md px-3 py-2 focus:not-sr-only focus:absolute focus:m-2"
      >
        {t('nav.skip')}
      </button>
      <nav
        aria-label={t('nav.label')}
        className="border-line bg-surface flex w-52 shrink-0 flex-col gap-1 overflow-y-auto border-e p-3"
      >
        <p className="flex items-center gap-2.5 px-2 pt-1 pb-4 font-semibold">
          <img src="/icon.svg" alt="" className="size-7" />
          OpenNiche
        </p>
        {items.map(({ to, key, icon: Icon }) => (
          <NavLink
            key={key}
            to={to}
            end={to === '/'}
            className="text-muted hover:bg-hover hover:text-ink aria-[current=page]:bg-selected aria-[current=page]:text-ink flex items-center gap-3 rounded-md px-3 py-2 aria-[current=page]:font-medium"
          >
            <Icon aria-hidden className="size-4.5" />
            {t(`nav.${key}`)}
          </NavLink>
        ))}
      </nav>
      <main ref={main} tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto outline-none">
        <div className="mx-auto max-w-6xl px-8 py-8">
          <Outlet />
        </div>
      </main>
      <SentItems />
      <Reminders />
    </div>
  )
}
