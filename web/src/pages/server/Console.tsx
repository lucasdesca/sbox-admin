import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronRightIcon, DownloadIcon, EraserIcon, SearchIcon } from 'lucide-react'
import { toast } from 'sonner'
import { ConsoleView } from '@/components/server/console-view'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useNow } from '@/hooks/use-now'
import { api } from '@/lib/api'
import { useCan } from '@/lib/store'
import type { ConsoleLine, ServerSummary } from '@/lib/types'
import { cn } from '@/lib/utils'
import { ServerHeader } from './ServerLayout'
import { useServer } from './use-server'

const HISTORY_KEEP = 100

function readHistory(key: string): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function CommandInput({ serverId, running }: { serverId: string; running: boolean }) {
  const key = `sboxadmin-history-${serverId}`
  const [value, setValue] = useState('')
  const history = useRef<string[]>([])
  const position = useRef(0)

  useEffect(() => {
    history.current = readHistory(key)
    position.current = history.current.length
  }, [key])

  const send = async () => {
    const command = value.trim()
    if (!command) return
    const list = history.current
    if (list.at(-1) !== command) list.push(command)
    list.splice(0, list.length - HISTORY_KEEP)
    localStorage.setItem(key, JSON.stringify(list))
    position.current = list.length
    setValue('')
    try {
      await api('POST', `/api/servers/${serverId}/command`, { command })
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const list = history.current
    if (e.key === 'Enter') void send()
    else if (e.key === 'ArrowUp' && position.current > 0) {
      e.preventDefault()
      setValue(list[--position.current])
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      position.current = Math.min(list.length, position.current + 1)
      setValue(list[position.current] ?? '')
    }
  }

  return (
    <label className="flex h-12 shrink-0 items-center gap-2 border-t bg-black/25 px-4 font-mono text-[13px]">
      <ChevronRightIcon className="size-4 shrink-0 text-brand-bright" />
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={onKeyDown}
        disabled={!running}
        autoFocus
        autoComplete="off"
        spellCheck={false}
        aria-label="Console command"
        placeholder={running ? 'Type a command and press Enter (try status). ↑ ↓ for your previous commands.' : 'The server is not running.'}
        className="h-full min-w-0 flex-1 bg-transparent text-white outline-none placeholder:text-faint disabled:cursor-not-allowed"
      />
    </label>
  )
}

function ConsoleScreen({ server }: { server: ServerSummary }) {
  const canWrite = useCan('console.write')
  const box = useRef<HTMLDivElement>(null)
  const view = useRef<ConsoleView | null>(null)
  const [filter, setFilter] = useState('')
  const [follow, setFollow] = useState(true)
  const [empty, setEmpty] = useState(true)
  const [connected, setConnected] = useState(false)
  const now = useNow(60_000)
  const id = server.id

  useEffect(() => {
    const lines = new ConsoleView(box.current!)
    view.current = lines
    const source = new EventSource(`/api/servers/${id}/console`)
    source.onopen = () => setConnected(true)
    source.onerror = () => setConnected(false)
    // Sent on every (re)connection: the lines the panel still holds.
    source.addEventListener('backlog', (e) => {
      lines.replace(JSON.parse(e.data) as ConsoleLine[])
      setEmpty(lines.empty)
    })
    source.addEventListener('line', (e) => {
      lines.add(JSON.parse(e.data) as ConsoleLine)
      setEmpty(false)
    })
    return () => {
      source.close()
      lines.clear()
      view.current = null
    }
  }, [id])

  const applyFilter = (value: string) => {
    setFilter(value)
    view.current?.setFilter(value)
  }
  const setFollowing = (on: boolean) => {
    setFollow(on)
    view.current?.setFollow(on)
  }
  // Scrolling up to read pauses the auto-scroll; coming back to the bottom resumes it.
  const onScroll = () => {
    const atBottom = view.current?.atBottom ?? true
    if (atBottom !== follow) setFollowing(atBottom)
  }
  const clear = () => {
    view.current?.clear()
    setEmpty(true)
  }

  const running = server.state === 'running' || server.state === 'starting'
  // Log files are named after the UTC day.
  const today = new Date(now).toISOString().slice(0, 10)

  return (
    <>
      <ServerHeader title="Live console" />
      <section className="surface flex h-[calc(100svh-196px)] min-h-[420px] flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3">
          <div className="relative w-64">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
            <Input type="search" value={filter} onChange={(e) => applyFilter(e.target.value)} placeholder="Filter lines" aria-label="Filter lines" className="h-9 pl-9" />
          </div>
          <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-muted-foreground">
            <Switch checked={follow} onCheckedChange={setFollowing} />
            Auto-scroll
          </label>
          <span className={cn('ml-auto flex items-center gap-2 text-xs font-medium', connected ? 'text-success' : 'text-warning')}>
            <span className={cn('size-1.5 rounded-full bg-current', connected && 'animate-pulse-dot')} />
            {connected ? 'Live' : 'Connecting…'}
          </span>
          <Button variant="ghost" size="sm" onClick={clear}>
            <EraserIcon data-icon="inline-start" />
            Clear
          </Button>
          <Button variant="outline" size="sm" nativeButton={false} render={<a href={`/api/servers/${id}/logs/${today}`} download />}>
            <DownloadIcon data-icon="inline-start" />
            Today's log
          </Button>
        </div>

        <div className="relative min-h-0 flex-1 bg-black/30">
          <div ref={box} onScroll={onScroll} role="log" aria-label="Server console" className="h-full overflow-y-auto py-2 font-mono text-[12.5px] leading-[1.65]" />
          {empty && (
            <p className="pointer-events-none absolute inset-0 grid place-items-center px-6 text-center text-sm text-muted-foreground">
              {running ? 'Waiting for new lines…' : 'No output yet. Start the server to see its console here.'}
            </p>
          )}
        </div>

        {canWrite ? (
          <CommandInput key={id} serverId={id} running={running} />
        ) : (
          <p className="flex h-12 shrink-0 items-center border-t bg-black/25 px-4 text-[13px] text-muted-foreground">Read only: you may not send commands.</p>
        )}
      </section>
    </>
  )
}

/** The server's live console. It starts over when another server is opened. */
export default function Console() {
  const { server } = useServer()
  return <ConsoleScreen key={server.id} server={server} />
}
