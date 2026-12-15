import { useEffect, useMemo, useState } from 'react'
import { api } from './api'
import { useStore } from './store'
import type { Mark, Sample } from './types'

type Step = 'minute' | 'quarter'

export interface Range {
  label: string
  ms: number
  /** Where the points come from: the live samples (null), or the history the panel keeps on disk. */
  step: Step | null
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR
const STEP_MS: Record<Step, number> = { minute: MINUTE, quarter: 15 * MINUTE }

export const RANGES: Range[] = [
  { label: '5 min', ms: 5 * MINUTE, step: null },
  { label: '15 min', ms: 15 * MINUTE, step: null },
  { label: '1 hour', ms: HOUR, step: null },
  { label: '6 hours', ms: 6 * HOUR, step: 'minute' },
  { label: '24 hours', ms: DAY, step: 'minute' },
  { label: '7 days', ms: 7 * DAY, step: 'quarter' },
  { label: '30 days', ms: 30 * DAY, step: 'quarter' },
]

/** The periods long enough to count players over. */
export const LONG_RANGES = RANGES.filter((r) => r.ms >= DAY)

interface Answer {
  range: Range
  points: Sample[]
  marks: Mark[]
}

export interface History {
  samples: Sample[]
  marks: Mark[]
  start: number
  end: number
  /** Two points further apart than this had nothing recorded between them: the panel was off. */
  gapMs: number
}

/**
 * The points of a chart for a period: live samples for the last hour, the panel's history before that.
 * A short period also reads the history, so the chart is not empty right after the panel restarted.
 */
export function useHistory(range: Range): History {
  const live = useStore((s) => s.metrics)
  const activity = useStore((s) => s.activity)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const step = range.step ?? 'minute'

  useEffect(() => {
    let current = true
    const load = () =>
      void api<{ points: Sample[]; marks: Mark[] }>('GET', `/api/metrics/${step}?period=${range.ms}`).then(
        (a) => current && setAnswer({ range, ...a }),
        () => {}, // the chart keeps what it has
      )
    load()
    // What is older than the live samples does not change; a long period gains a point at every step.
    const timer = range.step ? setInterval(load, STEP_MS[range.step]) : null
    return () => {
      current = false
      if (timer) clearInterval(timer)
    }
  }, [range, step])

  return useMemo(() => {
    const older = answer?.range === range ? answer : null
    const last = live.at(-1)
    const end = last?.t ?? older?.points.at(-1)?.t ?? 0
    const from = end - range.ms
    let samples: Sample[]
    if (range.step) {
      samples = (older?.points ?? []).filter((p) => p.t >= from)
      // The history stops at the last full step: the newest live sample brings the line to now.
      if (last && last.t > (samples.at(-1)?.t ?? 0)) samples = [...samples, last]
    } else {
      const firstLive = live[0]?.t ?? Infinity
      samples = [...(older?.points ?? []).filter((p) => p.t >= from && p.t + MINUTE <= firstLive), ...live.filter((m) => m.t >= from)]
    }
    // A panel installed yesterday has a day of data: the chart shows what exists instead of an empty stretch.
    const start = Math.max(from, samples[0]?.t ?? 0)
    const seen = new Set<string>()
    const marks = [...(older?.marks ?? []), ...activity].filter((m) => {
      const t = Date.parse(m.at)
      const key = `${m.at}|${m.action}|${m.detail}`
      if (t < start || t > end || seen.has(key)) return false
      seen.add(key)
      return true
    })
    return { samples, marks, start, end, gapMs: STEP_MS[step] * 2.6 }
  }, [answer, range, live, activity, step])
}

/**
 * Where a chart's time axis is labelled: on whole days or whole hours when the period is long enough for the
 * reader to look for them, six even steps otherwise.
 */
export function axisTicks(start: number, end: number): number[] {
  const span = end - start
  if (span < 3 * HOUR) return Array.from({ length: 6 }, (_, i) => Math.round(start + ((i + 1) * span) / 6))
  const days = span > 36 * HOUR
  const every = Math.ceil(span / (days ? DAY : HOUR) / 7)
  const at = new Date(start)
  // The machine's own calendar, so a tick is at midnight even across a clock change.
  if (days) at.setHours(24, 0, 0, 0)
  else at.setHours(at.getHours() + 1, 0, 0, 0)
  const ticks: number[] = []
  while (at.getTime() <= end) {
    const count = days ? Math.round(at.getTime() / DAY) : at.getHours()
    if (count % every === 0) ticks.push(at.getTime())
    if (days) at.setDate(at.getDate() + 1)
    else at.setHours(at.getHours() + 1)
  }
  return ticks
}

/** Says "nothing was recorded here" to a chart: a point without values after each hole in the samples. */
export function withGaps<T extends { t: number }>(points: T[], gapMs: number, empty: (t: number) => T): T[] {
  const out: T[] = []
  for (const p of points) {
    const before = out.at(-1)
    if (before && p.t - before.t > gapMs) out.push(empty(before.t + 1))
    out.push(p)
  }
  return out
}
