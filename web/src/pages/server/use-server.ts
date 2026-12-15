import { useOutletContext } from 'react-router-dom'
import type { ServerConfig, ServerSummary } from '@/lib/types'

export interface ServerContext {
  /** Live state, kept up to date by the panel's events. */
  server: ServerSummary
  /** Stored definition, as loaded with the page. */
  config: ServerConfig
  /** Loads the definition again, after a save. */
  reload: () => Promise<void>
}

/** The server a server page is about, given by ServerLayout. */
export const useServer = () => useOutletContext<ServerContext>()
