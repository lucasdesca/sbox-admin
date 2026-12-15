import { useEffect, useState, type FormEvent } from 'react'
import { ArrowDownIcon, ArrowUpIcon, ExternalLinkIcon, FileCodeIcon, PackageIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { Section } from '@/components/layout/Section'
import { CommentsNotice, EmptyState, Notice, PageSkeleton } from '@/components/layout/States'
import { RawFileDialog } from '@/components/server/RawFileDialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { useLoad } from '@/hooks/use-load'
import { api } from '@/lib/api'
import { useStore } from '@/lib/store'
import type { ServerSummary, WorkshopItem } from '@/lib/types'
import { ServerHeader } from './ServerLayout'
import { useServer } from './use-server'

/** A Workshop id typed alone, or taken from a Steam link (…/filedetails/?id=123). */
const idFrom = (text: string) => text.trim().match(/(?:[?&]id=|^)(\d{6,20})(?:\D|$)/)?.[1] ?? null

/** The file's content: ids as numbers when they fit, like the files s&box ships. */
const fileText = (ids: string[]) => JSON.stringify(ids.map((id) => (Number.isSafeInteger(Number(id)) ? Number(id) : id)), null, 2)

function Item({ id, details, first, last, onMove, onRemove }: { id: string; details: WorkshopItem | null | undefined; first: boolean; last: boolean; onMove: (by: number) => void; onRemove: () => void }) {
  const title = details?.title ?? (details === undefined ? 'Loading…' : details && !details.ok ? 'Not found on the Workshop' : `Item ${id}`)
  return (
    <li className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
      {details?.preview ? (
        <img src={details.preview} alt="" className="size-12 shrink-0 rounded-lg border object-cover" />
      ) : (
        <span className="grid size-12 shrink-0 place-items-center rounded-lg border bg-white/6 text-faint">
          <PackageIcon className="size-5" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-white">{title}</p>
        <a
          href={`https://steamcommunity.com/sharedfiles/filedetails/?id=${id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-0.5 inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground outline-none hover:text-white focus-visible:underline"
        >
          {id}
          <ExternalLinkIcon className="size-3" />
        </a>
      </div>
      <Button variant="ghost" size="icon-sm" aria-label="Move up" disabled={first} onClick={() => onMove(-1)}>
        <ArrowUpIcon />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Move down" disabled={last} onClick={() => onMove(1)}>
        <ArrowDownIcon />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Remove" onClick={onRemove}>
        <Trash2Icon />
      </Button>
    </li>
  )
}

/** The list being edited. `saved` is what the file holds; `error` says why it could not be read. */
function Editor({ server, saved, comments, error, onSaved }: { server: ServerSummary; saved: string[]; comments: boolean; error: string | null; onSaved: () => Promise<void> }) {
  const others = useStore((s) => s.servers).filter((s) => s.id !== server.id)
  const [ids, setIds] = useState(saved)
  const [details, setDetails] = useState<Record<string, WorkshopItem | null>>({})
  const [entry, setEntry] = useState('')
  const [alsoOn, setAlsoOn] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  // Titles and pictures come from Steam through the panel. Without them the ids are still listed.
  const wanted = ids.filter((x) => !(x in details)).join(',')
  useEffect(() => {
    if (!wanted) return
    let current = true
    api<Record<string, WorkshopItem | null>>('GET', `/api/workshop?ids=${wanted}`)
      .catch(() => Object.fromEntries(wanted.split(',').map((x) => [x, null])))
      .then((found) => current && setDetails((d) => ({ ...d, ...found })))
    return () => {
      current = false
    }
  }, [wanted])

  const add = (e: FormEvent) => {
    e.preventDefault()
    const found = idFrom(entry)
    if (!found) return toast.error('Not a Workshop id or link')
    if (ids.includes(found)) return toast.error('This item is already in the list')
    setIds([...ids, found])
    setEntry('')
  }
  const move = (index: number, by: number) => {
    const next = [...ids]
    ;[next[index], next[index + by]] = [next[index + by], next[index]]
    setIds(next)
  }
  const save = async () => {
    setBusy(true)
    const text = fileText(ids)
    const targets = [server, ...others.filter((o) => alsoOn.includes(o.id))]
    let done = 0
    for (const target of targets) {
      try {
        await api('PUT', `/api/servers/${target.id}/files/workshop.json`, { text })
        done++
      } catch (e) {
        toast.error(`${target.name}: ${(e as Error).message}`)
      }
    }
    setBusy(false)
    if (done) {
      toast.success(`Saved on ${done} server${done > 1 ? 's' : ''}. Restart to load the changes.`)
      await onSaved()
    }
  }
  const dirty = JSON.stringify(ids) !== JSON.stringify(saved)

  return (
    <div className="space-y-4">
      {error && <Notice tone="danger">{error}. Repair the file with "Edit as text": saving the list below replaces it.</Notice>}
      {comments && <CommentsNotice />}

      <Section
        title="Workshop items"
        description="Loaded by the server when it starts, in this order. A list shared by several servers can also be a Workshop collection, set in the server's settings."
        aside={<span className="font-mono text-xs text-faint">config/workshop.json</span>}
      >
        {ids.length ? (
          <ul className="divide-y divide-white/8">
            {ids.map((x, i) => (
              <Item key={x} id={x} details={details[x]} first={i === 0} last={i === ids.length - 1} onMove={(by) => move(i, by)} onRemove={() => setIds(ids.filter((y) => y !== x))} />
            ))}
          </ul>
        ) : (
          <EmptyState icon={PackageIcon} title="No Workshop item yet">
            Paste an item's id or its Steam link below.
          </EmptyState>
        )}

        <form onSubmit={add} className="mt-5 flex gap-2.5 border-t border-white/8 pt-5">
          <Input value={entry} onChange={(e) => setEntry(e.target.value)} placeholder="Workshop id or link: steamcommunity.com/sharedfiles/filedetails/?id=…" aria-label="Workshop id or link" />
          <Button type="submit" variant="secondary" className="h-10">
            <PlusIcon data-icon="inline-start" />
            Add
          </Button>
        </form>
      </Section>

      <Section>
        {others.length > 0 && (
          <div className="mb-5">
            <p className="text-sm font-medium text-white">Also save this list on</p>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2.5">
              {others.map((o) => (
                <label key={o.id} className="flex cursor-pointer items-center gap-2.5 text-[13.5px] text-white">
                  <Checkbox checked={alsoOn.includes(o.id)} onCheckedChange={(on) => setAlsoOn(on ? [...alsoOn, o.id] : alsoOn.filter((x) => x !== o.id))} />
                  {o.name}
                </label>
              ))}
            </div>
          </div>
        )}
        <div className="flex items-center gap-4">
          <Button disabled={busy || (!dirty && alsoOn.length === 0 && !error)} onClick={() => void save()}>
            Save list
          </Button>
          <p className="text-xs text-muted-foreground">{dirty ? 'You have unsaved changes.' : 'The list is saved. Servers read it when they start.'}</p>
        </div>
      </Section>
    </div>
  )
}

export default function Workshop() {
  const { server } = useServer()
  const { data, error, reload } = useLoad<{ ids: string[]; comments: boolean }>(`/api/servers/${server.id}/workshop`)
  // After a save the editor starts again from what the file holds.
  const [version, setVersion] = useState(0)
  const reloaded = async () => {
    await reload()
    setVersion((v) => v + 1)
  }
  return (
    <>
      <ServerHeader title="Workshop">
        <RawFileDialog
          serverId={server.id}
          name="workshop.json"
          onSaved={() => void reloaded()}
          trigger={
            <Button variant="secondary" size="lg">
              <FileCodeIcon data-icon="inline-start" />
              Edit as text
            </Button>
          }
        />
      </ServerHeader>
      {data || error ? <Editor key={`${server.id}-${version}`} server={server} saved={data?.ids ?? []} comments={data?.comments ?? false} error={error} onSaved={reloaded} /> : <PageSkeleton />}
    </>
  )
}
