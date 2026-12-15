import { useState, type ReactElement } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useAction } from '@/hooks/use-action'
import { api } from '@/lib/api'

/** Edits one of the server's config files as plain text, for what the list editor cannot express or repair. */
export function RawFileDialog({ serverId, name, trigger, onSaved }: { serverId: string; name: 'workshop.json' | 'users.json'; trigger: ReactElement; onSaved: () => void }) {
  const url = `/api/servers/${serverId}/files/${name}`
  const [open, setOpen] = useState(false)
  const [text, setText] = useState<string | null>(null)
  const { busy, run } = useAction()

  const onOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) return
    setText(null)
    void run(async () => setText((await api<{ text: string }>('GET', url)).text))
  }
  const save = async () => {
    if (await run(() => api('PUT', url, { text }), 'File saved. Restart the server to apply.')) {
      setOpen(false)
      onSaved()
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-mono text-sm">config/{name}</DialogTitle>
          <DialogDescription>The file as the server reads it. It is checked before it is saved.</DialogDescription>
        </DialogHeader>
        <Textarea
          value={text ?? ''}
          onChange={(e) => setText(e.target.value)}
          disabled={text === null}
          spellCheck={false}
          aria-label={`Content of ${name}`}
          className="h-80 resize-none font-mono text-xs leading-relaxed [field-sizing:fixed]"
        />
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
          <Button disabled={busy || text === null} onClick={() => void save()}>
            Save file
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
