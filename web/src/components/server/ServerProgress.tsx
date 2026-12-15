import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Progress } from '@/components/ui/progress'
import { useNow } from '@/hooks/use-now'
import { formatDuration, updateDetail, updatePercent } from '@/lib/format'
import { useCan } from '@/lib/store'
import type { ServerSummary } from '@/lib/types'

function Panel({ title, detail, value, percent, note }: { title: string; detail: string; value: number | null; percent: string; note: ReactNode }) {
  return (
    <div className="surface px-6 py-5" role="status">
      <div className="mb-3 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">{title}</p>
          {detail && <p className="tabular mt-0.5 text-xs text-muted-foreground">{detail}</p>}
        </div>
        {percent && <p className="tabular text-sm font-semibold text-white">{percent}</p>}
      </div>
      <Progress value={value} aria-label={title} />
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{note}</p>
    </div>
  )
}

/**
 * What the server is busy with while it installs, updates or starts, so a long wait never looks stuck:
 * the step, its progress when known, the time spent and where the full output is.
 */
export function ServerProgress({ server }: { server: ServerSummary }) {
  const now = useNow()
  const canView = useCan('console.view')
  const consoleLink = (
    <Link to={`/server/${server.id}/console`} className="text-white underline-offset-4 hover:underline">
      console
    </Link>
  )

  if (server.update) {
    const { update } = server
    return (
      <Panel
        title={update.step}
        detail={updateDetail(update)}
        value={update.percent}
        percent={updatePercent(update)}
        note={
          <>
            Running for {formatDuration(now - update.since)}.{' '}
            {server.installed ? '' : 'The first install downloads about 10 GB and can take a while. '}
            {canView && <>Every line steamcmd prints is in the {consoleLink}.</>}
          </>
        }
      />
    )
  }

  if (server.state === 'starting' && server.startedAt) {
    return (
      <Panel
        title="Starting the server"
        detail="Waiting for the server to say it is ready"
        value={null}
        percent=""
        note={
          <>
            Running for {formatDuration(now - server.startedAt)}. Loading the game and its packages can take a few minutes, longer the first time.{' '}
            {canView && <>What the server prints is in the {consoleLink}.</>}
          </>
        }
      />
    )
  }

  return null
}
