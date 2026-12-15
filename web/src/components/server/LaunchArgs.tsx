import { useRef } from 'react'
import { ArrowDownIcon, ArrowUpIcon, EyeIcon, LockIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { ArgRow } from './launch-args'

/** The launch arguments of a server, in command-line order. A private one keeps its value hidden once saved. */
export function LaunchArgs({ rows, onChange, disabled }: { rows: ArgRow[]; onChange: (rows: ArgRow[]) => void; disabled: boolean }) {
  const added = useRef(0)
  const patch = (index: number, change: Partial<ArgRow>) => onChange(rows.map((r, i) => (i === index ? { ...r, ...change } : r)))
  const move = (index: number, by: number) => {
    const next = [...rows]
    const [row] = next.splice(index, 1)
    next.splice(index + by, 0, row)
    onChange(next)
  }
  const add = () => onChange([...rows, { key: `new-${added.current++}`, name: '', value: '', private: false, saved: false }])
  // Showing a value again never reveals a saved one: its field starts empty.
  const togglePrivate = (index: number, row: ArgRow) => patch(index, row.private ? { private: false, saved: false } : { private: true })

  return (
    <div>
      <p className="text-sm font-medium text-white">Launch arguments</p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        Added to the command line in this order, after the settings above. A private argument keeps its value hidden: once saved, the panel never shows it again.
      </p>
      {rows.length > 0 && (
        <ul className="mt-3 grid gap-2">
          {rows.map((row, index) => (
            <li key={row.key} className="grid grid-cols-[minmax(0,13rem)_minmax(0,1fr)_auto] items-center gap-2">
              <Input
                value={row.name}
                onChange={(e) => patch(index, { name: e.target.value })}
                disabled={disabled}
                spellCheck={false}
                placeholder="+argument"
                aria-label="Argument"
                className="font-mono text-[13px]"
              />
              <Input
                type={row.private ? 'password' : 'text'}
                autoComplete="off"
                value={row.value}
                onChange={(e) => patch(index, { value: e.target.value })}
                disabled={disabled}
                spellCheck={false}
                placeholder={row.saved ? 'Saved and hidden. Type a new value to replace it.' : row.private ? 'Value, hidden once saved' : 'Value'}
                aria-label={`Value of ${row.name || 'the argument'}`}
                className="font-mono text-[13px]"
              />
              <div className="flex items-center gap-1">
                <Button variant={row.private ? 'secondary' : 'ghost'} size="sm" aria-pressed={row.private} disabled={disabled} onClick={() => togglePrivate(index, row)} className="w-[5.75rem]">
                  {row.private ? <LockIcon data-icon="inline-start" /> : <EyeIcon data-icon="inline-start" />}
                  {row.private ? 'Private' : 'Visible'}
                </Button>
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
