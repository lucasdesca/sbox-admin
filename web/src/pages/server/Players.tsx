import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ClockIcon, TrendingUpIcon, UserCheckIcon, UsersIcon } from 'lucide-react'
import { Section } from '@/components/layout/Section'
import { EmptyState, LoadError, PageSkeleton } from '@/components/layout/States'
import { RangeSelect } from '@/components/metrics/RangeSelect'
import { SessionEnds } from '@/components/metrics/SessionEnds'
import { StatTile } from '@/components/metrics/StatTile'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useLoad } from '@/hooks/use-load'
import { useNow } from '@/hooks/use-now'
import { formatClock, formatDay, formatDuration } from '@/lib/format'
import { LONG_RANGES } from '@/lib/history'
import { SESSION_ENDS, steamProfile } from '@/lib/players'
import type { PlayersReport } from '@/lib/types'
import { ServerHeader } from './ServerLayout'
import { useServer } from './use-server'

const PlayersChart = lazy(() => import('@/components/metrics/PlayersChart'))

const END = Object.fromEntries(SESSION_ENDS.map((e) => [e.key, e]))

function SteamId({ id }: { id: string }) {
  return (
    <a href={steamProfile(id)} target="_blank" rel="noreferrer" className="tabular font-mono text-xs text-muted-foreground outline-none hover:text-white hover:underline focus-visible:underline">
      {id}
    </a>
  )
}

function Online({ players }: { players: PlayersReport['online'] }) {
  const now = useNow()
  return (
    <Section title="Online now">
      {players.length ? (
        <ul className="divide-y divide-white/8">
          {players.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <span className="size-2 shrink-0 rounded-full bg-success" />
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-white">{p.name}</span>
              <SteamId id={p.id} />
              <span className="tabular w-16 text-right text-xs text-muted-foreground">{formatDuration(now - p.from)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-muted-foreground">Nobody is on the server.</p>
      )}
    </Section>
  )
}

function Refusals({ refusals }: { refusals: PlayersReport['stats']['refusals'] }) {
  const most = Math.max(1, ...refusals.map((r) => r.count))
  return (
    <Section title="Refused at connection" description="Players the server turned away, with the reason it gave.">
      {refusals.length ? (
        <ul className="space-y-3.5">
          {refusals.map((r) => (
            <li key={r.reason}>
              <div className="flex items-baseline gap-4">
                <span className="min-w-0 flex-1 text-[13.5px] break-words text-white">{r.reason}</span>
                <span className="tabular text-[13.5px] font-semibold text-white">{r.count}</span>
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-white/10">
                <div className="h-full rounded-full bg-chart-cpu" style={{ width: `${(r.count / most) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-muted-foreground">Nobody was refused in this period.</p>
      )}
    </Section>
  )
}

function Sessions({ sessions }: { sessions: PlayersReport['sessions'] }) {
  return (
    <section className="surface overflow-hidden">
      <header className="px-6 pt-5 pb-4">
        <h2 className="text-base font-semibold text-white">Last sessions</h2>
      </header>
      {sessions.length ? (
        <Table className="min-w-[880px]">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-6">Player</TableHead>
              <TableHead className="w-48">Steam ID</TableHead>
              <TableHead className="w-48">Joined</TableHead>
              <TableHead className="w-32">Stayed</TableHead>
              <TableHead className="w-48 pr-6">Ended</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sessions.map((s) => (
              <TableRow key={`${s.id}-${s.from}`}>
                <TableCell className="max-w-0 truncate pl-6 font-medium text-white">{s.name}</TableCell>
                <TableCell>
                  <SteamId id={s.id} />
                </TableCell>
                <TableCell className="tabular whitespace-nowrap text-muted-foreground">
                  {formatDay(s.from)} · {formatClock(s.from)}
                </TableCell>
                <TableCell className="tabular text-white">{formatDuration(s.to - s.from)}</TableCell>
                <TableCell className="pr-6">
                  <span className="flex items-center gap-2.5 text-white">
                    <span className="size-2 shrink-0 rounded-[3px]" style={{ background: END[s.end].color }} />
                    {END[s.end].label}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <EmptyState icon={UsersIcon} title="No session yet">
          A player's visit is listed here once it ends.
        </EmptyState>
      )}
    </section>
  )
}

export default function Players() {
  const { server } = useServer()
  const [range, setRange] = useState(LONG_RANGES[0])
  const { data, error, reload } = useLoad<PlayersReport>(`/api/servers/${encodeURIComponent(server.id)}/players?period=${range.ms}`)

  // The list follows who comes and goes, and the figures of the period move with the clock.
  const seen = useRef(`${server.players} ${server.state}`)
  useEffect(() => {
    const now = `${server.players} ${server.state}`
    if (now === seen.current) return
    seen.current = now
    void reload()
  }, [reload, server.players, server.state])
  useEffect(() => {
    const timer = setInterval(() => void reload(), 30_000)
    return () => clearInterval(timer)
  }, [reload])

  if (error) {
    return (
      <>
        <ServerHeader title="Players" />
        <LoadError message={error} onRetry={() => void reload()} />
      </>
    )
  }
  if (!data) return <PageSkeleton header />
  const { stats } = data
  const ended = SESSION_ENDS.reduce((sum, e) => sum + stats.ends[e.key], 0)

  return (
    <>
      <ServerHeader title="Players">
        <RangeSelect ranges={LONG_RANGES} value={range} onChange={setRange} />
      </ServerHeader>

      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <StatTile label="Online now" icon={UsersIcon} value={server.players} detail={server.state === 'running' ? 'on the server' : 'the server is not running'} />
          <StatTile label="Peak" icon={TrendingUpIcon} value={stats.peak} detail={`at the same time · last ${range.label}`} />
          <StatTile label="Different players" icon={UserCheckIcon} value={stats.unique} detail={`${stats.sessions} ${stats.sessions === 1 ? 'session' : 'sessions'} · last ${range.label}`} />
          <StatTile label="Average session" icon={ClockIcon} value={stats.averageMs == null ? '–' : formatDuration(stats.averageMs)} detail={`last ${range.label}`} />
        </div>

        <Suspense fallback={<div className="surface h-[316px]" />}>
          <PlayersChart serverId={server.id} range={range} />
        </Suspense>

        <div className="grid items-start gap-4 xl:grid-cols-2">
          <Online players={data.online} />
          <div className="space-y-4">
            <Section title="How sessions ended" description="The s&box server does not say why a player left: a session ends as “Left” unless the server itself went away.">
              {ended ? <SessionEnds ends={stats.ends} /> : <p className="text-[13px] text-muted-foreground">No session ended in this period.</p>}
            </Section>
            <Refusals refusals={stats.refusals} />
          </div>
        </div>

        <Sessions sessions={data.sessions} />
      </div>
    </>
  )
}
