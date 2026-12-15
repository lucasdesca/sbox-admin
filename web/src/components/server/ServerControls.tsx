import { useState } from 'react'
import { DownloadIcon, PlayIcon, RotateCwIcon, SkullIcon, SquareIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { useCan } from '@/lib/store'
import type { ServerSummary } from '@/lib/types'
import { cn } from '@/lib/utils'

type Action = 'start' | 'restart' | 'stop' | 'kill' | 'update'

/**
 * The buttons that make sense for the server's state: Start when it is off, Restart and Stop when it runs,
 * Cancel during an update. `full` adds the rarer ones (Update, Kill) and is used on the server's own page.
 * Nothing is shown to users who may not control servers.
 */
export function ServerControls({ server, full = false, className }: { server: ServerSummary; full?: boolean; className?: string }) {
  const allowed = useCan('control.server')
  const [busy, setBusy] = useState<Action | null>(null)
  if (!allowed) return null

  const send = (action: Action) => api('POST', `/api/servers/${server.id}/${action}`)
  const run = async (action: Action) => {
    setBusy(action)
    try {
      await send(action)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const { state } = server
  const off = state === 'stopped' || state === 'crashed'
  const size = full ? 'lg' : 'default'
  const grow = full ? undefined : 'flex-1'
  return (
    <div className={cn('flex items-center gap-2', full && 'gap-2.5', className)}>
      {off && (
        <>
          {full && (
            <Button variant="secondary" size={size} disabled={busy !== null} onClick={() => run('update')}>
              <DownloadIcon data-icon="inline-start" />
              Update
            </Button>
          )}
          <Button size={size} className={grow} disabled={busy !== null} onClick={() => run('start')}>
            <PlayIcon data-icon="inline-start" className="fill-current" />
            Start
          </Button>
        </>
      )}
      {(state === 'running' || state === 'starting') && (
        <>
          <Button variant="secondary" size={size} className={grow} disabled={busy !== null} onClick={() => run('restart')}>
            <RotateCwIcon data-icon="inline-start" />
            Restart
          </Button>
          <Button variant="destructive" size={size} className={grow} disabled={busy !== null} onClick={() => run('stop')}>
            <SquareIcon data-icon="inline-start" className="fill-current" />
            Stop
          </Button>
        </>
      )}
      {state === 'updating' && (
        <Button variant="destructive" size={size} className={grow} disabled={busy !== null} onClick={() => run('kill')}>
          <XIcon data-icon="inline-start" />
          Cancel update
        </Button>
      )}
      {state === 'stopping' && (
        <Button variant="secondary" size={size} className={grow} disabled>
          Stopping…
        </Button>
      )}
      {full && (state === 'running' || state === 'starting' || state === 'stopping') && (
        <ConfirmDialog
          trigger={
            <Button variant="ghost" size={size}>
              <SkullIcon data-icon="inline-start" />
              Kill
            </Button>
          }
          title={`Kill ${server.name}?`}
          description="The process is ended at once, without the clean shutdown: players are dropped and unsaved data is lost. Use it only when Stop does not work."
          confirmLabel="Kill the server"
          destructive
          onConfirm={() => send('kill')}
        />
      )}
    </div>
  )
}
