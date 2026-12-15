import { useSyncExternalStore } from 'react'
import { api, setUnauthorizedHandler } from './api'
import type { ActivityEntry, HostInfo, Overview, PanelUpdate, Permission, Sample, ServerSummary, Session } from './types'

/** The last hour of live samples, one every 5 seconds, as the panel keeps them in memory. */
const METRICS_KEEP = 720
const ACTIVITY_KEEP = 500

interface State {
  session: Session | null
  host: HostInfo | null
  steamcmd: boolean
  nextMachineReboot: number | null
  servers: ServerSummary[]
  metrics: Sample[]
  /** Newest first. */
  activity: ActivityEntry[]
  /** The panel's own updates. Only for users who may change panel settings: null for the others. */
  update: PanelUpdate | null
  /** False while the live connection to the panel is down. */
  live: boolean
}

let state: State = {
  session: null,
  host: null,
  steamcmd: true,
  nextMachineReboot: null,
  servers: [],
  metrics: [],
  activity: [],
  update: null,
  live: false,
}

const listeners = new Set<() => void>()

function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  for (const l of listeners) l()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Reads one slice of the store. The selector must return a value kept in the store, not a new object. */
export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state))
}

export const getState = () => state

export function useCan(permission: Permission): boolean {
  return useStore((s) => s.session?.user?.permissions.includes(permission) ?? false)
}

let events: EventSource | null = null

/**
 * After the connection to the panel came back: a panel that now serves another web interface (it was updated or
 * reinstalled) gets the page loaded again, so this one never reads data it does not know.
 */
async function checkBuild() {
  const { build } = await api<Session>('GET', '/api/session')
  if (build && state.session?.build && build !== state.session.build) window.location.reload()
}

function connect() {
  if (events) return
  events = new EventSource('/api/events')
  let lost = false
  events.onopen = () => {
    set({ live: true })
    if (lost) void checkBuild().catch(() => {})
    lost = false
  }
  events.onerror = () => {
    set({ live: false })
    lost = true
  }
  events.addEventListener('server', (e) => {
    const next = JSON.parse(e.data) as ServerSummary
    set({ servers: state.servers.map((s) => (s.id === next.id ? next : s)) })
  })
  events.addEventListener('servers', () => {
    void api<ServerSummary[]>('GET', '/api/servers').then((servers) => set({ servers }))
  })
  events.addEventListener('metrics', (e) => {
    set({ metrics: [...state.metrics, JSON.parse(e.data) as Sample].slice(-METRICS_KEEP) })
  })
  events.addEventListener('activity', (e) => {
    set({ activity: [JSON.parse(e.data) as ActivityEntry, ...state.activity].slice(0, ACTIVITY_KEEP) })
  })
  events.addEventListener('update', (e) => setUpdate(JSON.parse(e.data) as PanelUpdate))
}

function disconnect() {
  events?.close()
  events = null
  set({ live: false })
}

async function loadPanel() {
  const [overview, metrics, activity, update] = await Promise.all([
    api<Overview>('GET', '/api/overview'),
    api<Sample[]>('GET', '/api/metrics'),
    api<ActivityEntry[]>('GET', '/api/activity'),
    state.session?.user?.permissions.includes('panel.settings') ? api<PanelUpdate>('GET', '/api/update') : null,
  ])
  set({ ...overview, metrics, activity })
  setUpdate(update)
  connect()
}

/** Loads who is logged in, then everything the panel shows. Called at start and after login or setup. */
export async function loadSession() {
  const session = await api<Session>('GET', '/api/session')
  set({ session })
  if (session.user) await loadPanel()
}

export async function refreshOverview() {
  set(await api<Overview>('GET', '/api/overview'))
}

let followingUpdate: ReturnType<typeof setInterval> | null = null

/**
 * While an update runs the panel restarts, so its events stop for a while: keep asking until it answers again.
 * Once the update is through, the page is loaded again: the new version serves a new one.
 */
function setUpdate(update: PanelUpdate | null) {
  const wasRunning = !!state.update?.progress
  set({ update })
  if (update?.progress && !followingUpdate) followingUpdate = setInterval(() => void refreshUpdate().catch(() => {}), 2000)
  if (!update?.progress && followingUpdate) {
    clearInterval(followingUpdate)
    followingUpdate = null
  }
  if (wasRunning && update && !update.progress && !update.error) window.location.reload()
}

export async function refreshUpdate() {
  setUpdate(await api<PanelUpdate>('GET', '/api/update'))
}

/** Asks the panel to look for a newer release now. */
export async function checkForUpdate() {
  const update = await api<PanelUpdate>('POST', '/api/update/check')
  setUpdate(update)
  return update
}

export async function logout() {
  await api('POST', '/api/logout').catch(() => {})
  signedOut()
}

function signedOut() {
  disconnect()
  if (state.session?.user) set({ session: { ...state.session, user: null }, host: null, servers: [], metrics: [], activity: [] })
  setUpdate(null)
}

setUnauthorizedHandler(signedOut)
