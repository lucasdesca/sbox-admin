import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { RefreshCwIcon, Trash2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Field, FieldGroup, SwitchRow } from '@/components/form/Field'
import { Section } from '@/components/layout/Section'
import { Notice } from '@/components/layout/States'
import { LaunchArgs } from '@/components/server/LaunchArgs'
import { fromRows, toRows } from '@/components/server/launch-args'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { useAction } from '@/hooks/use-action'
import { api } from '@/lib/api'
import { useCan } from '@/lib/store'
import type { ServerConfig } from '@/lib/types'
import { ServerHeader } from './ServerLayout'
import { useServer } from './use-server'

type TextKey = 'name' | 'hostname' | 'game' | 'map' | 'workshopCollection' | 'steamBranch' | 'installDir'
type FlagKey = 'autostart' | 'autoRestart' | 'updateOnStart'

function SettingsForm({ config, onSaved }: { config: ServerConfig; onSaved: () => Promise<void> }) {
  const editable = useCan('settings.edit')
  const [text, setText] = useState<Record<TextKey, string>>({
    name: config.name,
    hostname: config.hostname,
    game: config.game,
    map: config.map,
    workshopCollection: config.workshopCollection,
    steamBranch: config.steamBranch,
    installDir: config.installDir,
  })
  const [ports, setPorts] = useState({ port: String(config.port), queryPort: String(config.queryPort) })
  const [flags, setFlags] = useState<Record<FlagKey, boolean>>({ autostart: config.autostart, autoRestart: config.autoRestart, updateOnStart: config.updateOnStart })
  const [args, setArgs] = useState(() => toRows(config))
  // The saved token is never shown: typing replaces it, "Remove" clears it.
  const [gslt, setGslt] = useState('')
  const [removeGslt, setRemoveGslt] = useState(false)
  const { busy, run } = useAction()
  // Set by the Overview's notice about missing arguments.
  const toMissing = useLocation().state?.toMissing === true

  const input = (key: TextKey, id: string, props: React.ComponentProps<typeof Input> = {}) => (
    <Input id={id} value={text[key]} onChange={(e) => setText({ ...text, [key]: e.target.value })} disabled={!editable} {...props} />
  )
  const flag = (key: FlagKey, title: string, description: string) => (
    <SwitchRow title={title} description={description} checked={flags[key]} onCheckedChange={(on) => setFlags({ ...flags, [key]: on })} disabled={!editable} />
  )

  const save = async () => {
    const body: Record<string, unknown> = { ...text, ...flags, port: Number(ports.port), queryPort: Number(ports.queryPort), args: fromRows(args) }
    // The token is sent only when it changes: leaving the field empty keeps the saved one.
    if (removeGslt) body.gslt = ''
    else if (gslt) body.gslt = gslt
    if (await run(() => api('PUT', `/api/servers/${config.id}`, body), 'Settings saved. Restart the server to apply them.')) await onSaved()
  }

  return (
    <Section>
      <div className="grid gap-6">
        <FieldGroup title="General">
          <Field label="Name in the panel">{(id) => input('name', id)}</Field>
          <Field label="Name in the server list" hint="What players see in the game.">
            {(id) => input('hostname', id)}
          </Field>
          <Field label="Game package" hint="The game to host: its org.game ident, or a path to a .sbproj.">
            {(id) => input('game', id, { className: 'font-mono text-[13px]' })}
          </Field>
          <Field label="Map" hint="Optional. Example: facepunch.flatgrass">
            {(id) => input('map', id, { className: 'font-mono text-[13px]' })}
          </Field>
        </FieldGroup>

        <FieldGroup title="Network">
          <Field label="Game port" hint="UDP. Open it in the machine's firewall.">
            {(id) => <Input id={id} type="number" min={1024} max={65535} value={ports.port} onChange={(e) => setPorts({ ...ports, port: e.target.value })} disabled={!editable} />}
          </Field>
          <Field label="Query port" hint="UDP. Used by the server list.">
            {(id) => <Input id={id} type="number" min={1024} max={65535} value={ports.queryPort} onChange={(e) => setPorts({ ...ports, queryPort: e.target.value })} disabled={!editable} />}
          </Field>
          <Field
            label="Game server token"
            className="md:col-span-2"
            hint="Optional. With a token from steamcommunity.com/dev/managegameservers the server keeps the same Steam ID at every start."
          >
            {(id) => (
              <div className="flex gap-2">
                <Input
                  id={id}
                  type="password"
                  autoComplete="off"
                  value={removeGslt ? '' : gslt}
                  onChange={(e) => setGslt(e.target.value)}
                  disabled={!editable || removeGslt}
                  placeholder={removeGslt ? 'It is removed when you save.' : config.gsltSet ? 'Saved and hidden. Type a new token to replace it.' : 'Not set'}
                />
                {config.gsltSet && editable && (
                  <Button variant="secondary" className="h-10" onClick={() => setRemoveGslt(!removeGslt)}>
                    {!removeGslt && <Trash2Icon data-icon="inline-start" />}
                    {removeGslt ? 'Keep it' : 'Remove'}
                  </Button>
                )}
              </div>
            )}
          </Field>
        </FieldGroup>

        <FieldGroup title="Content">
          <Field label="Workshop collection" hint="The id of a Steam Workshop collection: every item in it is loaded.">
            {(id) => input('workshopCollection', id, { inputMode: 'numeric', placeholder: 'None' })}
          </Field>
          <Field label="Steam branch" hint="Leave empty for the public version.">
            {(id) => input('steamBranch', id, { placeholder: 'public' })}
          </Field>
        </FieldGroup>

        <FieldGroup title="Launch" wide>
          <LaunchArgs serverId={config.id} rows={args} onChange={setArgs} disabled={!editable} templateArgs={config.templateArgs} focusMissing={toMissing} />
          <Field label="Install folder" hint="Where the s&box server files are. The server must be stopped to change it.">
            {(id) => input('installDir', id, { className: 'font-mono text-[13px]' })}
          </Field>
        </FieldGroup>

        <FieldGroup title="Behaviour" wide className="gap-y-0">
          <div className="divide-y divide-white/8">
            {flag('autostart', 'Start with the machine', 'Also when the panel itself starts.')}
            {flag('autoRestart', 'Restart after a crash', 'Paused after 5 crashes in 10 minutes.')}
            {flag('updateOnStart', 'Update before each start', 'Runs steamcmd first, so the server is always on the latest version.')}
          </div>
        </FieldGroup>
      </div>

      {editable ? (
        <div className="mt-6 flex items-center gap-4 border-t border-white/8 pt-5">
          <Button disabled={busy} onClick={() => void save()}>
            Save settings
          </Button>
          <p className="text-xs text-muted-foreground">Changes apply the next time the server starts.</p>
        </div>
      ) : (
        <Notice className="mt-6">You may read these settings, not change them.</Notice>
      )}
    </Section>
  )
}

function ReinstallServer({ config }: { config: ServerConfig }) {
  const navigate = useNavigate()
  const reinstall = async () => {
    await api('POST', `/api/servers/${config.id}/reinstall`)
    navigate(`/server/${config.id}`)
  }
  return (
    <Section title="Reinstall this server" description="Downloads clean s&box server files. Your settings, admins, addons and game data are kept. The server must be stopped first.">
      <ConfirmDialog
        trigger={
          <Button variant="secondary">
            <RefreshCwIcon data-icon="inline-start" />
            Reinstall server
          </Button>
        }
        title={`Reinstall ${config.name}?`}
        description="Everything set in the panel is kept, and so are the config and data folders of the server. Any other file added by hand to its install folder is deleted."
        confirmLabel="Reinstall server"
        onConfirm={reinstall}
      >
        <p className="text-[13.5px] leading-snug text-muted-foreground">
          It downloads about 10 GB, and needs that much free space until it is done. If it fails, the current install stays as it is.
        </p>
      </ConfirmDialog>
    </Section>
  )
}

function DeleteServer({ config }: { config: ServerConfig }) {
  const navigate = useNavigate()
  const [deleteFiles, setDeleteFiles] = useState(false)
  const remove = async () => {
    await api('DELETE', `/api/servers/${config.id}`, { deleteFiles })
    toast.success(`${config.name} was deleted.`)
    navigate('/')
  }
  return (
    <Section title="Delete this server" description="Removes it from the panel. The server must be stopped first." className="border-danger/25">
      <ConfirmDialog
        trigger={
          <Button variant="destructive">
            <Trash2Icon data-icon="inline-start" />
            Delete server
          </Button>
        }
        title={`Delete ${config.name}?`}
        description="It is removed from the panel with its settings and its restart schedule. This cannot be undone."
        confirmLabel="Delete server"
        destructive
        onConfirm={remove}
      >
        <label className="flex cursor-pointer items-start gap-2.5 text-[13.5px] leading-snug text-white">
          <Checkbox checked={deleteFiles} onCheckedChange={setDeleteFiles} className="mt-0.5" />
          <span>
            Also delete its install folder
            <span className="mt-0.5 block text-xs text-muted-foreground">Only folders the panel created itself are deleted, never an install you pointed it to.</span>
          </span>
        </label>
      </ConfirmDialog>
    </Section>
  )
}

export default function Settings() {
  const { config, reload } = useServer()
  const canControl = useCan('control.server')
  const canDelete = useCan('servers.manage')
  // After a save the form starts again from what the panel stored (trimmed values, emptied secret fields).
  const [version, setVersion] = useState(0)
  const saved = async () => {
    await reload()
    setVersion((v) => v + 1)
  }
  return (
    <>
      <ServerHeader title="Settings" />
      <div className="space-y-4">
        <SettingsForm key={version} config={config} onSaved={saved} />
        {canControl && <ReinstallServer config={config} />}
        {canDelete && <DeleteServer config={config} />}
      </div>
    </>
  )
}
