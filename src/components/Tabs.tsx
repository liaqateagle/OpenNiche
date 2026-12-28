import { NavLink } from 'react-router'

export function Tabs({
  label,
  tabs,
}: {
  label: string
  tabs: readonly { to: string; text: string; count?: number }[]
}) {
  return (
    <nav aria-label={label} className="border-line mb-6 flex flex-wrap gap-1 border-b">
      {tabs.map(({ to, text, count }) => (
        <NavLink
          key={to}
          to={to}
          className="text-muted hover:text-ink aria-[current=page]:border-accent aria-[current=page]:text-ink -mb-px border-b-2 border-transparent px-3.5 py-2 aria-[current=page]:font-medium"
        >
          {text}
          {count ? ` (${count})` : ''}
        </NavLink>
      ))}
    </nav>
  )
}
