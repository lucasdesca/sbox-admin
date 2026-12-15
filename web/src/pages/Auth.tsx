import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Backdrop } from '@/components/brand/Backdrop'
import { Logo } from '@/components/brand/Logo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { formatSetupCode } from '@/lib/format'
import { loadSession, useStore } from '@/lib/store'

/** The full blue scene with the big logo, shared by the login and setup forms. */
function AuthScreen({ title, lead, children, footer }: { title: string; lead: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <>
      <Backdrop hero />
      <main className="grid min-h-svh place-items-center px-5 py-10">
        <div className="w-full max-w-[400px]">
          <Logo className="mb-8 flex justify-center gap-2 text-[50px] tracking-tight" markClassName="size-[76px]" />
          <div className="glass rounded-2xl border border-white/15 p-7 shadow-2xl shadow-[#021032]/50">
            <h1 className="text-xl font-semibold text-white">{title}</h1>
            <p className="mt-1 mb-6 text-sm text-white/75">{lead}</p>
            {children}
          </div>
          {footer && <p className="mt-5 text-center text-sm text-white/80">{footer}</p>}
        </div>
      </main>
    </>
  )
}

function Field({ id, label, hint, ...props }: { id: string; label: string; hint?: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...props} />
      {hint && <p className="text-xs leading-relaxed text-white/65">{hint}</p>}
    </div>
  )
}

/** Sends a form to the panel, then loads the session it opened. */
function useAuthForm(url: string, check?: (form: FormData) => string | null) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const problem = check?.(form)
    if (problem) return void toast.error(problem)
    setBusy(true)
    try {
      await api('POST', url, Object.fromEntries(form))
      await loadSession()
      navigate('/', { replace: true })
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return { busy, submit }
}

const linkClass = 'font-medium text-white underline decoration-white/40 underline-offset-4 hover:decoration-white'

export function Login() {
  const { busy, submit } = useAuthForm('/api/login')
  return (
    <AuthScreen
      title="Welcome back"
      lead="Log in to manage your s&box servers."
      footer={
        <>
          Lost your password?{' '}
          <Link to="/setup" className={linkClass}>
            Use a setup code
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="grid gap-4">
        <Field id="login-user" name="username" label="Username" autoComplete="username" required autoFocus />
        <Field id="login-pass" name="password" label="Password" type="password" autoComplete="current-password" required />
        <Button type="submit" size="lg" className="mt-2" disabled={busy}>
          Log in
        </Button>
      </form>
    </AuthScreen>
  )
}

export function Setup() {
  const session = useStore((s) => s.session)
  const first = session?.setupRequired ?? false
  const windows = session?.platform === 'win32'
  const command = windows ? 'sboxAdmin.cmd new-code (terminal in the sboxAdmin folder)' : 'sudo sbox-admin new-code'
  const [code, setCode] = useState('')
  const { busy, submit } = useAuthForm('/api/setup', (form) => {
    const same = form.get('password') === form.get('confirm')
    form.delete('confirm')
    return same ? null : 'The two passwords are different.'
  })
  return (
    <AuthScreen
      title={first ? 'Set up your panel' : 'Reset the master account'}
      lead={first ? `Enter the code shown ${windows ? 'in the sboxAdmin window' : 'by the installer'}, then create the master account.` : 'Enter a new setup code, then choose the master username and password again.'}
      footer={
        !first && (
          <Link to="/" className={linkClass}>
            Back to login
          </Link>
        )
      }
    >
      <form onSubmit={submit} className="grid gap-4">
        <Field
          id="setup-code"
          name="code"
          label="Setup code"
          placeholder="XXXX-XXXX"
          value={code}
          onChange={(e) => setCode(formatSetupCode(e.target.value))}
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          required
          autoFocus
          className="h-12 text-center font-mono text-lg tracking-[0.25em] uppercase"
          hint={`${first ? 'Lost it? Run' : 'Get one on the machine:'} ${command}`}
        />
        <Field id="setup-user" name="username" label="Master username" autoComplete="username" required />
        <Field id="setup-pass" name="password" label="Password" type="password" autoComplete="new-password" minLength={10} required hint="10 characters or more." />
        <Field id="setup-confirm" name="confirm" label="Password again" type="password" autoComplete="new-password" required />
        <Button type="submit" size="lg" className="mt-2" disabled={busy}>
          {first ? 'Create the master account' : 'Reset the master account'}
        </Button>
      </form>
    </AuthScreen>
  )
}
