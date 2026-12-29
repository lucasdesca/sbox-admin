import type { LaunchArg, ServerConfig } from '@/lib/types'

/**
 * One row of the argument list while it is edited. `saved` marks a value the panel holds and this page does not:
 * leaving its field empty keeps it.
 */
export interface ArgRow {
  key: string
  id?: string
  name: string
  value: string
  saved: boolean
}

const savedRows = (args: LaunchArg[]): ArgRow[] =>
  args.map((a) => ({ key: a.id, id: a.id, name: a.name, value: '', saved: a.hasValue }))

/** The saved arguments, then a row to fill in for each one the game still needs. */
export const toRows = ({ args, templateArgs }: ServerConfig): ArgRow[] => [
  ...savedRows(args),
  ...templateArgs
    .filter((t) => t.missing && !args.some((a) => a.name === t.name))
    .map((t) => ({ key: t.name, name: t.name, value: '', saved: false })),
]

/** What the panel expects back: rows left blank are dropped, and a saved value is sent only when it was read or retyped. */
export const fromRows = (rows: ArgRow[]) =>
  rows
    .filter((r) => r.name.trim() || r.value.trim())
    .map((r) => ({ id: r.id, name: r.name, ...(r.saved && !r.value ? {} : { value: r.value }) }))
