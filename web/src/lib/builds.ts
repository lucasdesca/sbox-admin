import type { ServerSummary } from './types'

/**
 * What to do about a newer s&box server build, or null when the server has the latest one (or Steam has not said yet).
 * A server only gets a new build through steamcmd, which runs while it is stopped.
 */
export function newBuildAdvice(server: ServerSummary): string | null {
  if (!server.build || !server.latestBuild || server.build === server.latestBuild) return null
  switch (server.state) {
    case 'running':
    case 'starting':
      return server.updateOnStart ? 'Restart this server to update it.' : 'This server does not update when it starts: stop it, then press Update.'
    case 'stopped':
    case 'crashed':
      return server.updateOnStart ? 'It is installed at the next start.' : 'Press Update to install it.'
    default:
      return null
  }
}
