import { DownloadIcon, FileTextIcon } from 'lucide-react'
import { Section } from '@/components/layout/Section'
import { EmptyState, LoadError, PageSkeleton } from '@/components/layout/States'
import { Button } from '@/components/ui/button'
import { useLoad } from '@/hooks/use-load'
import { formatDay } from '@/lib/format'
import { ServerHeader } from './ServerLayout'
import { useServer } from './use-server'

/** Log files are named after the UTC day they cover. */
const dayLabel = (day: string) => formatDay(`${day}T00:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

export default function Logs() {
  const { server } = useServer()
  const { data, error, reload } = useLoad<string[]>(`/api/servers/${server.id}/logs`)
  const days = data ? [...data].sort().reverse() : null

  return (
    <>
      <ServerHeader title="Logs" />
      {error ? (
        <LoadError message={error} onRetry={() => void reload()} />
      ) : !days ? (
        <PageSkeleton />
      ) : (
        <Section title="Console logs" description="Everything the server printed, one file per day (UTC), kept 14 days.">
          {days.length ? (
            <ul className="divide-y divide-white/8">
              {days.map((day) => (
                <li key={day} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/10 text-white">
                    <FileTextIcon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-white">{dayLabel(day)}</p>
                    <p className="mt-0.5 font-mono text-xs text-muted-foreground">{day}.log</p>
                  </div>
                  <Button variant="outline" size="sm" nativeButton={false} render={<a href={`/api/servers/${server.id}/logs/${day}`} download />}>
                    <DownloadIcon data-icon="inline-start" />
                    Download
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={FileTextIcon} title="No log yet">
              The first file appears when the server starts.
            </EmptyState>
          )}
        </Section>
      )}
    </>
  )
}
