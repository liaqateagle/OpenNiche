import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Outlet, useLocation } from 'react-router'
import { sections, type Section } from '../components/PageHeader'
import { Hint } from '../components/ui'
import { useFormat, useRecords } from './hooks'
import { useConnections, useQuota } from './queries'
import { Reminders } from './Reminders'
import { SentItems } from './SentItems'

interface Item {
  to: string
  key:
    | 'home'
    | 'niches'
    | 'topics'
    | 'search'
    | 'saved'
    | 'channels'
    | 'planner'
    | 'tools'
    | 'help'
    | 'settings'
  section: Section
  /** Other addresses that belong to this entry. */
  also?: string[]
}

const groups: { title?: 'channel' | 'youtube'; items: Item[] }[] = [
  { items: [{ to: '/', key: 'home', section: 'home' }] },
  {
    // The way of a creator, in order.
    title: 'channel',
    items: [
      { to: '/niches', key: 'niches', section: 'niche' },
      { to: '/topics', key: 'topics', section: 'idea' },
      { to: '/planner', key: 'planner', section: 'plan' },
    ],
  },
  {
    title: 'youtube',
    items: [
      { to: '/library/search', key: 'search', section: 'search', also: ['/library/searches'] },
      { to: '/channels', key: 'channels', section: 'channel' },
      { to: '/library/saved', key: 'saved', section: 'saved' },
    ],
  },
]
const bottom: Item[] = [
  { to: '/tools', key: 'tools', section: 'tools' },
  { to: '/help', key: 'help', section: 'help' },
  { to: '/settings', key: 'settings', section: 'settings' },
]

export function Layout() {
  const { t } = useTranslation()
  const main = useRef<HTMLElement>(null)
  const news = useRecords('alerts', { column: 'is_read', value: 0 }).data?.length ?? 0
  return (
    <div className="flex h-screen overflow-hidden">
      <button
        type="button"
        onClick={() => main.current?.focus()}
        className="bg-accent text-on-accent sr-only z-40 rounded-lg px-4 py-2 focus:not-sr-only focus:absolute focus:m-2"
      >
        {t('nav.skip')}
      </button>
      <nav
        aria-label={t('nav.label')}
        className="border-line bg-surface flex w-64 shrink-0 flex-col overflow-y-auto border-e p-4"
      >
        <Link to="/" className="font-display flex items-center gap-2.5 px-2 pb-5 text-xl font-bold">
          <img src="/icon.svg" alt="" className="size-9" />
          OpenNiche
        </Link>
        {groups.map(({ title, items }, index) => (
          <div key={title ?? index} className="mb-4 flex flex-col gap-1">
            {title && (
              <p className="text-muted px-3 pb-0.5 text-sm font-medium">{t(`nav.${title}`)}</p>
            )}
            {items.map((item) => (
              <MenuLink key={item.key} item={item} count={item.key === 'channels' ? news : 0} />
            ))}
          </div>
        ))}
        <div className="mt-auto flex flex-col gap-1">
          <SearchesLeft />
          {bottom.map((item) => (
            <MenuLink key={item.key} item={item} />
          ))}
        </div>
      </nav>
      <main
        ref={main}
        tabIndex={-1}
        className="relative min-w-0 flex-1 overflow-y-auto outline-none"
      >
        <div className="mx-auto max-w-5xl px-10 py-10">
          <Outlet />
        </div>
      </main>
      <SentItems />
      <Reminders />
    </div>
  )
}

function MenuLink({ item, count = 0 }: { item: Item; count?: number }) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const { icon: Icon, look } = sections[item.section]
  const current =
    item.to === '/'
      ? pathname === '/'
      : [item.to, ...(item.also ?? [])].some(
          (path) => pathname === path || pathname.startsWith(`${path}/`),
        )
  return (
    <Link
      to={item.to}
      aria-current={current ? 'page' : undefined}
      className={`flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors ${
        current ? 'bg-hover font-semibold' : 'hover:bg-hover font-medium'
      }`}
    >
      <span
        className={`grid size-8 shrink-0 place-items-center rounded-lg ${current ? look : 'text-muted'}`}
      >
        <Icon aria-hidden className="size-5" />
      </span>
      {t(`nav.${item.key}`)}
      {count > 0 && (
        <span className="bg-accent text-on-accent ms-auto rounded-full px-2 text-sm">{count}</span>
      )}
    </Link>
  )
}

/** YouTube's free limit, always in view and in plain words. */
function SearchesLeft() {
  const { t } = useTranslation()
  const format = useFormat()
  const quota = useQuota().data
  const connected = useConnections().data?.youtube !== 'none'
  if (!quota || !connected) return null
  const left = Math.max(0, quota.searchLimit - quota.searches)
  return (
    <div className="bg-page mb-2 rounded-xl p-3 text-sm">
      <p className="flex items-center justify-between gap-2">
        <span>{t('nav.left', { left: format.number(left), limit: quota.searchLimit })}</span>
        <Hint>{t('nav.leftHint')}</Hint>
      </p>
      <div className="bg-line mt-2 h-1.5 overflow-hidden rounded-full">
        <div
          className="bg-accent h-full rounded-full"
          style={{ width: `${(left / Math.max(1, quota.searchLimit)) * 100}%` }}
        />
      </div>
    </div>
  )
}
