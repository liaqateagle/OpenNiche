import { ChevronDown, CircleHelp, type LucideIcon } from 'lucide-react'
import { useId, useState, type ComponentProps, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { backend, type LinkName } from '../core/backend'

const buttonLooks = {
  /** One for each screen: the thing to do next. */
  primary: 'bg-accent text-on-accent shadow-lift hover:brightness-110 font-semibold',
  secondary: 'border border-line bg-surface hover:bg-hover font-medium',
  /** For small actions next to other things. */
  quiet: 'text-accent hover:bg-hover font-medium',
  danger: 'text-danger hover:bg-hover font-medium',
}
const buttonSizes = {
  normal: 'min-h-11 rounded-xl px-5 py-2.5',
  small: 'min-h-9 rounded-lg px-3 py-1.5 text-sm',
}

export function Button({
  look = 'primary',
  size = 'normal',
  icon: Icon,
  className = '',
  children,
  ...props
}: ComponentProps<'button'> & {
  look?: keyof typeof buttonLooks
  size?: keyof typeof buttonSizes
  icon?: LucideIcon
}) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 transition-colors disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none ${buttonLooks[look]} ${buttonSizes[size]} ${className}`}
      {...props}
    >
      {Icon && <Icon aria-hidden className={size === 'small' ? 'size-4' : 'size-5'} />}
      {children}
    </button>
  )
}

/** Opens a page in the browser. */
export function ExternalLink({ to, children }: { to: LinkName; children: ReactNode }) {
  return (
    <button
      type="button"
      role="link"
      className="text-accent font-medium underline underline-offset-3"
      onClick={() => void backend.openLink(to).catch(() => undefined)}
    >
      {children}
    </button>
  )
}

/** A question mark that explains a word or a choice. Works with mouse and keyboard. */
export function Hint({ children }: { children: string }) {
  const { t } = useTranslation()
  const id = useId()
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null)
  const show = (event: { currentTarget: HTMLElement }) => {
    const box = event.currentTarget.getBoundingClientRect()
    const width = 272
    const middle = box.left + box.width / 2 - width / 2
    setPlace({
      left: Math.min(Math.max(8, middle), window.innerWidth - width - 8),
      // Above the mark when there is no room below.
      top: box.bottom + 150 > window.innerHeight ? -(box.top - 8) : box.bottom + 8,
    })
  }
  const hide = () => setPlace(null)
  return (
    <span className="inline-flex align-middle">
      <button
        type="button"
        aria-label={t('state.whatIsThis')}
        aria-describedby={id}
        className="text-muted hover:text-ink rounded-full"
        onMouseEnter={show}
        onFocus={show}
        onClick={show}
        onMouseLeave={hide}
        onBlur={hide}
        onKeyDown={(event) => event.key === 'Escape' && hide()}
      >
        <CircleHelp aria-hidden className="size-4.5" />
      </button>
      <span id={id} hidden>
        {children}
      </span>
      {place &&
        createPortal(
          <span
            aria-hidden
            style={{
              left: place.left,
              ...(place.top < 0 ? { bottom: window.innerHeight + place.top } : { top: place.top }),
            }}
            className="bg-ink text-page shadow-lift pointer-events-none fixed z-50 w-68 rounded-xl px-4 py-3 text-sm"
          >
            {children}
          </span>,
          document.body,
        )}
    </span>
  )
}

export function Card({
  title,
  intro,
  hint,
  children,
}: {
  title: string
  /** One sentence that says what this box is for. */
  intro?: string
  hint?: string
  children: ReactNode
}) {
  return (
    <section className="border-line bg-surface shadow-lift rounded-2xl border p-6">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        {title}
        {hint && <Hint>{hint}</Hint>}
      </h2>
      {intro && <p className="text-muted mt-1">{intro}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

const fieldLook =
  'border-line bg-field hover:border-muted w-full rounded-xl border px-4 py-2.5 transition-colors'

function FieldLabel({
  id,
  label,
  help,
  hidden,
}: {
  id: string
  label: string
  help?: string | undefined
  hidden?: boolean
}) {
  return (
    <span className={hidden ? 'sr-only' : 'mb-1.5 flex items-center gap-1.5'}>
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      {help && <Hint>{help}</Hint>}
    </span>
  )
}

function FieldHint({ id, children }: { id: string; children?: ReactNode }) {
  return children ? (
    <p id={`${id}-hint`} className="text-muted mt-1.5 text-sm">
      {children}
    </p>
  ) : null
}

export function TextField({
  label,
  hint,
  help,
  hideLabel,
  className = '',
  ...props
}: ComponentProps<'input'> & {
  label: string
  /** Always visible below the field. */
  hint?: string | undefined
  /** Behind a question mark. */
  help?: string
  hideLabel?: boolean
}) {
  const id = useId()
  return (
    <div className={className}>
      <FieldLabel id={id} label={label} help={help} hidden={!!hideLabel} />
      <input
        id={id}
        aria-describedby={hint && `${id}-hint`}
        autoComplete="off"
        spellCheck={false}
        className={fieldLook}
        {...props}
      />
      <FieldHint id={id}>{hint}</FieldHint>
    </div>
  )
}

export function TextArea({
  label,
  hint,
  help,
  className = '',
  ...props
}: ComponentProps<'textarea'> & { label: string; hint?: string | undefined; help?: string }) {
  const id = useId()
  return (
    <div className={className}>
      <FieldLabel id={id} label={label} help={help} />
      <textarea
        id={id}
        rows={3}
        aria-describedby={hint && `${id}-hint`}
        className={fieldLook}
        {...props}
      />
      <FieldHint id={id}>{hint}</FieldHint>
    </div>
  )
}

export function Select({
  label,
  options,
  help,
  className = '',
  hideLabel = false,
  ...props
}: ComponentProps<'select'> & {
  label: string
  help?: string
  hideLabel?: boolean
  options: readonly (readonly [value: string | number, text: string])[]
}) {
  const id = useId()
  return (
    <div className={className}>
      <FieldLabel id={id} label={label} help={help} hidden={hideLabel} />
      <select id={id} className={fieldLook} {...props}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </div>
  )
}

export function Checkbox({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  return (
    <label className="flex items-start gap-3">
      <input type="checkbox" className="accent-accent mt-1 size-4 shrink-0" {...props} />
      <span>{label}</span>
    </label>
  )
}

/** A few choices as cards, each with a short explanation. */
export function Choice<T extends string>({
  label,
  name,
  value,
  onChange,
  options,
}: {
  label: string
  name: string
  value: T
  onChange: (value: T) => void
  options: readonly { value: T; title: string; text?: string }[]
}) {
  return (
    <fieldset>
      <legend className="mb-2 font-medium">{label}</legend>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
        {options.map((option) => (
          <label
            key={option.value}
            className="border-line bg-field hover:border-muted has-checked:border-accent has-checked:bg-selected flex items-start gap-3 rounded-xl border px-4 py-3 transition-colors"
          >
            <input
              type="radio"
              name={name}
              className="accent-accent mt-1 size-4 shrink-0"
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>
              <span className="block font-medium">{option.title}</span>
              {option.text && <span className="text-muted block text-sm">{option.text}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="bg-selected inline-block rounded-full px-3 py-0.5 text-sm">{children}</span>
  )
}

/** Options that most people do not need. */
export function More({
  label,
  open,
  children,
}: {
  label: string
  open?: boolean
  children: ReactNode
}) {
  return (
    <details className="group/more" open={open}>
      <summary className="text-accent hover:bg-hover -ms-3 inline-flex list-none items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium">
        <ChevronDown
          aria-hidden
          className="size-4.5 transition-transform group-open/more:rotate-180"
        />
        {label}
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  )
}

export function List({ items }: { items: readonly ReactNode[] }) {
  return (
    <ul className="marker:text-accent ms-5 flex list-disc flex-col gap-1.5">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  )
}
