import { NavLink } from 'react-router'

export function Tabs({
  label,
  tabs,
}: {
  label: string
  tabs: readonly { to: string; text: string; count?: number }[]
}) {
  return (
    <nav
      aria-label={label}
      className="bg-hover mb-7 inline-flex max-w-full flex-wrap gap-1 rounded-2xl p-1.5"
    >
      {tabs.map(({ to, text, count }) => (
        <NavLink
          key={to}
          to={to}
          className="text-muted hover:text-ink aria-[current=page]:bg-surface aria-[current=page]:text-ink aria-[current=page]:shadow-lift rounded-xl px-4 py-2 font-medium transition-colors"
        >
          {text}
          {count ? (
            <span className="bg-accent text-on-accent ms-2 rounded-full px-2 py-0.5 text-sm">
              {count}
            </span>
          ) : null}
        </NavLink>
      ))}
    </nav>
  )
}
