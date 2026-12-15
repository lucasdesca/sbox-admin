import { useState, type FormEvent } from 'react'
import { PlusIcon, XIcon } from 'lucide-react'
import { Field, SwitchRow } from '@/components/form/Field'
import { Section } from '@/components/layout/Section'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAction } from '@/hooks/use-action'
import { api } from '@/lib/api'
import { formatDateTime, formatDuration, parseMinutes } from '@/lib/format'
import { useNow } from '@/hooks/use-now'
import { useCan, useStore } from '@/lib/store'
import { ServerHeader } from './ServerLayout'
import { useServer } from './use-server'

function NextRestart() {
  const { server } = useServer()
  const canControl = useCan('control.server')
  const now = useNow(30_000)
  const { busy, run } = useAction()
  const next = server.nextScheduled
  const skipped = next != null && server.skipScheduled === next

  return (
    <Section title="Next restart">
      {next ? (
        <>
          <p className={skipped ? 'text-2xl font-semibold text-muted-foreground line-through' : 'text-2xl font-semibold text-white'}>{formatDateTime(next)}</p>
          <p className="tabular mt-1.5 text-[13px] text-muted-foreground">{skipped ? 'This one will be skipped.' : `In ${formatDuration(Math.max(0, next - now))}.`}</p>
          {canControl && (
            <Button variant="secondary" className="mt-5" disabled={busy} onClick={() => void run(() => api('POST', `/api/servers/${server.id}/skip-restart`))}>
              {skipped ? 'Do not skip it' : 'Skip the next one'}
            </Button>
          )}
        </>
      ) : (
        <p className="text-[13px] leading-relaxed text-muted-foreground">No restart is planned. Turn the schedule on and add at least one time.</p>
      )}
      <p className="mt-6 border-t border-white/8 pt-4 text-xs leading-relaxed text-muted-foreground">Reboots of the whole machine are set in the panel's settings.</p>
    </Section>
  )
}

export default function Restarts() {
  const { server, config, reload } = useServer()
  const editable = useCan('settings.edit')
  const timezone = useStore((s) => s.host?.timezone)
  const [enabled, setEnabled] = useState(config.schedule.enabled)
  const [times, setTimes] = useState(config.schedule.times)
  const [time, setTime] = useState('')
  const [warn, setWarn] = useState(config.schedule.warnMinutes.join(', '))
  const [message, setMessage] = useState(config.schedule.message)
  const { busy, run } = useAction()

  const addTime = (e: FormEvent) => {
    e.preventDefault()
    if (!time || times.includes(time)) return
    setTimes([...times, time].sort())
    setTime('')
  }
  const save = async () => {
    const schedule = { enabled, times, warnMinutes: parseMinutes(warn), message }
    if (await run(() => api('PUT', `/api/servers/${server.id}`, { schedule }), 'Restart schedule saved.')) await reload()
  }

  return (
    <>
      <ServerHeader title="Restarts" />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Section title="Scheduled restarts" description="A daily restart keeps a server fast and up to date. Players are warned in the chat before it happens.">
          <div className="border-b border-white/8 pb-2">
            <SwitchRow
              title="Restart every day at set times"
              description='The server is stopped cleanly, then started again. It is updated first when "Update before each start" is on in its settings.'
              checked={enabled}
              onCheckedChange={setEnabled}
              disabled={!editable}
            />
          </div>

          <div className="mt-5 grid gap-5">
            <div>
              <p className="text-sm font-medium text-white">Times{timezone ? `, on the machine's clock (${timezone})` : ''}</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {times.map((t) => (
                  <li key={t} className="tabular flex h-8 items-center gap-1 rounded-full border border-white/20 bg-secondary pr-1 pl-3 text-[13px] font-medium text-white">
                    {t}
                    {editable && (
                      <button onClick={() => setTimes(times.filter((x) => x !== t))} aria-label={`Remove ${t}`} className="grid size-6 place-items-center rounded-full text-white/60 outline-none hover:bg-white/15 hover:text-white focus-visible:ring-2 focus-visible:ring-ring">
                        <XIcon className="size-3.5" />
                      </button>
                    )}
                  </li>
                ))}
                {times.length === 0 && <li className="text-[13px] text-muted-foreground">No time yet.</li>}
              </ul>
              {editable && (
                <form onSubmit={addTime} className="mt-3 flex gap-2.5">
                  <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time to add" className="w-36" />
                  <Button type="submit" variant="secondary" className="h-10" disabled={!time}>
                    <PlusIcon data-icon="inline-start" />
                    Add time
                  </Button>
                </form>
              )}
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <Field label="Warn players, minutes before" hint="Each number sends one warning: 15, 5, 1">
                {(id) => <Input id={id} value={warn} onChange={(e) => setWarn(e.target.value)} disabled={!editable} />}
              </Field>
              <Field label="Warning message" hint="{minutes} becomes the number of minutes left.">
                {(id) => <Input id={id} value={message} onChange={(e) => setMessage(e.target.value)} disabled={!editable} />}
              </Field>
            </div>
          </div>

          {editable && (
            <div className="mt-6 border-t border-white/8 pt-5">
              <Button disabled={busy} onClick={() => void save()}>
                Save schedule
              </Button>
            </div>
          )}
        </Section>

        <NextRestart />
      </div>
    </>
  )
}
