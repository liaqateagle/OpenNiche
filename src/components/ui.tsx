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

export function TextArea({
  label,
  hint,
  className = '',
  ...props
}: ComponentProps<'textarea'> & { label: string; hint?: string }) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      <textarea
        id={id}
        rows={3}
        aria-describedby={hint && `${id}-hint`}
        className="border-line bg-page w-full rounded-md border px-3 py-2"
        {...props}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-muted mt-1 text-sm">
          {hint}
        </p>
      )}
    </div>
  )
}

export function Select({
  label,
  options,
  className = '',
  hideLabel = false,
  ...props
}: ComponentProps<'select'> & {
  label: string
  hideLabel?: boolean
  options: readonly (readonly [value: string | number, text: string])[]
}) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1.5 block font-medium'}>
        {label}
      </label>
      <select id={id} className="border-line bg-page w-full rounded-md border px-3 py-2" {...props}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </div>
  )
}

export function Tag({ children }: { children: ReactNode }) {
  return <span className="bg-selected rounded px-2 py-0.5 text-sm">{children}</span>
}

/** Explains where a number comes from. */
export function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group text-sm">
      <summary className="text-accent cursor-pointer list-none underline underline-offset-3">
        {label}
      </summary>
      <div className="border-line bg-surface mt-2 max-w-xl rounded-md border p-3">{children}</div>
    </details>
  )
}

export function List({ items }: { items: readonly ReactNode[] }) {
  return (
    <ul className="ms-5 flex list-disc flex-col gap-1">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  )
}
