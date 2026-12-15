import { useMemo } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatAxisTime, formatPointTime } from '@/lib/format'
import { axisTicks, useHistory, withGaps, type Range } from '@/lib/history'

interface Point {
  t: number
  /** Null while the server was not running. */
  players: number | null
}

const AXIS_TICK = { fill: 'var(--faint)', fontSize: 11 }

function ChartTooltip({ active, payload, span }: { active?: boolean; payload?: { payload: Point }[]; span: number }) {
  const point = active ? payload?.[0]?.payload : null
  if (!point || point.players == null) return null
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-xl">
      <p className="tabular mb-1.5 font-medium text-muted-foreground">{formatPointTime(point.t, span)}</p>
      <p className="tabular flex items-center gap-2 text-white">
        <span className="size-1.5 rounded-full bg-chart-cpu" /> Players <span className="ml-auto pl-4 font-semibold">{point.players}</span>
      </p>
    </div>
  )
}

/** How many players a server had over a period. A point of the history counts the most seen in its minutes. */
export default function PlayersChart({ serverId, range }: { serverId: string; range: Range }) {
  const { samples, start, end, gapMs } = useHistory(range)
  const data = useMemo(
    () =>
      withGaps<Point>(
        samples.map((m) => ({ t: m.t, players: m.servers[serverId]?.players ?? null })),
        gapMs,
        (t) => ({ t, players: null }),
      ),
    [samples, gapMs, serverId],
  )
  const counts = data.map((d) => d.players).filter((v): v is number => v != null)
  // A scale in whole players, with a little air above the peak.
  const top = Math.max(4, Math.ceil((Math.max(0, ...counts) * 1.1) / 4) * 4)
  const ticks = axisTicks(start, end)

  return (
    <section className="surface">
      <header className="px-6 pt-5">
        <h2 className="text-base font-semibold text-white">Players online</h2>
        <p className="mt-1 text-[13px] text-muted-foreground">Over the last {range.label}.</p>
      </header>
      <div className="h-[232px] px-3 pt-4 pb-3">
        {counts.length < 2 ? (
          <div className="grid h-full place-items-center text-sm text-muted-foreground">{data.length >= 2 ? 'The server did not run in this period.' : 'Collecting the first samples…'}</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 14, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="players-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--chart-cpu)" stopOpacity="0.38" />
                  <stop offset="1" stopColor="var(--chart-cpu)" stopOpacity="0" />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="rgb(255 255 255 / 0.09)" />
              <XAxis dataKey="t" type="number" scale="time" domain={[start, end]} ticks={ticks} tickFormatter={(t: number) => formatAxisTime(t, end - start)} tick={AXIS_TICK} tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis domain={[0, top]} ticks={[0, top / 4, top / 2, (top * 3) / 4, top]} tick={AXIS_TICK} tickLine={false} axisLine={false} width={44} />
              <Tooltip content={<ChartTooltip span={end - start} />} cursor={{ stroke: 'rgb(255 255 255 / 0.25)', strokeWidth: 1 }} isAnimationActive={false} />
              <Area dataKey="players" type="stepAfter" stroke="var(--chart-cpu)" strokeWidth={2} fill="url(#players-fill)" isAnimationActive={false} dot={false} activeDot={{ r: 3, strokeWidth: 0 }} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  )
}
