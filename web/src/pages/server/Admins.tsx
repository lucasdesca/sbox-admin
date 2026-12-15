import { useRef, useState } from 'react'
import { FileCodeIcon, PlusIcon, ShieldIcon, Trash2Icon } from 'lucide-react'
import { Section } from '@/components/layout/Section'
import { CommentsNotice, EmptyState, Notice, PageSkeleton } from '@/components/layout/States'
import { RawFileDialog } from '@/components/server/RawFileDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAction } from '@/hooks/use-action'
import { useLoad } from '@/hooks/use-load'
import { api } from '@/lib/api'
import { ServerHeader } from './ServerLayout'
import { useServer } from './use-server'

/** One entry of the server's users.json. Fields the panel does not know are kept as they are. */
interface Admin {
  SteamId: string
  Name?: string
  Claims?: string[]
  [key: string]: unknown
}

interface Row {
  key: number
  admin: Admin
  /** Claims as typed, so a comma can be entered without the text jumping. */
  claims: string
}

const toRow = (admin: Admin, key: number): Row => ({ key, admin: { ...admin, SteamId: String(admin.SteamId ?? '') }, claims: (admin.Claims ?? []).join(', ') })

/** The list being edited. `error` says why the file could not be read. */
function Editor({ serverId, admins, comments, error, onSaved }: { serverId: string; admins: Admin[]; comments: boolean; error: string | null; onSaved: () => Promise<void> }) {
  const [rows, setRows] = useState(() => admins.map(toRow))
  const nextKey = useRef(admins.length)
  const { busy, run } = useAction()

  const change = (key: number, patch: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const save = async () => {
    const list = rows
      .filter((r) => r.admin.SteamId.trim())
      .map((r) => ({ ...r.admin, SteamId: r.admin.SteamId.trim(), Claims: r.claims.split(',').map((c) => c.trim()).filter(Boolean) }))
    if (await run(() => api('PUT', `/api/servers/${serverId}/files/users.json`, { text: JSON.stringify(list, null, 2) }), 'Admins saved. Restart the server to apply.')) await onSaved()
  }

  return (
    <div className="space-y-4">
      {error && <Notice tone="danger">{error}. Repair the file with "Edit as text": saving the list below replaces it.</Notice>}
      {comments && <CommentsNotice />}

      <Section
        title="Server admins"
        description="Players with rights on this game server. Claims are free words checked by the game's code (kick, ban…): the game's own documentation lists the ones it knows."
        aside={<span className="font-mono text-xs text-faint">config/users.json</span>}
      >
        {rows.length ? (
          <div className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.4fr)_auto] items-center gap-x-3 gap-y-2.5">
            <p className="eyebrow">SteamID64</p>
            <p className="eyebrow">Name</p>
            <p className="eyebrow">Claims</p>
            <span />
            {rows.map((r) => (
              <div key={r.key} className="contents">
                <Input
                  value={r.admin.SteamId}
                  onChange={(e) => change(r.key, { admin: { ...r.admin, SteamId: e.target.value } })}
                  placeholder="76561198000000000"
                  inputMode="numeric"
                  aria-label="SteamID64"
                  className="font-mono text-[13px]"
                />
                <Input value={r.admin.Name ?? ''} onChange={(e) => change(r.key, { admin: { ...r.admin, Name: e.target.value } })} placeholder="Who it is" aria-label="Name" />
                <Input value={r.claims} onChange={(e) => change(r.key, { claims: e.target.value })} placeholder="kick, ban" aria-label="Claims, separated by commas" />
                <Button variant="ghost" size="icon" aria-label="Remove this admin" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>
                  <Trash2Icon />
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState icon={ShieldIcon} title="No admin yet">
            Add a player by their SteamID64, the 17-digit number of their Steam profile.
          </EmptyState>
        )}

        <div className="mt-5 flex items-center gap-2.5 border-t border-white/8 pt-5">
          <Button disabled={busy} onClick={() => void save()}>
            Save admins
          </Button>
          <Button variant="secondary" onClick={() => setRows([...rows, toRow({ SteamId: '' }, nextKey.current++)])}>
            <PlusIcon data-icon="inline-start" />
            Add admin
          </Button>
        </div>
      </Section>
    </div>
  )
}

export default function Admins() {
  const { server } = useServer()
  // The panel reads the file as the game server does (comments are skipped) and hands over its entries.
  const { data, error, reload } = useLoad<{ admins: Admin[]; comments: boolean }>(`/api/servers/${server.id}/users`)
  // After a save the editor starts again from what the file holds.
  const [version, setVersion] = useState(0)
  const reloaded = async () => {
    await reload()
    setVersion((v) => v + 1)
  }
  return (
    <>
      <ServerHeader title="Admins">
        <RawFileDialog
          serverId={server.id}
          name="users.json"
          onSaved={() => void reloaded()}
          trigger={
            <Button variant="secondary" size="lg">
              <FileCodeIcon data-icon="inline-start" />
              Edit as text
            </Button>
          }
        />
      </ServerHeader>
      {data || error ? <Editor key={`${server.id}-${version}`} serverId={server.id} admins={data?.admins ?? []} comments={data?.comments ?? false} error={error} onSaved={reloaded} /> : <PageSkeleton />}
    </>
  )
}
