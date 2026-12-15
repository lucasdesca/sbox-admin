import { useState } from 'react'
import { toast } from 'sonner'

/**
 * Runs a request started by a button: `busy` while it runs, a toast with the panel's message when it fails,
 * and `done` as a toast when it succeeds. Resolves to whether it succeeded.
 */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const run = async (action: () => Promise<unknown>, done?: string): Promise<boolean> => {
    setBusy(true)
    try {
      await action()
      if (done) toast.success(done)
      return true
    } catch (e) {
      toast.error((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, run }
}
