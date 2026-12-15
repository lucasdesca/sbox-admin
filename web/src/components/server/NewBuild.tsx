import { CircleArrowUpIcon, RotateCwIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAction } from '@/hooks/use-action'
import { api } from '@/lib/api'
import { newBuildAdvice } from '@/lib/builds'
import { useCan } from '@/lib/store'
import type { ServerSummary } from '@/lib/types'
import { cn } from '@/lib/utils'

/**
 * Says that Steam has a newer s&box server build than the one this server runs, and what to do about it.
 * `action` adds the Restart button where restarting is what updates the server.
 */
export function NewBuild({ server, action = false, className }: { server: ServerSummary; action?: boolean; className?: string }) {
  const canControl = useCan('control.server')
  const { busy, run } = useAction()
  const advice = newBuildAdvice(server)
  if (!advice) return null
  const restartUpdates = server.updateOnStart && (server.state === 'running' || server.state === 'starting')

  return (
    <div role="status" className={cn('flex items-center gap-2.5 rounded-xl border border-warning/30 bg-warning/10 text-warning', action ? 'px-4 py-2.5 text-[13px]' : 'px-3 py-2 text-xs', className)}>
      <CircleArrowUpIcon className={cn('shrink-0', action ? 'size-4' : 'size-3.5')} />
      <p className="min-w-0 flex-1 leading-relaxed">
        <span className="font-semibold">A new s&box server build is out.</span> {advice}
      </p>
      {action && restartUpdates && canControl && (
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => void run(() => api('POST', `/api/servers/${server.id}/restart`))}>
          <RotateCwIcon data-icon="inline-start" />
          Restart now
        </Button>
      )}
    </div>
  )
}
