import { useId } from 'react'
import { cn } from '@/lib/utils'

const W = 100
const H = 32

/** A small trend line with a soft fill. Missing values (null) leave a gap. */
export function Sparkline({ values, color = 'var(--chart-cpu)', max, className }: { values: (number | null)[]; color?: string; max?: number; className?: string }) {
  const id = useId()
  const present = values.filter((v): v is number => v != null)
  const top = max ?? Math.max(1, ...present) * 1.15
  const step = values.length > 1 ? W / (values.length - 1) : W

  // One path segment per run of present values.
  const runs: [number, number][][] = []
  let run: [number, number][] = []
  values.forEach((v, i) => {
    if (v == null) {
      if (run.length) runs.push(run)
      run = []
    } else run.push([i * step, H - 1.5 - (Math.min(v, top) / top) * (H - 4)])
  })
  if (run.length) runs.push(run)
  const line = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('')

  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={cn('h-10 w-full overflow-visible', className)} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.28" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {runs.map((pts, i) => (
        <g key={i}>
          {pts.length > 1 && <path d={`${line(pts)}L${pts[pts.length - 1][0].toFixed(2)} ${H}L${pts[0][0].toFixed(2)} ${H}Z`} fill={`url(#${id})`} />}
          <path d={line(pts)} fill="none" stroke={color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </g>
      ))}
    </svg>
  )
}
