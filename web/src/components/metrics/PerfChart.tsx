import { useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatAxisTime, formatBytes, formatPointTime } from '@/lib/format'
import { DAY, RANGES, axisTicks, useHistory, withGaps } from '@/lib/history'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { RangeSelect } from './RangeSelect'

/** What happened to servers, drawn on the timeline so a spike can be tied to its cause. */
const MARKERS: Record<string, { label: string; color: string }> = {
  'server.crash': { label: 'Crash', color: 'var(--danger)' },
  'server.start': { label: 'Start', color: 'var(--success)' },
  'server.restart': { label: 'Restart', color: 'var(--gold)' },
  'server.stop': { label: 'Stop', color: 'var(--muted-foreground)' },
  'server.kill': { label: 'Kill', color: 'var(--danger)' },
}

interface Point {
  t: number
  /** Percent. Null while the server was not running. */
  cpu: number | null
  /** The highest CPU of the point's period, when the point is an average from the history. */
  cpuPeak: number | null
  /** Percent of the machine's memory for the host, bytes for one server. */
  memory: number | null
}

const AXIS_TICK = { fill: 'var(--faint)', fontSize: 11 }
const FRACTIONS = [0, 0.25, 0.5, 0.75, 1]

/** The smallest round ceiling that leaves some air above the peak. */
function ceiling(peak: number, steps: number[]): number {
  return steps.find((s) => s >= peak * 1.1) ?? Math.ceil((peak * 1.1) / steps[steps.length - 1]) * steps[steps.length - 1]
}
const CPU_STEPS = [10, 20, 40, 100, 200, 400, 800, 1600, 3200]
const MEMORY_STEPS = Array.from({ length: 12 }, (_, i) => 64 * 1024 * 1024 * 2 ** i)

function Readout({ color, label, value, children }: { color: string; label: string; value: string; children: string }) {
  return (
    <div className="flex items-baseline gap-2.5">
      <span className="size-2 translate-y-[-1px] rounded-full" style={{ background: color }} />
      <span className="text-[13px] font-medium text-white">{label}</span>
      <span className="tabular text-[15px] font-semibold text-white">{value}</span>
      <span className="tabular text-xs text-muted-foreground">{children}</span>
    </div>
  )
}

function ChartTooltip({ active, payload, memory, span }: { active?: boolean; payload?: { payload: Point }[]; memory: (v: number) => string; span: number }) {
  const point = active ? payload?.[0]?.payload : null
  if (!point || point.cpu == null || point.memory == null) return null
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-xl">
      <p className="tabular mb-1.5 font-medium text-muted-foreground">{formatPointTime(point.t, span)}</p>
      <p className="tabular flex items-center gap-2 text-white">
        <span className="size-1.5 rounded-full bg-chart-cpu" /> CPU <span className="ml-auto pl-4 font-semibold">{point.cpu.toFixed(1)}%</span>
      </p>
      <p className="tabular mt-1 flex items-center gap-2 text-white">
        <span className="size-1.5 rounded-full bg-chart-memory" /> Memory <span className="ml-auto pl-4 font-semibold">{memory(point.memory)}</span>
      </p>
    </div>
  )
}

/**
 * CPU and memory over time, with server events marked on the timeline.
 * Without `server` it shows the machine (both as percentages); with one, that server's process
 * (CPU as a percentage of one core, memory in bytes on its own axis).
 */
export default function PerfChart({ server }: { server?: { id: string; name: string } }) {
  const lastHost = useStore((s) => s.metrics.at(-1)?.host)
  const live = useStore((s) => s.live)
  const [range, setRange] = useState(RANGES[1])
  const { samples, marks, start, end, gapMs } = useHistory(range)
  const serverId = server?.id
  const serverName = server?.name

  const data = useMemo<Point[]>(
    () =>
      withGaps<Point>(
        samples.map((m) => {
          if (!serverId) return { t: m.t, cpu: m.host.cpu, cpuPeak: m.host.cpuMax ?? m.host.cpu, memory: (m.host.memUsed / m.host.memTotal) * 100 }
          const s = m.servers[serverId]
          return { t: m.t, cpu: s?.cpu ?? null, cpuPeak: s?.cpuMax ?? s?.cpu ?? null, memory: s?.rss ?? null }
        }),
        gapMs,
        (t) => ({ t, cpu: null, cpuPeak: null, memory: null }),
      ),
    [samples, gapMs, serverId],
  )
  const markers = useMemo(
    () =>
      marks
        // Over days, every start and stop would hide the curve: only crashes are marked.
        .filter((a) => range.ms <= DAY || a.action === 'server.crash')
        .filter((a) => !serverName || a.detail === serverName || a.detail.startsWith(`${serverName} (`))
        .map((a) => ({ t: Date.parse(a.at), marker: MARKERS[a.action], detail: a.detail }))
        .filter((m) => m.marker),
    [marks, range, serverName],
  )
  const kinds = [...new Map(markers.map((m) => [m.marker.label, m.marker])).values()]

  const stats = (key: 'cpu' | 'memory', peakKey: 'cpuPeak' | 'memory') => {
    const values = data.map((d) => d[key]).filter((v): v is number => v != null)
    const peaks = data.map((d) => d[peakKey]).filter((v): v is number => v != null)
    return values.length ? { last: values[values.length - 1], avg: values.reduce((a, b) => a + b, 0) / values.length, peak: Math.max(...peaks) } : null
  }
  const cpu = stats('cpu', 'cpuPeak')
  const memory = stats('memory', 'memory')

  const cpuMax = server ? ceiling(cpu?.peak ?? 0, CPU_STEPS) : 100
  const memoryMax = server ? ceiling(memory?.peak ?? 0, MEMORY_STEPS) : 100
  const formatMemory = (v: number) => (server ? formatBytes(v) : `${v.toFixed(1)}%`)
  const ticks = axisTicks(start, end)
  const enough = data.filter((d) => d.cpu != null).length >= 2

  return (
    <section className="surface">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3 px-6 pt-5">
        <div className="mr-auto">
          <p className="eyebrow">{server ? 'Server process' : 'Host'}</p>
          <h2 className="mt-1 text-lg font-semibold text-white">Performance</h2>
        </div>
        <span className={cn('flex items-center gap-2 text-xs font-medium', live ? 'text-success' : 'text-warning')}>
          <span className={cn('size-1.5 rounded-full bg-current', live && 'animate-pulse-dot')} />
          {live ? 'Live' : 'Reconnecting…'}
        </span>
        <RangeSelect ranges={RANGES} value={range} onChange={setRange} />
      </header>

      <div className="flex flex-wrap items-center gap-x-10 gap-y-2 px-6 pt-4">
        <Readout color="var(--chart-cpu)" label="CPU" value={cpu ? `${cpu.last.toFixed(1)}%` : '–'}>
          {cpu ? `avg ${cpu.avg.toFixed(1)}% · peak ${cpu.peak.toFixed(1)}%${server ? ' of one core' : ''}` : ''}
        </Readout>
        <Readout color="var(--chart-memory)" label="Memory" value={memory ? formatMemory(memory.last) : '–'}>
          {server ? (memory ? `peak ${formatBytes(memory.peak)}` : '') : lastHost ? `${formatBytes(lastHost.memUsed)} of ${formatBytes(lastHost.memTotal)}` : ''}
        </Readout>
        {enough && kinds.length > 0 && (
          <div className="ml-auto flex items-center gap-4 text-xs text-muted-foreground">
            {kinds.map((k) => (
              <span key={k.label} className="flex items-center gap-1.5">
                <span className="h-3 w-0 border-l-2 border-dashed" style={{ borderColor: k.color }} />
                {k.label}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="h-[264px] px-3 pt-4 pb-3">
        {!enough ? (
          <div className="grid h-full place-items-center text-sm text-muted-foreground">
            {server && data.length >= 2 ? 'The server did not run in this period.' : 'Collecting the first samples…'}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: server ? 0 : 14, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="perf-cpu" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--chart-cpu)" stopOpacity="0.38" />
                  <stop offset="1" stopColor="var(--chart-cpu)" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="perf-memory" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--chart-memory)" stopOpacity="0.1" />
                  <stop offset="1" stopColor="var(--chart-memory)" stopOpacity="0" />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="rgb(255 255 255 / 0.09)" />
              <XAxis
                dataKey="t"
                type="number"
                scale="time"
                domain={[start, end]}
                ticks={ticks}
                tickFormatter={(t: number) => formatAxisTime(t, end - start)}
                tick={AXIS_TICK}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
              />
              <YAxis
                yAxisId="cpu"
                domain={[0, cpuMax]}
                ticks={FRACTIONS.map((f) => f * cpuMax)}
                tickFormatter={(v: number) => `${v}%`}
                tick={AXIS_TICK}
                tickLine={false}
                axisLine={false}
                width={44}
              />
              {/* One server: memory is in bytes, so it gets its own scale on the right. The host shares the percent scale. */}
              <YAxis
                yAxisId="memory"
                orientation="right"
                hide={!server}
                domain={[0, memoryMax]}
                ticks={FRACTIONS.map((f) => f * memoryMax)}
                tickFormatter={(v: number) => formatBytes(v)}
                tick={AXIS_TICK}
                tickLine={false}
                axisLine={false}
                width={62}
              />
              <Tooltip content={<ChartTooltip memory={formatMemory} span={end - start} />} cursor={{ stroke: 'rgb(255 255 255 / 0.25)', strokeWidth: 1 }} isAnimationActive={false} />
              {markers.map((m) => (
                <ReferenceLine key={`${m.t}-${m.marker.label}-${m.detail}`} yAxisId="cpu" x={m.t} stroke={m.marker.color} strokeDasharray="3 4" strokeWidth={1.5} />
              ))}
              <Area yAxisId="memory" dataKey="memory" type="monotone" stroke="var(--chart-memory)" strokeOpacity={0.85} strokeWidth={1.75} fill="url(#perf-memory)" isAnimationActive={false} dot={false} activeDot={{ r: 3, strokeWidth: 0 }} />
              <Area yAxisId="cpu" dataKey="cpu" type="monotone" stroke="var(--chart-cpu)" strokeWidth={2} fill="url(#perf-cpu)" isAnimationActive={false} dot={false} activeDot={{ r: 3, strokeWidth: 0 }} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  )
}
