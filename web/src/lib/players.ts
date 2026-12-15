import type { SessionEnd } from './types'

/**
 * How a session can end, in the order the chart draws them. The colours were checked together for
 * colour-blind separation in this order: a new one must be checked with its neighbours.
 */
export const SESSION_ENDS: { key: SessionEnd; label: string; color: string }[] = [
  { key: 'left', label: 'Left', color: 'var(--chart-cpu)' },
  { key: 'restart', label: 'Server restarted', color: 'var(--gold)' },
  { key: 'stop', label: 'Server stopped', color: 'var(--chart-violet)' },
  { key: 'crash', label: 'Server crashed', color: 'var(--danger)' },
]

export const steamProfile = (steamId: string) => `https://steamcommunity.com/profiles/${steamId}`
