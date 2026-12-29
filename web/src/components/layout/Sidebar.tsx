import type { ComponentType, ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  ActivityIcon,
  CalendarClockIcon,
  CheckIcon,
  ChevronsUpDownIcon,
  FileTextIcon,
  GaugeIcon,
  LayoutGridIcon,
  LogOutIcon,
  PackageIcon,
  Settings2Icon,
  ShieldIcon,
  SlidersHorizontalIcon,
  TerminalIcon,
  UsersIcon,
  UsersRoundIcon,
} from 'lucide-react'
import { Logo } from '@/components/brand/Logo'
import { ServerControls } from '@/components/server/ServerControls'
import { StatusDot } from '@/components/server/StatusBadge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Progress } from '@/components/ui/progress'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useNow } from '@/hooks/use-now'
import { useSelectedServer } from '@/hooks/use-selected-server'
import { STATE_LABEL, formatDuration } from '@/lib/format'
import { logout, useCan, useStore } from '@/lib/store'
import type { ServerSummary } from '@/lib/types'
import { cn } from '@/lib/utils'

function NavItem({ to, icon: Icon, end, children }: { to: string; icon: ComponentType<{ className?: string }>; end?: boolean; children: ReactNode }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'group relative flex h-10 items-center gap-3 rounded-lg px-3 text-[14.5px] font-medium transition-colors',
          isActive ? 'bg-white/12 text-white' : 'text-[#c3cbe0] hover:bg-white/8 hover:text-white',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span className={cn('absolute inset-y-2.5 left-0 w-0.5 rounded-full bg-white transition-opacity', isActive ? 'opacity-100' : 'opacity-0')} />
          <Icon className={cn('size-4', isActive ? 'text-white' : 'text-white/55 group-hover:text-white/80')} />
          {children}
        </>
      )}
    </NavLink>
  )
}

function OnlineCount({ count }: { count: number }) {
  return (
    <span className="tabular ml-auto flex items-center gap-1.5 text-xs text-success">
      <span className="size-1.5 rounded-full bg-current" />
      {count}
      <span className="sr-only">online</span>
    </span>
  )
}

function ServerSwitcher({ server }: { server: ServerSummary }) {
  const servers = useStore((s) => s.servers)
  const navigate = useNavigate()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button className="flex w-full items-center gap-2.5 rounded-lg px-1 py-0.5 text-left outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-ring">
            <StatusDot state={server.state} />
            <span className="min-w-0 flex-1 truncate text-[14.5px] font-semibold text-white">{server.name}</span>
            <ChevronsUpDownIcon className="size-4 text-white/55" />
          </button>
        }
      />
      <DropdownMenuContent className="w-58">
        {servers.map((s) => (
          <DropdownMenuItem key={s.id} onClick={() => navigate(`/server/${s.id}`)}>
            <StatusDot state={s.state} />
            <span className="min-w-0 flex-1 truncate">{s.name}</span>
            {s.id === server.id && <CheckIcon className="size-4 text-white" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ServerPanel({ server }: { server: ServerSummary }) {
  const now = useNow()
  const status = server.startedAt ? `${STATE_LABEL[server.state]} · up ${formatDuration(now - server.startedAt)}` : STATE_LABEL[server.state]
  return (
    <div className="rounded-xl border border-white/15 bg-white/6 p-3">
      <ServerSwitcher server={server} />
      <p className="tabular mt-1 px-1 text-xs text-muted-foreground">
        {status} · port {server.port}
      </p>
      {server.update && (
        <div className="mt-3 px-1">
          <Progress value={server.update.percent} />
        </div>
      )}
      <ServerControls server={server} className="mt-3" />
    </div>
  )
}

export function Sidebar() {
  const server = useSelectedServer()
  const session = useStore((s) => s.session)
  const count = useStore((s) => s.servers.length)
  const canConsole = useCan('console.view')
  const canFiles = useCan('files.edit')
  const canUsers = useCan('users.manage')
  const user = session?.user
  const base = server ? `/server/${server.id}` : ''

  return (
    <aside className="glass fixed inset-y-0 left-0 z-20 flex w-[268px] flex-col border-r border-white/8">
      <NavLink to="/" className="flex h-[68px] shrink-0 items-center px-5 outline-none">
        <Logo />
      </NavLink>

      <div className="flex-1 space-y-6 overflow-y-auto px-3 pb-4">
        {server && (
          <section className="space-y-3">
            <ServerPanel server={server} />
            <nav className="space-y-0.5">
              <NavItem to={base} end icon={GaugeIcon}>Overview</NavItem>
              {canConsole && <NavItem to={`${base}/console`} icon={TerminalIcon}>Live console</NavItem>}
              {canConsole && (
                <NavItem to={`${base}/players`} icon={UsersRoundIcon}>
                  Players
                  {server.state === 'running' && <OnlineCount count={server.players} />}
                </NavItem>
              )}
              {canFiles && <NavItem to={`${base}/workshop`} icon={PackageIcon}>Workshop</NavItem>}
              {canFiles && <NavItem to={`${base}/admins`} icon={ShieldIcon}>Admins</NavItem>}
              <NavItem to={`${base}/restarts`} icon={CalendarClockIcon}>Restarts</NavItem>
              <NavItem to={`${base}/settings`} icon={SlidersHorizontalIcon}>Settings</NavItem>
              {canConsole && <NavItem to={`${base}/logs`} icon={FileTextIcon}>Logs</NavItem>}
            </nav>
          </section>
        )}

        <section>
          <p className="eyebrow mb-2 px-3">Panel</p>
          <nav className="space-y-0.5">
            <NavItem to="/" end icon={LayoutGridIcon}>
              All servers
              <span className="tabular ml-auto text-xs text-faint">{count}</span>
            </NavItem>
            <NavItem to="/activity" icon={ActivityIcon}>Activity</NavItem>
            {canUsers && <NavItem to="/users" icon={UsersIcon}>Panel users</NavItem>}
            <NavItem to="/settings" icon={Settings2Icon}>Settings</NavItem>
          </nav>
        </section>
      </div>

      {user && (
        <div className="flex shrink-0 items-center gap-3 border-t border-white/8 px-4 py-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white text-sm font-bold text-primary-foreground uppercase">{user.username[0]}</span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[13.5px] font-medium text-white">{user.username}</p>
            <p className="text-xs text-muted-foreground">
              {user.role === 'master' ? 'Master' : 'Admin'} · v{session.version}
            </p>
          </div>
          <Tooltip>
            <TooltipTrigger render={<Button variant="ghost" size="icon" aria-label="Log out" onClick={() => void logout()} />}>
              <LogOutIcon />
            </TooltipTrigger>
            <TooltipContent>Log out</TooltipContent>
          </Tooltip>
        </div>
      )}
    </aside>
  )
}
