import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { PlusIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { useStore } from '@/lib/store'

function Field({ id, label, hint, ...props }: { id: string; label: string; hint?: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...props} />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** The "Add server" button and its form. The server is created stopped: its first start installs it. */
export function AddServerDialog({ children }: { children: React.ReactElement }) {
  const count = useStore((s) => s.servers.length)
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setBusy(true)
    try {
      const { id } = await api<{ id: string }>('POST', '/api/servers', Object.fromEntries(form))
      setOpen(false)
      toast.success('Server added. Press Start to install and launch it.')
      navigate(`/server/${id}`)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={children} />
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>Add a server</DialogTitle>
            <DialogDescription>Its first start downloads the s&box server, about 10 GB.</DialogDescription>
          </DialogHeader>
          <Field id="add-name" name="name" label="Name" defaultValue={`Server ${count + 1}`} required autoFocus />
          <Field id="add-game" name="game" label="Game package" defaultValue="facepunch.sandbox" required hint="The game to host: its org.game ident, or a path to a .sbproj." />
          <Field id="add-map" name="map" label="Map" defaultValue="facepunch.flatgrass" hint="Optional." />
          <Field id="add-dir" name="installDir" label="Existing install folder" placeholder="Leave empty to install a new server" hint="Only to take over a server already installed on this machine." />
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              <PlusIcon data-icon="inline-start" />
              Add server
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
