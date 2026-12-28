import { useRef, type Dispatch, type SetStateAction } from 'react'
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { SecretInput } from '@/components/form/SecretInput'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAction } from '@/hooks/use-action'
import { api } from '@/lib/api'
import type { ArgRow } from './launch-args'

/** The launch arguments of a server, in command-line order. Their values are hidden until someone asks to read them. */
export function LaunchArgs({ serverId, rows, onChange, disabled }: { serverId: string; rows: ArgRow[]; onChange: Dispatch<SetStateAction<ArgRow[]>>; disabled: boolean }) {
  const added = useRef(0)
  const { run } = useAction()
  const patch = (key: string, change: Partial<ArgRow>) => onChange((now) => now.map((r) => (r.key === key ? { ...r, ...change } : r)))
  const move = (index: number, by: number) => {
    const next = [...rows]
    const [row] = next.splice(index, 1)
    next.splice(index + by, 0, row)
    onChange(next)
  }
  const add = () => onChange([...rows, { key: `new-${added.current++}`, name: '', value: '', saved: false }])
  /** Fetches a saved value to show it. A value typed over it is shown as it is. */
  const reveal = async (row: ArgRow) => {
    if (!row.saved || row.value) return true
    return run(async () => {
      const { value } = await api<{ value: string }>('GET', `/api/servers/${serverId}/args/${row.id}`)
      patch(row.key, { value, saved: false })
    })
  }

  return (
    <div>
      <p className="text-sm font-medium text-white">Launch arguments</p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        Added to the command line in this order, after the settings above. Values are hidden here, in the console and in the logs: use the eye to read one.
      </p>
      {rows.length > 0 && (
        <ul className="mt-3 grid gap-2">
          {rows.map((row, index) => (
            <li key={row.key} className="grid grid-cols-[minmax(0,13rem)_minmax(0,1fr)_auto] items-center gap-2">
              <Input
                value={row.name}
                onChange={(e) => patch(row.key, { name: e.target.value })}
                disabled={disabled}
                spellCheck={false}
                placeholder="+argument"
                aria-label="Argument"
                className="font-mono text-[13px]"
              />
              <SecretInput
                value={row.value}
                onChange={(e) => patch(row.key, { value: e.target.value })}
                onReveal={() => reveal(row)}
                disabled={disabled}
                placeholder={row.saved ? '••••••••••••' : 'Value'}
                aria-label={`Value of ${row.name || 'the argument'}`}
              />
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="icon-sm" aria-label="Move up" disabled={disabled || index === 0} onClick={() => move(index, -1)}>
                  <ArrowUpIcon />
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label="Move down" disabled={disabled || index === rows.length - 1} onClick={() => move(index, 1)}>
                  <ArrowDownIcon />
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Remove ${row.name || 'the argument'}`} disabled={disabled} onClick={() => onChange(rows.filter((_, i) => i !== index))}>
                  <Trash2Icon />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {!disabled && (
        <Button variant="secondary" size="sm" className="mt-3" onClick={add}>
          <PlusIcon data-icon="inline-start" />
          Add argument
        </Button>
      )}
    </div>
  )
}
