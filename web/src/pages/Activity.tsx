import { useState } from 'react'
import { ActivityIcon, SearchIcon } from 'lucide-react'
import { PageHeader } from '@/components/layout/Shell'
import { EmptyState } from '@/components/layout/States'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatClock, formatDay } from '@/lib/format'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'

type Tone = 'neutral' | 'good' | 'warn' | 'bad'

/** What each recorded action is called on screen. An action missing here is shown by its code. */
const ACTIONS: Record<string, [label: string, tone?: Tone]> = {
  login: ['Logged in'],
  'login.failed': ['Failed login', 'bad'],
  'panel.setup': ['Panel set up', 'good'],
  'server.create': ['Server added', 'good'],
  'server.delete': ['Server deleted', 'bad'],
  'server.settings': ['Server settings saved'],
  'server.start': ['Start', 'good'],
  'server.stop': ['Stop'],
  'server.restart': ['Restart', 'warn'],
  'server.kill': ['Kill', 'bad'],
  'server.update': ['Update'],
  'server.crash': ['Crash', 'bad'],
  'server.command': ['Console command'],
  'server.skip-restart': ['Restart skip changed'],
  'restart.skipped': ['Scheduled restart skipped'],
  'file.edit': ['File edited'],
  'settings.machine-reboot': ['Machine reboot schedule saved'],
  'machine.reboot': ['Machine reboot', 'warn'],
  'machine.reboot.failed': ['Machine reboot failed', 'bad'],
  'user.create': ['Panel user added', 'good'],
  'user.edit': ['Panel user edited'],
  'user.delete': ['Panel user deleted', 'bad'],
}

const TONE: Record<Tone, string> = { neutral: 'text-muted-foreground', good: 'text-success', warn: 'text-gold', bad: 'text-danger' }

export function Activity() {
  const activity = useStore((s) => s.activity)
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const rows = needle
    ? activity.filter((a) => `${a.actor} ${a.action} ${ACTIONS[a.action]?.[0] ?? ''} ${a.detail}`.toLowerCase().includes(needle))
    : activity

  return (
    <>
      <PageHeader eyebrow="Panel" title="Activity">
        <div className="relative w-72">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-faint" />
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search who, what, which server" aria-label="Search the activity" className="h-12 rounded-lg pl-10" />
        </div>
      </PageHeader>

      <section className="surface overflow-hidden">
        {rows.length ? (
          <Table className="min-w-[880px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-44 pl-6">When</TableHead>
                <TableHead className="w-40">Who</TableHead>
                <TableHead className="w-64">Action</TableHead>
                <TableHead className="pr-6">Detail</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((a, i) => {
                const [label, tone = 'neutral'] = ACTIONS[a.action] ?? [a.action]
                return (
                  <TableRow key={`${a.at}-${i}`}>
                    <TableCell className="tabular pl-6 whitespace-nowrap text-muted-foreground">
                      {formatDay(a.at)} · {formatClock(Date.parse(a.at), true)}
                    </TableCell>
                    <TableCell className="font-medium text-white">{a.actor}</TableCell>
                    <TableCell>
                      <span className="flex items-center gap-2.5 text-white">
                        <span className={cn('size-1.5 shrink-0 rounded-full bg-current', TONE[tone])} />
                        {label}
                      </span>
                    </TableCell>
                    <TableCell className="pr-6 break-all whitespace-normal text-muted-foreground">{a.detail}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        ) : (
          <EmptyState icon={ActivityIcon} title={needle ? 'Nothing matches' : 'Nothing yet'}>
            {needle ? 'Try another word.' : 'Every action on the panel is recorded here: who did what, and when.'}
          </EmptyState>
        )}
      </section>
      {rows.length > 0 && <p className="mt-3 px-1 text-xs text-muted-foreground">The last 500 actions. New ones appear as they happen.</p>}
    </>
  )
}
