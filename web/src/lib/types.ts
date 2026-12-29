export type ServerState = 'stopped' | 'updating' | 'starting' | 'running' | 'stopping' | 'crashed'

export type Permission =
  | 'console.view'
  | 'console.write'
  | 'control.server'
  | 'settings.edit'
  | 'files.edit'
  | 'servers.manage'
  | 'panel.settings'
  | 'users.manage'

export interface User {
  username: string
  role: 'master' | 'user'
  permissions: Permission[]
}

export interface Session {
  version: string
  /** Names the web interface the panel serves; null when it cannot tell. */
  build: string | null
  dev: boolean
  platform: string
  /** What this machine's system allows the panel to offer. */
  features: { machineReboot: boolean; startWithWindows: boolean }
  setupRequired: boolean
  setupCodePending: boolean
  user: User | null
}

export interface ServerSummary {
  id: string
  name: string
  state: ServerState
  installed: boolean
  pid: number | null
  startedAt: number | null
  readyAt: number | null
  lastExit: { code: number | null; signal: string | null; at: number; error: string | null } | null
  crashCount: number
  autoRestartPaused: boolean
  /** What steamcmd is doing while the server installs or updates. percent, done and total (bytes) are null when it does not tell. */
  update: {
    step: string
    percent: number | null
    done: number | null
    total: number | null
    attempt: number
    attempts: number
    since: number
  } | null
  /** Players online now, counted from what the server prints. */
  players: number
  /** The s&box server build installed, and the one Steam offers for the server's branch. Null when not known. */
  build: string | null
  latestBuild: string | null
  updateOnStart: boolean
  port: number
  queryPort: number
  game: string
  map: string
  /** The labels of the arguments its game cannot start without and that have no value yet. */
  missingArgs: string[]
  autostart: boolean
  nextScheduled: number | null
  skipScheduled: number | null
}

/**
 * One point of the performance charts: a live sample, or the average of a longer period from the history.
 * A point of the history also gives the CPU peak of its period, and `players` is then the most seen in it.
 */
export interface Sample {
  t: number
  host: { cpu: number; cpuMax?: number; memUsed: number; memTotal: number }
  servers: Record<string, { cpu: number; cpuMax?: number; rss: number; players?: number }>
}

/** A server start, stop or crash, to mark on a chart's timeline. */
export interface Mark {
  at: string
  action: string
  detail: string
}

/** Why a player's session ended, as far as the panel can tell: the server itself gives no reason. */
export type SessionEnd = 'left' | 'stop' | 'restart' | 'crash'

export interface PlayerSession {
  /** Steam ID. */
  id: string
  name: string
  from: number
  to: number
  end: SessionEnd
}

export interface PlayersReport {
  online: { id: string; name: string; from: number }[]
  stats: {
    sessions: number
    unique: number
    peak: number
    averageMs: number | null
    ends: Record<SessionEnd, number>
    /** Players the server refused at connection, by the reason it printed. */
    refusals: { reason: string; count: number }[]
    refused: number
  }
  /** The last sessions that ended, newest first. */
  sessions: PlayerSession[]
}

export interface HostInfo {
  hostname: string
  platform: string
  cpus: number
  cpuModel: string
  uptime: number
  disk: { total: number; used: number } | null
  timezone: string
  now: number
}

export interface ActivityEntry {
  at: string
  actor: string
  action: string
  detail: string
}

export interface Overview {
  host: HostInfo
  steamcmd: boolean
  servers: ServerSummary[]
  nextMachineReboot: number | null
}

export interface Schedule {
  enabled: boolean
  times: string[]
  warnMinutes: number[]
  message: string
}

/** A server's stored definition. Secrets never leave the panel: only whether they are set. */
export interface ServerConfig {
  id: string
  name: string
  installDir: string
  game: string
  map: string
  hostname: string
  port: number
  queryPort: number
  workshopCollection: string
  steamBranch: string
  autostart: boolean
  autoRestart: boolean
  updateOnStart: boolean
  schedule: Schedule
  gsltSet: boolean
  args: LaunchArg[]
  /** The arguments its game's template describes. `missing`: required, and without a value yet. */
  templateArgs: (TemplateArg & { missing: boolean })[]
  commandPreview: string
}

/** A launch argument a template asks for. */
export interface TemplateArg {
  name: string
  label: string
  required?: boolean
  help: string
  link?: { label: string; url: string }
}

/** A Workshop addon a template puts forward. */
export interface TemplateAddon {
  id: string
  /** Ticked from the start. */
  default?: boolean
}

/** What a new server of a known game starts with (templates/<id>/template.json). */
export interface GameTemplate {
  id: string
  name: string
  description: string
  game: string
  /** Said under the form, '' for nothing. */
  note: string
  cover: boolean
  args: TemplateArg[]
  workshop: TemplateAddon[]
}

/** A launch argument. Its value stays in the panel until someone asks to read it. */
export interface LaunchArg {
  id: string
  name: string
  hasValue: boolean
}

export interface ServerDetails {
  summary: ServerSummary
  config: ServerConfig
  defaultSchedule: Schedule
}

export interface ConsoleLine {
  n: number
  t: number
  /** out and err: the server's output; cmd: a command sent from the panel; ctl: the panel itself; upd: steamcmd. */
  s: 'out' | 'err' | 'cmd' | 'ctl' | 'upd'
  text: string
}

export interface WorkshopItem {
  title: string | null
  preview: string | null
  ok: boolean
}

export interface PanelUser extends User {
  createdAt: number | string
}

export interface MachineReboot {
  enabled: boolean
  days: number[]
  time: string
  warnMinutes: number[]
  message: string
}

/** The panel's own version, the latest release, and the update that may be running. */
export interface PanelUpdate {
  current: string
  latest: { version: string; url: string | null; publishedAt: string | null } | null
  /** The latest release is newer than the version that runs. */
  available: boolean
  /** False for a copy run by hand: the panel can only say that a newer version is out. */
  canInstall: boolean
  checkedAt: number | null
  progress: { step: 'downloading' | 'installing' | 'restarting'; percent: number | null } | null
  error: string | null
  /** This version replaced `from` at `at` (milliseconds), within the last week. */
  updated: { from: string; at: number } | null
}

export interface PanelSettings {
  port: number
  machineReboot: MachineReboot
  nextMachineReboot: number | null
  startWithWindows: boolean
}
