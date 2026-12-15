import { STATE_LABEL } from '@/lib/format'
import type { ServerState } from '@/lib/types'
import { cn } from '@/lib/utils'

const TONE: Record<ServerState, string> = {
  running: 'text-success',
  starting: 'text-brand-bright',
  updating: 'text-brand-bright',
  stopping: 'text-warning',
  crashed: 'text-danger',
  stopped: 'text-muted-foreground',
}

export function StatusDot({ state, className }: { state: ServerState; className?: string }) {
  return <span className={cn('inline-block size-2 shrink-0 rounded-full bg-current', TONE[state], state === 'running' && 'animate-pulse-dot', className)} />
}

/** Outlined pill with a status dot, like the tags on the s&box home. */
export function StatusBadge({ state, className }: { state: ServerState; className?: string }) {
  return (
    <span className={cn('inline-flex h-6 items-center gap-1.5 rounded-full border border-current/30 bg-current/10 px-2.5 text-[11.5px] font-semibold', TONE[state], className)}>
      <StatusDot state={state} />
      {STATE_LABEL[state]}
    </span>
  )
}
