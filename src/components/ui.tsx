import { useId, type ComponentProps, type ReactNode } from 'react'
import { backend, type LinkName } from '../core/backend'

const buttonLooks = {
  primary: 'bg-accent text-on-accent hover:brightness-110',
  secondary: 'border border-line bg-surface hover:bg-hover',
  danger: 'border border-danger text-danger bg-surface hover:bg-hover',
}

export function Button({
  look = 'primary',
  className = '',
  ...props
}: ComponentProps<'button'> & { look?: keyof typeof buttonLooks }) {
  return (
    <button
      type="button"
      className={`rounded-md px-4 py-2 font-medium disabled:opacity-50 ${buttonLooks[look]} ${className}`}
      {...props}
    />
  )
}

/** Opens a page in the browser. */
export function ExternalLink({ to, children }: { to: LinkName; children: ReactNode }) {
  return (
    <button
      type="button"
      role="link"
      className="text-accent underline underline-offset-3"
      onClick={() => void backend.openLink(to).catch(() => undefined)}
    >
      {children}
    </button>
  )
}

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-line bg-surface rounded-lg border p-5">
      <h2 className="mb-4 font-semibold">{title}</h2>
      {children}
    </section>
  )
}

export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className="mb-6 text-2xl font-semibold text-balance">{children}</h1>
}

export function TextField({
  label,
  hint,
  className = '',
  ...props
}: ComponentProps<'input'> & { label: string; hint?: string }) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      <input
        id={id}
        aria-describedby={hint && `${id}-hint`}
        autoComplete="off"
        spellCheck={false}
        className="border-line bg-page w-full rounded-md border px-3 py-2"
        {...props}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-muted mt-1.5 text-sm">
          {hint}
        </p>
      )}
    </div>
  )
}

export function Checkbox({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  return (
    <label className="flex items-start gap-2.5">
      <input type="checkbox" className="accent-accent mt-1" {...props} />
      <span>{label}</span>
    </label>
  )
}
