import { useEffect } from 'react'
import { useMatch } from 'react-router-dom'
import { useStore } from '@/lib/store'
import type { ServerSummary } from '@/lib/types'

const KEY = 'sboxadmin-server'

/** The server the sidebar shows: the one in the address, else the last one opened, else the first. */
export function useSelectedServer(): ServerSummary | null {
  const servers = useStore((s) => s.servers)
  const routeId = useMatch('/server/:id/*')?.params.id
  useEffect(() => {
    if (routeId) localStorage.setItem(KEY, routeId)
  }, [routeId])
  const wanted = routeId ?? localStorage.getItem(KEY)
  return servers.find((s) => s.id === wanted) ?? servers[0] ?? null
}
