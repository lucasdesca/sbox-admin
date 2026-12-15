import type { ServerState, ServerSummary } from './types'

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return '–'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i++
  }
  return `${value.toFixed(value >= 100 || i === 0 ? 0 : 1)} ${units[i]}`
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || ms < 0) return '–'
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (d) return `${d}d ${h}h`
  if (h) return `${h}h ${m}m`
  if (m) return `${m}m ${s % 60}s`
  return `${s}s`
}

/** The panel is in English and schedules are typed on a 24-hour clock: dates and times are written the same way everywhere. */
const LOCALE = 'en-GB'

export const formatDateTime = (t: number | string | null | undefined) =>
  t ? new Date(t).toLocaleString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–'

export const formatDay = (t: number | string, options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  new Date(t).toLocaleDateString(LOCALE, options)

export const formatClock = (t: number, seconds = false) =>
  new Date(t).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}) })

/** A time on a chart's axis, as precise as the period shown needs: seconds, the clock, or the day. */
export const formatAxisTime = (t: number, spanMs: number) =>
  spanMs > 36 * 3_600_000 ? formatDay(t, { day: 'numeric', month: 'short' }) : formatClock(t, spanMs < 10 * 60_000)

/** The time of one point of a chart, for its tooltip. */
export const formatPointTime = (t: number, spanMs: number) => (spanMs > 6 * 3_600_000 ? formatDateTime(t) : formatClock(t, spanMs <= 3_600_000))

export const STATE_LABEL: Record<ServerState, string> = {
  stopped: 'Offline',
  updating: 'Updating',
  starting: 'Starting',
  running: 'Online',
  stopping: 'Stopping',
  crashed: 'Crashed',
}

/** A setup code as it is being typed, in the shape the panel prints it: capitals, with the dash after the fourth character. */
export function formatSetupCode(typed: string): string {
  const letters = typed.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
  return letters.length > 4 ? `${letters.slice(0, 4)}-${letters.slice(4)}` : letters
}

/** "15, 5, 1" or "15 5 1" as numbers. What is not a number stays NaN, so the panel can refuse it. */
export const parseMinutes = (text: string) => text.split(/[,\s]+/).filter(Boolean).map(Number)

type Update = NonNullable<ServerSummary['update']>

/** "2.3 GB of 9.6 GB · attempt 2 of 3": what is known about the current step, besides its name. */
export function updateDetail(update: Update): string {
  const parts = []
  if (update.total) parts.push(`${formatBytes(update.done)} of ${formatBytes(update.total)}`)
  if (update.attempt > 1) parts.push(`attempt ${update.attempt} of ${update.attempts}`)
  return parts.join(' · ')
}

export const updatePercent = (update: Update) => (update.percent == null ? '' : `${Math.floor(update.percent)}%`)
