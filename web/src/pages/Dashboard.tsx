import { lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import { CpuIcon, HardDriveIcon, MemoryStickIcon, PlusIcon, ServerIcon, TerminalIcon, TriangleAlertIcon } from 'lucide-react'
import { LogoMark } from '@/components/brand/Logo'
import { PageHeader } from '@/components/layout/Shell'
import { Notice } from '@/components/layout/States'
import { Sparkline } from '@/components/metrics/Sparkline'
import { Meter, StatTile } from '@/components/metrics/StatTile'
import { AddServerDialog } from '@/components/server/AddServerDialog'
import { NewBuild } from '@/components/server/NewBuild'
import { ServerControls } from '@/components/server/ServerControls'
import { StatusBadge } from '@/components/server/StatusBadge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { useNow } from '@/hooks/use-now'
import { formatBytes, formatDateTime, formatDuration, updateDetail, updatePercent } from '@/lib/format'
import { useCan, useStore } from '@/lib/store'
import type { ServerSummary } from '@/lib/types'

// The chart library is the heaviest part of the panel: it loads on its own, after the page.
const PerfChart = lazy(() => import('@/components/metrics/PerfChart'))

function HostTiles() {
  const servers = useStore((s) => s.servers)
  const metrics = useStore((s) => s.metrics)
  const host = useStore((s) => s.host)
  const nextReboot = useStore((s) => s.nextMachineReboot)
  const now = useNow(30_000)
  const last = metrics.at(-1)
  const online = servers.filter((s) => s.state === 'running').length
  const memPercent = last ? (last.host.memUsed / last.host.memTotal) * 100 : 0
  const diskPercent = host?.disk ? (host.disk.used / host.disk.total) * 100 : 0

  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      <StatTile
        label="Servers online"
        icon={ServerIcon}
        value={online}
        unit={`/ ${servers.length}`}
        detail={nextReboot ? `Machine reboot ${formatDateTime(nextReboot)}` : host ? `Machine up ${formatDuration(host.uptime * 1000 + (now - host.now))}` : ''}
      >
        <div className="flex gap-1.5">
          {servers.map((s) => (
            <span key={s.id} title={s.name} className={`h-1.5 flex-1 rounded-full ${s.state === 'running' ? 'bg-success' : s.state === 'crashed' ? 'bg-destructive' : 'bg-white/12'}`} />
          ))}
        </div>
      </StatTile>
      <StatTile label="CPU" icon={CpuIcon} value={last ? last.host.cpu.toFixed(1) : '–'} unit="%" detail={host ? `${host.cpus} cores` : ''}>
        <Sparkline values={metrics.map((m) => m.host.cpu)} />
      </StatTile>
      <StatTile label="Memory" icon={MemoryStickIcon} value={last ? formatBytes(last.host.memUsed).split(' ')[0] : '–'} unit={last ? formatBytes(last.host.memUsed).split(' ')[1] : ''} detail={last ? `${memPercent.toFixed(0)}% of ${formatBytes(last.host.memTotal)}` : ''}>
        <Meter percent={memPercent} />
      </StatTile>
      <StatTile label="Disk" icon={HardDriveIcon} value={host?.disk ? formatBytes(host.disk.used).split(' ')[0] : '–'} unit={host?.disk ? formatBytes(host.disk.used).split(' ')[1] : ''} detail={host?.disk ? `${diskPercent.toFixed(0)}% of ${formatBytes(host.disk.total)}` : ''}>
        <Meter percent={diskPercent} />
      </StatTile>
    </div>
  )
}

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="eyebrow">{label}</p>
      <p className="tabular mt-1.5 text-[15px] font-semibold text-white">{children}</p>
    </div>
  )
}

function ServerCard({ server }: { server: ServerSummary }) {
  const metrics = useStore((s) => s.metrics)
  const canConsole = useCan('console.view')
  const now = useNow()
  const sample = metrics.at(-1)?.servers[server.id]

  return (
    <article className="surface flex flex-col p-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <Link to={`/server/${server.id}`} className="block truncate text-base font-semibold text-white outline-none hover:text-brand-bright focus-visible:underline">
            {server.name}
          </Link>
          <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
            {server.game} · :{server.port}
          </p>
        </div>
        <StatusBadge state={server.state} />
      </div>

      {server.update ? (
        <div className="my-5">
          <p className="tabular mb-2 flex justify-between gap-3 text-xs text-muted-foreground">
            <span className="truncate">{[server.update.step, updateDetail(server.update)].filter(Boolean).join(' · ')}</span>
            <span className="text-white">{updatePercent(server.update)}</span>
          </p>
          <Progress value={server.update.percent} />
        </div>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-4 gap-3">
            <Figure label="Players">{server.state === 'running' ? server.players : '–'}</Figure>
            <Figure label="Uptime">{server.startedAt ? formatDuration(now - server.startedAt) : '–'}</Figure>
            <Figure label="CPU">{sample ? `${sample.cpu.toFixed(0)}%` : '–'}</Figure>
            <Figure label="Memory">{sample ? formatBytes(sample.rss) : '–'}</Figure>
          </div>
          <Sparkline values={metrics.map((m) => m.servers[server.id]?.cpu ?? null)} className="mt-3 h-12" />
        </>
      )}

      {server.autoRestartPaused && (
        <p className="mt-3 flex items-center gap-2 rounded-lg bg-destructive/30 px-3 py-2 text-xs text-danger">
          <TriangleAlertIcon className="size-3.5 shrink-0" />
          Crashed 5 times in 10 minutes: auto-restart is paused.
        </p>
      )}
      <NewBuild server={server} className="mt-3" />

      <div className="mt-4 flex items-center gap-2 border-t pt-4">
        <ServerControls server={server} className="flex-1" />
        {canConsole && (
          <Button variant="ghost" nativeButton={false} render={<Link to={`/server/${server.id}/console`} />}>
            <TerminalIcon data-icon="inline-start" />
            Console
          </Button>
        )}
      </div>
    </article>
  )
}

function NoServer({ canAdd }: { canAdd: boolean }) {
  return (
    <div className="grid place-items-center rounded-xl border border-dashed bg-card px-6 py-16 text-center">
      <LogoMark className="size-14 opacity-90" />
      <h2 className="mt-5 text-lg font-semibold text-white">No server yet</h2>
      <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
        {canAdd ? 'Add one: sboxAdmin downloads the s&box server, starts it and keeps it running.' : 'Ask the panel owner to add a server.'}
      </p>
      {canAdd && (
        <AddServerDialog>
          <Button size="lg" className="mt-6">
            <PlusIcon data-icon="inline-start" />
            Add your first server
          </Button>
        </AddServerDialog>
      )}
    </div>
  )
}

export function Dashboard() {
  const servers = useStore((s) => s.servers)
  const host = useStore((s) => s.host)
  const steamcmd = useStore((s) => s.steamcmd)
  const canAdd = useCan('servers.manage')

  return (
    <>
      <PageHeader eyebrow={host?.hostname} title="All servers">
        {canAdd && (
          <AddServerDialog>
            <Button size="lg">
              <PlusIcon data-icon="inline-start" />
              Add server
            </Button>
          </AddServerDialog>
        )}
      </PageHeader>

      <div className="space-y-4">
        {!steamcmd && (
          <Notice tone="danger">steamcmd is missing: servers cannot be installed or updated. Run the installer again.</Notice>
        )}
        <HostTiles />
        <Suspense fallback={<div className="surface h-[408px]" />}>
          <PerfChart />
        </Suspense>
        {servers.length ? (
          <div className="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
            {servers.map((s) => (
              <ServerCard key={s.id} server={s} />
            ))}
          </div>
        ) : (
          <NoServer canAdd={canAdd} />
        )}
      </div>
    </>
  )
}
