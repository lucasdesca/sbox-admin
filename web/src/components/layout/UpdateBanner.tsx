import { useState } from 'react'
import { ArrowUpCircleIcon, CircleCheckIcon, ExternalLinkIcon, LoaderCircleIcon, TriangleAlertIcon, XIcon } from 'lucide-react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { refreshUpdate, useStore } from '@/lib/store'
import type { PanelUpdate } from '@/lib/types'

const STEP_LABEL: Record<NonNullable<PanelUpdate['progress']>['step'], string> = {
  downloading: 'Downloading the new version',
  installing: 'Installing',
  restarting: 'Restarting the panel',
}

/** The browser remembers, per version, that the "updated" note was closed. */
const DISMISSED_KEY = 'sboxadmin-updated-dismissed'

function WhatsNew({ url }: { url: string | null | undefined }) {
  if (!url) return null
  return (
    <Button variant="ghost" nativeButton={false} render={<a href={url} target="_blank" rel="noreferrer" />}>
      What's new
      <ExternalLinkIcon data-icon="inline-end" />
    </Button>
  )
}

/**
 * Top of every page, for users who may change panel settings: a newer sboxAdmin is out and the button that installs it,
 * its progress, or, for a week after an update, which version now runs.
 */
export function UpdateBanner() {
  const update = useStore((s) => s.update)
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISSED_KEY))
  if (!update) return null
  const { latest, progress, error, updated, current } = update

  if (updated && !update.available && !progress && dismissed !== current) {
    const dismiss = () => {
      localStorage.setItem(DISMISSED_KEY, current)
      setDismissed(current)
    }
    return (
      <div role="status" className="surface mt-6 flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
        <CircleCheckIcon className="size-5 shrink-0 text-success" />
        <div className="min-w-0 flex-1 basis-72">
          <p className="text-sm font-semibold text-white">sboxAdmin was updated to {current}</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            From {updated.from}, on {formatDateTime(updated.at)}.
          </p>
        </div>
        <WhatsNew url={latest?.version === current ? latest.url : null} />
        <Button variant="ghost" size="icon" aria-label="Close" onClick={dismiss}>
          <XIcon />
        </Button>
      </div>
    )
  }

  if (!latest || (!update.available && !progress)) return null

  if (progress) {
    return (
      <div role="status" className="surface mt-6 px-5 py-4">
        <div className="flex items-center gap-3.5">
          <LoaderCircleIcon className="size-5 shrink-0 animate-spin text-brand-bright" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white">Updating sboxAdmin to {latest.version}</p>
            <p className="tabular mt-0.5 text-[13px] text-muted-foreground">
              {STEP_LABEL[progress.step]}
              {progress.percent !== null && ` · ${progress.percent}%`}. This page comes back by itself.
            </p>
          </div>
        </div>
        {progress.percent !== null && <Progress value={progress.percent} className="mt-3.5" />}
      </div>
    )
  }

  return (
    <div className="surface mt-6 flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
      {error ? <TriangleAlertIcon className="size-5 shrink-0 text-danger" /> : <ArrowUpCircleIcon className="size-5 shrink-0 text-brand-bright" />}
      <div className="min-w-0 flex-1 basis-72">
        <p className="text-sm font-semibold text-white">sboxAdmin {latest.version} is available</p>
        <p className="mt-0.5 text-[13px] text-muted-foreground">
          {error ?? (update.canInstall ? `This panel runs ${update.current}.` : `This panel runs ${update.current} and was not set up by the installer: update it by hand.`)}
        </p>
      </div>
      <WhatsNew url={latest.url} />
      {update.canInstall && (
        <ConfirmDialog
          trigger={<Button>{error ? 'Try again' : 'Update now'}</Button>}
          title={`Update sboxAdmin to ${latest.version}?`}
          description="The panel restarts. Running servers are stopped cleanly, and those set to start with the machine come back on their own. It takes a few minutes."
          confirmLabel="Update now"
          onConfirm={async () => {
            await api('POST', '/api/update/install')
            await refreshUpdate()
          }}
        />
      )}
    </div>
  )
}
