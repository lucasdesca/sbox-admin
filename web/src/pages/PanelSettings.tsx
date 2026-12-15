import { useState, type FormEvent } from 'react'
import { PowerIcon, RefreshCwIcon } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Field, SwitchRow } from '@/components/form/Field'
import { PageHeader } from '@/components/layout/Shell'
import { DetailList, Section } from '@/components/layout/Section'
import { LoadError, PageSkeleton } from '@/components/layout/States'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAction } from '@/hooks/use-action'
import { useLoad } from '@/hooks/use-load'
import { api } from '@/lib/api'
import { formatDateTime, parseMinutes } from '@/lib/format'
import { checkForUpdate, refreshOverview, useCan, useStore } from '@/lib/store'
import type { PanelSettings as Settings } from '@/lib/types'
import { cn } from '@/lib/utils'

/** In the order of Date.getDay(): 0 is Sunday. */
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function MachineReboot({ settings, onSaved }: { settings: Settings; onSaved: () => Promise<void> }) {
  const editable = useCan('panel.settings')
  const timezone = useStore((s) => s.host?.timezone)
  const start = settings.machineReboot
  const [enabled, setEnabled] = useState(start.enabled)
  const [days, setDays] = useState(start.days)
  const [time, setTime] = useState(start.time)
  const [warn, setWarn] = useState(start.warnMinutes.join(', '))
  const [message, setMessage] = useState(start.message)
  const { busy, run } = useAction()

  const save = async () => {
    const body = { enabled, days, time, warnMinutes: parseMinutes(warn), message }
    if (await run(() => api('PUT', '/api/settings/machine-reboot', body), 'Reboot schedule saved.')) await onSaved()
  }

  return (
    <Section
      title="Machine reboot"
      description="Reboots the whole machine: system updates are applied and memory is freed. Servers set to start with the machine come back on their own, updated."
    >
      <div className="border-b border-white/8 pb-2">
        <SwitchRow
          title="Reboot on a schedule"
          description={settings.nextMachineReboot ? `Next reboot: ${formatDateTime(settings.nextMachineReboot)}` : 'No reboot is planned.'}
          checked={enabled}
          onCheckedChange={setEnabled}
          disabled={!editable}
        />
      </div>

      <div className="mt-5 grid gap-5">
        <div>
          <p className="text-sm font-medium text-white">Days</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {DAYS.map((label, day) => {
              const on = days.includes(day)
              return (
                <button
                  key={label}
                  aria-pressed={on}
                  disabled={!editable}
                  onClick={() => setDays(on ? days.filter((d) => d !== day) : [...days, day])}
                  className={cn(
                    'h-9 w-14 rounded-lg border text-[13px] font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
                    on ? 'border-white bg-white text-primary-foreground' : 'border-white/20 bg-secondary text-muted-foreground hover:border-white/45 hover:text-white',
                  )}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Time" hint={timezone ? `On the machine's clock (${timezone}).` : undefined}>
            {(id) => <Input id={id} type="time" value={time} onChange={(e) => setTime(e.target.value)} disabled={!editable} className="w-36" />}
          </Field>
          <Field label="Warn players, minutes before" hint="Each number sends one warning: 15, 5, 1">
            {(id) => <Input id={id} value={warn} onChange={(e) => setWarn(e.target.value)} disabled={!editable} />}
          </Field>
          <Field label="Warning message" hint="{minutes} becomes the number of minutes left." className="md:col-span-2">
            {(id) => <Input id={id} value={message} onChange={(e) => setMessage(e.target.value)} disabled={!editable} />}
          </Field>
        </div>
      </div>

      {editable && (
        <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-white/8 pt-5">
          <Button disabled={busy} onClick={() => void save()}>
            Save schedule
          </Button>
          <ConfirmDialog
            trigger={
              <Button variant="destructive">
                <PowerIcon data-icon="inline-start" />
                Reboot now
              </Button>
            }
            title="Reboot the machine now?"
            description="Every server is stopped cleanly, then the machine reboots. The panel is back in a minute or two."
            confirmLabel="Reboot the machine"
            destructive
            onConfirm={async () => {
              await api('POST', '/api/machine/reboot')
              toast('The machine is rebooting…')
            }}
          />
        </div>
      )}
    </Section>
  )
}

function StartWithWindows({ settings, onSaved }: { settings: Settings; onSaved: () => Promise<void> }) {
  const editable = useCan('panel.settings')
  const { busy, run } = useAction()
  const set = async (enabled: boolean) => {
    const done = enabled ? 'sboxAdmin will start when you log in to Windows.' : 'sboxAdmin no longer starts with Windows.'
    if (await run(() => api('PUT', '/api/settings/start-with-windows', { enabled }), done)) await onSaved()
  }
  return (
    <Section title="Start with Windows">
      <SwitchRow
        title="Start sboxAdmin when I log in"
        description="Its window opens minimized when this Windows account logs in, and servers set to start with the machine come back. Nothing runs while nobody is logged in."
        checked={settings.startWithWindows}
        onCheckedChange={(enabled) => void set(enabled)}
        disabled={!editable || busy}
      />
    </Section>
  )
}

function MyPassword() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const { busy, run } = useAction()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (await run(() => api('PUT', '/api/me/password', { current, password: next }), 'Password changed.')) {
      setCurrent('')
      setNext('')
    }
  }

  return (
    <Section title="My password">
      <form onSubmit={submit} className="grid gap-4">
        <Field label="Current password">{(id) => <Input id={id} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />}</Field>
        <Field label="New password" hint="At least 10 characters.">
          {(id) => <Input id={id} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={10} />}
        </Field>
        <div>
          <Button type="submit" disabled={busy}>
            Change password
          </Button>
        </div>
      </form>
    </Section>
  )
}

/** The version that runs, whether a newer one is out, and a button to ask now (the panel asks by itself every few hours). */
function Version({ version }: { version: string }) {
  const update = useStore((s) => s.update)
  const { busy, run } = useAction()
  const check = () =>
    run(async () => {
      const next = await checkForUpdate()
      toast(next.available && next.latest ? `sboxAdmin ${next.latest.version} is available.` : 'sboxAdmin is up to date.')
    })
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span>
        Version {version}
        {update?.available && update.latest ? <span className="text-brand-bright"> · {update.latest.version} is available</span> : update?.checkedAt ? <span className="text-muted-foreground"> · up to date</span> : null}
      </span>
      {update && (
        <Button variant="outline" size="sm" disabled={busy || !!update.progress} onClick={() => void check()}>
          <RefreshCwIcon data-icon="inline-start" />
          Check for updates
        </Button>
      )}
    </span>
  )
}

function About({ port }: { port: number }) {
  const session = useStore((s) => s.session)
  const host = useStore((s) => s.host)
  if (!session || !host) return null
  // How the panel's own command is run on this machine.
  const windows = session.platform === 'win32'
  const resetCommand = windows ? 'sboxAdmin.cmd new-code' : 'sudo sbox-admin new-code'
  return (
    <Section title="About">
      <DetailList
        rows={[
          { label: 'sboxAdmin', value: <Version version={session.version} /> },
          { label: 'Machine', value: host.hostname },
          { label: 'System', value: host.platform },
          { label: 'Processor', value: `${host.cpus} × ${host.cpuModel}` },
          { label: 'Panel port', value: <span className="tabular">{port}</span> },
          {
            label: 'Lost master password',
            value: (
              <>
                <code className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-xs">{resetCommand}</code>
                <span className="mt-1 block text-xs text-muted-foreground">
                  Run it on the machine{windows ? ', in a terminal opened in the sboxAdmin folder' : ''}: it prints a code to set a new master account.
                </span>
              </>
            ),
          },
        ]}
      />
    </Section>
  )
}

export function PanelSettings() {
  const features = useStore((s) => s.session?.features)
  const { data, error, reload } = useLoad<Settings>('/api/settings')
  // After a save the form starts again from what the panel stored.
  const [version, setVersion] = useState(0)
  const saved = async () => {
    await Promise.all([reload(), refreshOverview()])
    setVersion((v) => v + 1)
  }
  return (
    <>
      <PageHeader eyebrow="Panel" title="Settings" />
      {error ? (
        <LoadError message={error} onRetry={() => void reload()} />
      ) : !data ? (
        <PageSkeleton />
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            {features?.machineReboot && <MachineReboot key={version} settings={data} onSaved={saved} />}
            {features?.startWithWindows && <StartWithWindows settings={data} onSaved={saved} />}
          </div>
          <div className="space-y-4">
            <MyPassword />
            <About port={data.port} />
          </div>
        </div>
      )}
    </>
  )
}
