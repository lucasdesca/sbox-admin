import type { ReactNode } from 'react'
import { Link, Outlet, useParams } from 'react-router-dom'
import { ServerOffIcon } from 'lucide-react'
import { PageHeader } from '@/components/layout/Shell'
import { EmptyState, LoadError, PageSkeleton } from '@/components/layout/States'
import { StatusBadge } from '@/components/server/StatusBadge'
import { Button } from '@/components/ui/button'
import { useLoad } from '@/hooks/use-load'
import { useStore } from '@/lib/store'
import type { ServerDetails, ServerSummary } from '@/lib/types'
import { useServer, type ServerContext } from './use-server'

/** Top of a server's sub-page: the server's name and state above the page's title. */
export function ServerHeader({ title, children }: { title: string; children?: ReactNode }) {
  const { server } = useServer()
  return (
    <PageHeader
      eyebrow={
        <span className="flex items-center gap-2.5">
          {server.name}
          <StatusBadge state={server.state} className="tracking-normal normal-case" />
        </span>
      }
      title={title}
    >
      {children}
    </PageHeader>
  )
}

/** Loads the server's definition and hands it, with the live state, to the page. */
function ServerPages({ server }: { server: ServerSummary }) {
  const { data, error, reload } = useLoad<ServerDetails>(`/api/servers/${encodeURIComponent(server.id)}`)
  if (error) {
    return (
      <>
        <PageHeader title={server.name} />
        <LoadError message={error} onRetry={() => void reload()} />
      </>
    )
  }
  if (!data) return <PageSkeleton header />
  return <Outlet context={{ server, config: data.config, reload } satisfies ServerContext} />
}

/** Every page of one server. The address may name a server that does not exist (deleted, mistyped). */
export default function ServerLayout() {
  const { id = '' } = useParams()
  const server = useStore((s) => s.servers.find((x) => x.id === id))
  if (server) return <ServerPages server={server} />
  return (
    <>
      <PageHeader title="Server not found" />
      <div className="surface">
        <EmptyState icon={ServerOffIcon} title="This server does not exist">
          <p>It may have been deleted.</p>
          <Button variant="secondary" className="mt-5" nativeButton={false} render={<Link to="/" />}>
            All servers
          </Button>
        </EmptyState>
      </div>
    </>
  )
}
