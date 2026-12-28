import type { ComponentProps, ReactNode } from 'react'

export function Button({ className = '', ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={`bg-accent text-on-accent rounded-md px-4 py-2 font-medium hover:brightness-110 disabled:opacity-50 ${className}`}
      {...props}
    />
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
