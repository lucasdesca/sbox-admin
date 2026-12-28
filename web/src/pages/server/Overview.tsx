import { lazy, Suspense, useState } from 'react'
import { Link } from 'react-router-dom'
import { ActivityIcon, CheckIcon, CopyIcon, CpuIcon, MemoryStickIcon, TimerIcon } from 'lucide-react'
import { PageHeader } from '@/components/layout/Shell'
import { DetailList, Section } from '@/components/layout/Section'
import { Notice } from '@/components/layout/States'
import { Sparkline } from '@/components/metrics/Sparkline'
import { StatTile } from '@/components/metrics/StatTile'
import { NewBuild } from '@/components/server/NewBuild'
import { ServerControls } from '@/components/server/ServerControls'
import { ServerProgress } from '@/components/server/ServerProgress'
import { StatusBadge } from '@/components/server/StatusBadge'
import { Button } from '@/components/ui/button'
import { useNow } from '@/hooks/use-now'
import { STATE_LABEL, formatBytes, formatClock, formatDateTime, formatDuration } from '@/lib/format'
import { useStore } from '@/lib/store'
import { useServer } from './use-server'

const PerfChart = lazy(() => import('@/components/metrics/PerfChart'))

function CommandLine({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <Section
      title="Command line"
      description="What the panel runs to start this server. The token and the values of the launch arguments are hidden."
      // The clipboard only exists on HTTPS and localhost.
      aside={
        navigator.clipboard && (
          <Button variant="outline" size="sm" onClick={() => void copy()}>
            {copied ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        )
      }
    >
      <pre className="rounded-lg border bg-black/30 p-4 font-mono text-xs leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap text-[#dbe6ff]">{text}</pre>
    </Section>
  )
}

export default function Overview() {
  const { server, config } = useServer()
  const metrics = useStore((s) => s.metrics)
  const now = useNow()
  const sample = metrics.at(-1)?.servers[server.id]
  const exit = server.lastExit
  const memory = sample ? formatBytes(sample.rss).split(' ') : null
  const skipped = server.nextScheduled != null && server.skipScheduled === server.nextScheduled
  const buildNote = !server.latestBuild ? '' : server.build === server.latestBuild ? ' · latest' : ` · ${server.latestBuild} is out`

  return (
    <>
      <PageHeader
        eyebrow={`${server.game} · port ${server.port}`}
        title={
          <span className="flex items-center gap-3.5">
            <span className="truncate">{server.name}</span>
            <StatusBadge state={server.state} className="shrink-0 tracking-normal" />
          </span>
        }
      >
        <ServerControls server={server} full />
      </PageHeader>

      <div className="space-y-4">
        <ServerProgress server={server} />
        {server.autoRestartPaused && <Notice tone="danger">Crashed 5 times in 10 minutes: auto-restart is paused. Check the console, then start the server by hand.</Notice>}
        {server.missingArgs.length > 0 && (
          <Notice tone="warning">
            Missing: {server.missingArgs.join(', ')}. The server cannot start yet.{' '}
            <Link to={`/server/${server.id}/settings`} state={{ toMissing: true }} className="font-medium text-white underline underline-offset-3">
              Add it in Settings
            </Link>
          </Notice>
        )}
        {!server.installed && server.state === 'stopped' && <Notice>Not installed yet: Start downloads the s&box server (about 10 GB), then launches it.</Notice>}
        <NewBuild server={server} action />

        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <StatTile
            label="Status"
            icon={ActivityIcon}
            value={STATE_LABEL[server.state]}
            detail={server.pid ? `Process ${server.pid}` : exit ? `Last exit code ${exit.code ?? '–'}` : 'Never started'}
          />
          <StatTile
            label="Uptime"
            icon={TimerIcon}
            value={server.startedAt ? formatDuration(now - server.startedAt) : '–'}
            detail={server.readyAt ? `Ready since ${formatClock(server.readyAt)}` : server.startedAt ? 'Starting…' : ''}
          />
          <StatTile label="CPU" icon={CpuIcon} value={sample ? sample.cpu.toFixed(0) : '–'} unit={sample ? '%' : ''} detail="of one core">
            <Sparkline values={metrics.map((m) => m.servers[server.id]?.cpu ?? null)} />
          </StatTile>
          <StatTile label="Memory" icon={MemoryStickIcon} value={memory ? memory[0] : '–'} unit={memory ? memory[1] : ''} detail="used by the process">
            <Sparkline values={metrics.map((m) => m.servers[server.id]?.rss ?? null)} color="var(--chart-memory)" />
          </StatTile>
        </div>

        <Suspense fallback={<div className="surface h-[408px]" />}>
          <PerfChart server={server} />
        </Suspense>

        <div className="grid items-start gap-4 xl:grid-cols-2">
          <Section title="Details">
            <DetailList
              rows={[
                { label: 'Game', value: <span className="font-mono text-[13px]">{config.map ? `${config.game} · ${config.map}` : config.game}</span> },
                { label: 'Name in the server list', value: config.hostname || '–' },
                { label: 'Ports (UDP)', value: <span className="tabular">{`${config.port} game · ${config.queryPort} query`}</span> },
                { label: 's&box server build', value: server.build ? <span className="tabular">{`${server.build}${buildNote}`}</span> : '–' },
                {
                  label: 'Last exit',
                  value: exit ? `${formatDateTime(exit.at)} · code ${exit.code ?? '–'}${exit.signal ? ` · ${exit.signal}` : ''}${exit.error ? ` · ${exit.error}` : ''}` : '–',
                },
                { label: 'Crashes, last 10 minutes', value: String(server.crashCount) },
                { label: 'Next scheduled restart', value: server.nextScheduled ? `${formatDateTime(server.nextScheduled)}${skipped ? ' (will be skipped)' : ''}` : 'None' },
                { label: 'Starts with the machine', value: server.autostart ? 'Yes' : 'No' },
                { label: 'Install folder', value: <span className="font-mono text-xs [overflow-wrap:anywhere]">{config.installDir}</span> },
              ]}
            />
          </Section>
          <CommandLine text={config.commandPreview} />
        </div>
      </div>
    </>
  )
}
