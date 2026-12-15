import { useState, type FormEvent } from 'react'
import { PlusIcon, Trash2Icon } from 'lucide-react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Field } from '@/components/form/Field'
import { PageHeader } from '@/components/layout/Shell'
import { LoadError, PageSkeleton } from '@/components/layout/States'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useAction } from '@/hooks/use-action'
import { useLoad } from '@/hooks/use-load'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { useStore } from '@/lib/store'
import type { PanelUser, Permission } from '@/lib/types'

type Permissions = Record<Permission, string>

/** What a new user may do unless changed: watch and run servers, nothing that changes their setup. */
const STARTING_PERMISSIONS: Permission[] = ['console.view', 'console.write', 'control.server']

function PermissionGrid({ all, value, onChange, disabled }: { all: Permissions; value: Permission[]; onChange: (next: Permission[]) => void; disabled?: boolean }) {
  return (
    <div className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
      {(Object.entries(all) as [Permission, string][]).map(([key, label]) => (
        <label key={key} className={disabled ? 'flex items-center gap-2.5 text-[13.5px] text-white/60' : 'flex cursor-pointer items-center gap-2.5 text-[13.5px] text-white'}>
          <Checkbox checked={value.includes(key)} disabled={disabled} onCheckedChange={(on) => onChange(on ? [...value, key] : value.filter((p) => p !== key))} />
          {label}
        </label>
      ))}
    </div>
  )
}

function UserCard({ user, all, onChanged }: { user: PanelUser; all: Permissions; onChanged: () => Promise<void> }) {
  const me = useStore((s) => s.session?.user)
  const master = user.role === 'master'
  const [permissions, setPermissions] = useState(user.permissions)
  const [password, setPassword] = useState('')
  const { busy, run } = useAction()
  const url = `/api/users/${encodeURIComponent(user.username)}`
  // Only the master may change the master's password.
  const editable = !master || me?.role === 'master'

  const save = async () => {
    const body = { password: password || undefined, permissions: master ? undefined : permissions }
    if (await run(() => api('PUT', url, body), `${user.username} saved.`)) {
      setPassword('')
      await onChanged()
    }
  }

  return (
    <section className="surface p-6">
      <header className="flex items-center gap-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white text-base font-bold text-primary-foreground uppercase">{user.username[0]}</span>
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2.5 text-base font-semibold text-white">
            <span className="truncate">{user.username}</span>
            {master && <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[11px] font-semibold text-gold">Master</span>}
            {user.username === me?.username && <span className="rounded-full border border-white/20 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">You</span>}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Added {formatDateTime(user.createdAt)}</p>
        </div>
      </header>

      <div className="mt-5 border-t border-white/8 pt-5">
        {master ? (
          <p className="text-[13px] text-muted-foreground">The master account has every permission, and cannot lose them or be deleted.</p>
        ) : (
          <PermissionGrid all={all} value={permissions} onChange={setPermissions} />
        )}
      </div>

      {editable && (
        <div className="mt-5 flex flex-wrap items-end gap-2.5 border-t border-white/8 pt-5">
          <Field label="New password" className="min-w-56 flex-1">
            {(id) => <Input id={id} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Leave empty to keep the current one" />}
          </Field>
          <Button className="h-10" disabled={busy} onClick={() => void save()}>
            Save
          </Button>
          {!master && user.username !== me?.username && (
            <ConfirmDialog
              trigger={
                <Button variant="destructive" className="h-10">
                  <Trash2Icon data-icon="inline-start" />
                  Delete
                </Button>
              }
              title={`Delete ${user.username}?`}
              description="This account can no longer log in to the panel. What it did stays in the activity."
              confirmLabel="Delete user"
              destructive
              onConfirm={async () => {
                await api('DELETE', url)
                await onChanged()
              }}
            />
          )}
        </div>
      )}
    </section>
  )
}

function AddUserDialog({ all, onAdded }: { all: Permissions; onAdded: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [permissions, setPermissions] = useState(STARTING_PERMISSIONS)
  const { busy, run } = useAction()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!(await run(() => api('POST', '/api/users', { username, password, permissions }), `${username} can now log in.`))) return
    setOpen(false)
    setUsername('')
    setPassword('')
    setPermissions(STARTING_PERMISSIONS)
    await onAdded()
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="lg">
            <PlusIcon data-icon="inline-start" />
            Add user
          </Button>
        }
      />
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>Add a panel user</DialogTitle>
            <DialogDescription>Give them the username and the password: they can change the password once logged in.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Username" hint="3 to 32 letters, digits, _ . -">
              {(id) => <Input id={id} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" required autoFocus />}
            </Field>
            <Field label="Password" hint="At least 10 characters.">
              {(id) => <Input id={id} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required minLength={10} />}
            </Field>
          </div>
          <div>
            <p className="mb-3 text-sm font-medium text-white">Permissions</p>
            <PermissionGrid all={all} value={permissions} onChange={setPermissions} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              <PlusIcon data-icon="inline-start" />
              Add user
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function Users() {
  const { data, error, reload } = useLoad<{ users: PanelUser[]; permissions: Permissions }>('/api/users')
  return (
    <>
      <PageHeader eyebrow="Panel" title="Panel users">
        {data && <AddUserDialog all={data.permissions} onAdded={reload} />}
      </PageHeader>
      {error ? (
        <LoadError message={error} onRetry={() => void reload()} />
      ) : !data ? (
        <PageSkeleton />
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          {data.users.map((u) => (
            <UserCard key={u.username} user={u} all={data.permissions} onChanged={reload} />
          ))}
        </div>
      )}
    </>
  )
}
