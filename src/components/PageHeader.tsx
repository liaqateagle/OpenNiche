import {
  ArrowLeft,
  CalendarDays,
  CircleHelp,
  Compass,
  House,
  Library,
  Lightbulb,
  Search,
  Settings,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { More } from './ui'

/** The parts of the app, each with its own icon and colour. */
export const sections = {
  home: { icon: House, look: 'bg-selected text-accent' },
  niche: { icon: Compass, look: 'bg-niche text-on-niche' },
  idea: { icon: Lightbulb, look: 'bg-idea text-on-idea' },
  search: { icon: Search, look: 'bg-search text-on-search' },
  saved: { icon: Library, look: 'bg-search text-on-search' },
  channel: { icon: Users, look: 'bg-channel text-on-channel' },
  plan: { icon: CalendarDays, look: 'bg-plan text-on-plan' },
  tools: { icon: Sparkles, look: 'bg-idea text-on-idea' },
  help: { icon: CircleHelp, look: 'bg-selected text-accent' },
  settings: { icon: Settings, look: 'bg-hover text-ink' },
} as const satisfies Record<string, { icon: LucideIcon; look: string }>
export type Section = keyof typeof sections

export function SectionIcon({
  section,
  size = 'normal',
}: {
  section: Section
  size?: 'normal' | 'small'
}) {
  const { icon: Icon, look } = sections[section]
  return (
    <span
      className={`grid shrink-0 place-items-center ${look} ${
        size === 'small' ? 'size-9 rounded-xl' : 'size-13 rounded-2xl'
      }`}
    >
      <Icon aria-hidden className={size === 'small' ? 'size-5' : 'size-7'} />
    </span>
  )
}

/** Every page starts with what it is for, in one sentence. */
export function PageHeader({
  section,
  title,
  intro,
  steps,
  showSteps = false,
  back,
  action,
}: {
  section: Section
  title: string
  intro?: string
  /** How to use the page, in a few short steps. */
  steps?: readonly string[]
  /** Open for people who have not used the page yet. */
  showSteps?: boolean
  back?: { to: string; text: string }
  action?: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <header className="mb-8 flex flex-col gap-4">
      {back && (
        <Link
          to={back.to}
          className="text-muted hover:text-ink inline-flex items-center gap-1.5 self-start font-medium"
        >
          <ArrowLeft aria-hidden className="size-4.5 rtl:rotate-180" />
          {back.text}
        </Link>
      )}
      <div className={`flex gap-4 ${intro ? 'items-start' : 'items-center'}`}>
        <SectionIcon section={section} />
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl leading-tight font-bold">{title}</h1>
          {intro && <p className="text-muted mt-1.5 max-w-2xl text-lg leading-snug">{intro}</p>}
        </div>
        {action}
      </div>
      {steps && (
        <More label={t('state.howItWorks')} open={showSteps}>
          <Steps steps={steps} />
        </More>
      )}
    </header>
  )
}

export function Steps({ steps }: { steps: readonly string[] }) {
  return (
    <ol className="grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-3">
      {steps.map((step, index) => (
        <li key={step} className="bg-surface border-line flex gap-3 rounded-xl border p-4">
          <span
            aria-hidden
            className="bg-accent text-on-accent grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold"
          >
            {index + 1}
          </span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  )
}
