import type { ComponentType, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** One key figure: label, value, a line of context, and an optional visual (trend, meter) under it. */
export function StatTile({
  label,
  icon: Icon,
  value,
  unit,
  detail,
  children,
  className,
}: {
  label: string
  icon: ComponentType<{ className?: string }>
  value: ReactNode
  unit?: ReactNode
  detail?: ReactNode
  children?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('surface flex min-h-[158px] flex-col p-5', className)}>
      <div className="flex items-center justify-between">
        <p className="eyebrow">{label}</p>
        <span className="grid size-8 place-items-center rounded-lg bg-white/10 text-white">
          <Icon className="size-4" />
        </span>
      </div>
      <p className="tabular mt-3 text-[28px] leading-none font-semibold text-white">
        {value}
        {unit && <span className="ml-1 text-base font-medium text-muted-foreground">{unit}</span>}
      </p>
      <p className="tabular mt-2 text-xs text-muted-foreground">{detail}</p>
      {children && <div className="mt-auto pt-3">{children}</div>}
    </div>
  )
}

/** A thin meter, coloured by how full it is. */
export function Meter({ percent }: { percent: number }) {
  const tone = percent > 90 ? 'bg-danger' : percent > 75 ? 'bg-warning' : 'bg-white'
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-white/15" role="meter" aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn('h-full rounded-full transition-[width] duration-500', tone)} style={{ width: `${Math.min(100, percent)}%` }} />
    </div>
  )
}
