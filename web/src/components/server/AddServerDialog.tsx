import { useState, type ComponentType, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeftIcon, LayoutTemplateIcon, PlusIcon, ServerIcon } from 'lucide-react'
import { toast } from 'sonner'
import { SecretInput } from '@/components/form/SecretInput'
import { ArgHelp } from '@/components/server/ArgHelp'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { useLoad } from '@/hooks/use-load'
import { api } from '@/lib/api'
import { useStore } from '@/lib/store'
import type { GameTemplate } from '@/lib/types'
import { cn } from '@/lib/utils'

const CARD = 'rounded-xl border bg-white/4 text-left transition-colors outline-none hover:border-white/35 hover:bg-white/8 focus-visible:ring-2 focus-visible:ring-ring'

function Field({ id, label, hint, ...props }: { id: string; label: string; hint?: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...props} />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

function Choice({ icon: Icon, title, badge, children, onClick }: { icon: ComponentType<{ className?: string }>; title: string; badge?: string; children: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn(CARD, 'p-5')}>
      <span className="flex items-start justify-between">
        <span className="grid size-10 place-items-center rounded-lg bg-white/10 text-white">
          <Icon className="size-5" />
        </span>
        {badge && <span className="rounded-full border border-success/40 bg-success/15 px-2.5 py-0.5 text-xs font-medium text-success">{badge}</span>}
      </span>
      <span className="mt-4 block text-[15px] font-semibold text-white">{title}</span>
      <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">{children}</span>
    </button>
  )
}

function TemplateRow({ template, onClick }: { template: GameTemplate; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn(CARD, 'flex items-center gap-4 p-2.5')}>
      {template.cover ? (
        <img src={`/api/templates/${template.id}/cover`} alt="" className="aspect-video w-32 shrink-0 rounded-lg object-cover" />
      ) : (
        <span aria-hidden className="grid aspect-video w-32 shrink-0 place-items-center rounded-lg bg-white/8 px-2 text-center text-lg leading-tight font-bold text-white">
          {template.name}
        </span>
      )}
      <span className="min-w-0 flex-1 pr-2">
        <span className="block text-[15px] font-semibold text-white">{template.name}</span>
        <span className="mt-0.5 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">{template.description}</span>
      </span>
    </button>
  )
}

/** Scrolls on its own, so the dialog keeps its size however many games there are. */
function TemplateList({ onPick }: { onPick: (template: GameTemplate) => void }) {
  const { data, error } = useLoad<GameTemplate[]>('/api/templates')
  if (error) return <p className="text-sm text-destructive">{error}</p>
  return (
    <div className="-mx-1 grid max-h-[min(26rem,calc(100dvh-14rem))] gap-2 overflow-y-auto p-1">
      {data ? data.map((t) => <TemplateRow key={t.id} template={t} onClick={() => onPick(t)} />) : [1, 2, 3].map((n) => <Skeleton key={n} className="h-23 rounded-xl" />)}
    </div>
  )
}

function BlankFields({ count }: { count: number }) {
  return (
    <>
      <Field id="add-name" name="name" label="Name" defaultValue={`Server ${count + 1}`} required autoFocus />
      <Field id="add-game" name="game" label="Game package" defaultValue="facepunch.sandbox" required hint="The game to host: its org.game ident, or a path to a .sbproj." />
      <Field id="add-map" name="map" label="Map" defaultValue="facepunch.flatgrass" hint="Optional." />
      <Field id="add-dir" name="installDir" label="Existing install folder" placeholder="Leave empty to install a new server" hint="Only to take over a server already installed on this machine." />
    </>
  )
}

function TemplateFields({ template }: { template: GameTemplate }) {
  return (
    <>
      <Field id="add-name" name="name" label="Name" defaultValue={`My ${template.name} server`} required autoFocus hint="Also its name in the server list." />
      {template.args.map((a) => (
        <div key={a.name} className="grid gap-2">
          <Label htmlFor={`add-${a.name}`}>{a.label}</Label>
          <SecretInput id={`add-${a.name}`} name={a.name} placeholder={a.required ? 'You can add it later' : undefined} />
          <ArgHelp arg={a} />
        </div>
      ))}
      {template.workshop.length > 0 && (
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">Workshop addons</legend>
          {template.workshop.map((w) => (
            <label key={w.id} className="flex cursor-pointer items-start gap-3 rounded-lg border bg-white/4 p-3">
              <Checkbox name="workshop" value={w.id} defaultChecked className="mt-0.5" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-white">{w.name}</span>
                {w.description && <span className="mt-0.5 block text-xs text-muted-foreground">{w.description}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {template.note && <p className="text-xs text-muted-foreground">{template.note}</p>}
    </>
  )
}

/** What the form sends for a template: each argument's value under its name, and the ids of the addons kept. */
const templateBody = (template: GameTemplate, form: FormData) => ({
  template: template.id,
  name: form.get('name'),
  args: Object.fromEntries(template.args.map((a) => [a.name, form.get(a.name)])),
  workshop: form.getAll('workshop'),
})

type Step = 'start' | 'templates' | 'blank' | GameTemplate

function AddServer({ onDone }: { onDone: () => void }) {
  const count = useStore((s) => s.servers.length)
  const navigate = useNavigate()
  const [step, setStep] = useState<Step>('start')
  const [busy, setBusy] = useState(false)
  const template = typeof step === 'object' ? step : null

  if (step === 'start') {
    return (
      <div className="grid gap-5">
        <DialogHeader>
          <DialogTitle>Add a server</DialogTitle>
          <DialogDescription>Its first start downloads the s&box server, about 10 GB.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Choice icon={LayoutTemplateIcon} title="From a template" badge="Recommended" onClick={() => setStep('templates')}>
            Pick a game: its settings and addons are filled in for you.
          </Choice>
          <Choice icon={ServerIcon} title="Blank server" onClick={() => setStep('blank')}>
            Set everything yourself, or take over an existing install.
          </Choice>
        </div>
      </div>
    )
  }

  if (step === 'templates') {
    return (
      <div className="grid gap-5">
        <DialogHeader>
          <DialogTitle>Choose a template</DialogTitle>
          <DialogDescription>Everything stays editable afterwards.</DialogDescription>
        </DialogHeader>
        <TemplateList onPick={setStep} />
        <DialogFooter className="sm:justify-start">
          <Button variant="ghost" onClick={() => setStep('start')}>
            <ArrowLeftIcon data-icon="inline-start" />
            Back
          </Button>
        </DialogFooter>
      </div>
    )
  }

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setBusy(true)
    try {
      const { id } = await api<{ id: string }>('POST', '/api/servers', template ? templateBody(template, form) : Object.fromEntries(form))
      onDone()
      toast.success('Server added. Press Start to install and launch it.')
      navigate(`/server/${id}`)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{template ? `New ${template.name} server` : 'Blank server'}</DialogTitle>
        <DialogDescription>{template ? template.description : 'Its first start downloads the s&box server, about 10 GB.'}</DialogDescription>
      </DialogHeader>
      {template ? <TemplateFields template={template} /> : <BlankFields count={count} />}
      <DialogFooter className="sm:justify-between">
        <Button variant="ghost" onClick={() => setStep(template ? 'templates' : 'start')}>
          <ArrowLeftIcon data-icon="inline-start" />
          Back
        </Button>
        <Button type="submit" disabled={busy}>
          <PlusIcon data-icon="inline-start" />
          Add server
        </Button>
      </DialogFooter>
    </form>
  )
}

/** The "Add server" button and its steps: blank or from a template, then the form. The server is created stopped: its first start installs it. */
export function AddServerDialog({ children }: { children: React.ReactElement }) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={children} />
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <AddServer onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}
