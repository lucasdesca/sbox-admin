import type { LaunchArg } from '@/lib/types'

/**
 * One row of the argument list while it is edited. `saved` marks a private value the panel holds and never sends
 * back: leaving its field empty keeps it.
 */
export interface ArgRow {
  key: string
  id?: string
  name: string
  value: string
  private: boolean
  saved: boolean
}

export const toRows = (args: LaunchArg[]): ArgRow[] =>
  args.map((a) => ({ key: a.id, id: a.id, name: a.name, value: a.value ?? '', private: a.private, saved: a.private }))

/** What the panel expects back: rows left blank are dropped, and a saved private value is sent only when retyped. */
export const fromRows = (rows: ArgRow[]) =>
  rows
    .filter((r) => r.name.trim() || r.value.trim())
    .map((r) => ({ id: r.id, name: r.name, private: r.private, ...(r.saved && !r.value ? {} : { value: r.value }) }))
