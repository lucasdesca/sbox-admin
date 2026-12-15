import { SESSION_ENDS } from '@/lib/players'
import type { SessionEnd } from '@/lib/types'

const RADIUS = 40
const AROUND = 2 * Math.PI * RADIUS
/** The space left between two parts, in the drawing's units (the ring is 100 wide). */
const GAP = 1.6

/** A part of the whole in percent: a part that is there never reads as 0%. */
function share(count: number, total: number): string {
  if (!total) return '–'
  const percent = Math.round((count / total) * 100)
  return count > 0 && percent === 0 ? '<1%' : `${percent}%`
}

/** How the sessions of a period ended: a ring cut in parts, and the figures beside it. */
export function SessionEnds({ ends }: { ends: Record<SessionEnd, number> }) {
  const total = SESSION_ENDS.reduce((sum, e) => sum + ends[e.key], 0)
  const parts = SESSION_ENDS.filter((e) => ends[e.key] > 0)
  const gap = parts.length > 1 ? GAP : 0
  // Each part starts where the one before it stops.
  const arcs = parts.reduce<{ part: (typeof parts)[number]; start: number; length: number }[]>((list, part) => {
    const before = list.at(-1)
    return [...list, { part, start: before ? before.start + before.length : 0, length: (ends[part.key] / total) * AROUND }]
  }, [])

  return (
    <div className="flex flex-wrap items-center gap-x-10 gap-y-6">
      <svg viewBox="0 0 100 100" className="size-40 shrink-0" role="img" aria-label={`${total} sessions ended`}>
        <circle cx="50" cy="50" r={RADIUS} fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="13" />
        <g transform="rotate(-90 50 50)">
          {arcs.map(({ part, start, length }) => (
            <circle key={part.key} cx="50" cy="50" r={RADIUS} fill="none" stroke={part.color} strokeWidth="13" strokeDasharray={`${Math.max(length - gap, 0.6)} ${AROUND}`} strokeDashoffset={-start}>
              <title>{`${part.label}: ${ends[part.key]}`}</title>
            </circle>
          ))}
        </g>
        <text x="50" y="49" textAnchor="middle" className="tabular fill-white text-[17px] font-semibold">
          {total}
        </text>
        <text x="50" y="61" textAnchor="middle" className="fill-muted-foreground text-[7.5px]">
          ended
        </text>
      </svg>

      <dl className="min-w-56 flex-1 divide-y divide-white/8">
        {SESSION_ENDS.map((e) => (
          <div key={e.key} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
            <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: e.color }} />
            <dt className="flex-1 text-[13.5px] text-white">{e.label}</dt>
            <dd className="tabular text-[13.5px] font-semibold text-white">{ends[e.key]}</dd>
            <dd className="tabular w-11 text-right text-xs text-muted-foreground">{share(ends[e.key], total)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
