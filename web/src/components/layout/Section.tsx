import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** A card of the panel with its title line. `aside` sits on the right of the title. */
export function Section({
  title,
  description,
  aside,
  children,
  className,
}: {
  title?: ReactNode
  description?: ReactNode
  aside?: ReactNode
  children?: ReactNode
  className?: string
}) {
  return (
    <section className={cn('surface p-6', className)}>
      {(title || aside) && (
        <header className="mb-5 flex items-start gap-4">
          <div className="min-w-0 flex-1">
            {title && <h2 className="text-base font-semibold text-white">{title}</h2>}
            {description && <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">{description}</p>}
          </div>
          {aside && <div className="flex shrink-0 items-center gap-2">{aside}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

/** Label on the left, value on the right: the rows of a details list. */
export function DetailList({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="divide-y divide-white/8">
      {rows.map(({ label, value }) => (
        <div key={label} className="flex items-baseline gap-6 py-2.5 first:pt-0 last:pb-0">
          <dt className="w-44 shrink-0 text-[13px] text-muted-foreground">{label}</dt>
          <dd className="min-w-0 flex-1 text-[13.5px] break-words text-white">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
