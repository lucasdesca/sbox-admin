import { Component, lazy, useCallback, useEffect, useState, type ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { LockIcon } from 'lucide-react'
import { Backdrop } from '@/components/brand/Backdrop'
import { LogoMark } from '@/components/brand/Logo'
import { PageHeader, Shell } from '@/components/layout/Shell'
import { EmptyState } from '@/components/layout/States'
import { Button } from '@/components/ui/button'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { loadSession, useCan, useStore } from '@/lib/store'
import type { Permission } from '@/lib/types'
import { Login, Setup } from '@/pages/Auth'
import { Dashboard } from '@/pages/Dashboard'
import { NotFound } from '@/pages/NotFound'

// Pages other than the first ones on screen load when they are opened.
const ServerLayout = lazy(() => import('@/pages/server/ServerLayout'))
const Overview = lazy(() => import('@/pages/server/Overview'))
const Console = lazy(() => import('@/pages/server/Console'))
const Players = lazy(() => import('@/pages/server/Players'))
const Workshop = lazy(() => import('@/pages/server/Workshop'))
const Admins = lazy(() => import('@/pages/server/Admins'))
const Restarts = lazy(() => import('@/pages/server/Restarts'))
const ServerSettings = lazy(() => import('@/pages/server/Settings'))
const Logs = lazy(() => import('@/pages/server/Logs'))
const Activity = lazy(() => import('@/pages/Activity').then((m) => ({ default: m.Activity })))
const Users = lazy(() => import('@/pages/Users').then((m) => ({ default: m.Users })))
const PanelSettings = lazy(() => import('@/pages/PanelSettings').then((m) => ({ default: m.PanelSettings })))

/** A page only some users may open. The panel refuses the requests anyway: this says why the page is empty. */
function Guard({ permission, children }: { permission: Permission; children: ReactNode }) {
  if (useCan(permission)) return children
  return (
    <>
      <PageHeader title="No access" />
      <div className="surface">
        <EmptyState icon={LockIcon} title="You do not have permission for this page">
          Ask the panel's master account to give it to you.
        </EmptyState>
      </div>
    </>
  )
}

/** Shown while the panel answers for the first time, and when it does not answer at all. */
/** Full page while the panel loads, or when it cannot be shown: a title, what happened and the way out. */
function Splash({ problem }: { problem?: { title: string; message: string; action: string; onAction: () => void } }) {
  return (
    <>
      <Backdrop hero />
      <main className="grid min-h-svh place-items-center px-5 text-center">
        <div>
          <LogoMark className={problem ? 'mx-auto size-16' : 'mx-auto size-16 animate-pulse'} />
          {problem && (
            <>
              <h1 className="mt-6 text-xl font-semibold text-white">{problem.title}</h1>
              <p className="mt-1.5 text-sm text-white/70">{problem.message}</p>
              <Button size="lg" className="mt-6" onClick={problem.onAction}>
                {problem.action}
              </Button>
            </>
          )}
        </div>
      </main>
    </>
  )
}

/** An error while drawing the page leaves a way out instead of an empty screen. */
class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <Splash
        problem={{
          title: 'Something went wrong',
          message: 'This page hit an error. Loading it again usually fixes it.',
          action: 'Reload',
          onAction: () => window.location.reload(),
        }}
      />
    )
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <Panel />
    </ErrorBoundary>
  )
}

function Panel() {
  const session = useStore((s) => s.session)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => {
    loadSession().then(
      () => setError(null),
      (e: Error) => setError(e.message),
    )
  }, [])
  useEffect(load, [load])
  const retry = () => {
    setError(null)
    load()
  }

  if (error) return <Splash problem={{ title: 'The panel does not answer', message: error, action: 'Try again', onAction: retry }} />
  if (!session) return <Splash />

  return (
    <HashRouter>
      <TooltipProvider>
        <Routes>
          {session.user ? (
            <Route element={<Shell />}>
              <Route index element={<Dashboard />} />
              <Route path="server/:id" element={<ServerLayout />}>
                <Route index element={<Overview />} />
                <Route path="console" element={<Guard permission="console.view"><Console /></Guard>} />
                <Route path="players" element={<Guard permission="console.view"><Players /></Guard>} />
                <Route path="workshop" element={<Guard permission="files.edit"><Workshop /></Guard>} />
                <Route path="admins" element={<Guard permission="files.edit"><Admins /></Guard>} />
                <Route path="restarts" element={<Restarts />} />
                <Route path="settings" element={<ServerSettings />} />
                <Route path="logs" element={<Guard permission="console.view"><Logs /></Guard>} />
              </Route>
              <Route path="activity" element={<Activity />} />
              <Route path="users" element={<Guard permission="users.manage"><Users /></Guard>} />
              <Route path="settings" element={<PanelSettings />} />
              <Route path="setup" element={<Navigate to="/" replace />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          ) : (
            <>
              <Route path="/setup" element={<Setup />} />
              <Route path="*" element={session.setupRequired ? <Setup /> : <Login />} />
            </>
          )}
        </Routes>
        <Toaster position="bottom-right" />
      </TooltipProvider>
    </HashRouter>
  )
}
