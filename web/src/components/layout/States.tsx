import type { ComponentType, ReactNode } from 'react'
import { CircleAlertIcon, InfoIcon, TriangleAlertIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

const TONES = {
  danger: { box: 'border-danger/30 bg-destructive/30 text-danger', icon: TriangleAlertIcon },
  warning: { box: 'border-warning/30 bg-warning/10 text-warning', icon: CircleAlertIcon },
  info: { box: 'border-brand-bright/30 bg-brand-bright/10 text-brand-bright', icon: InfoIcon },
}

/** One line that must be read: a problem, a warning, or a hint about what happens next. */
export function Notice({ tone = 'info', children, className }: { tone?: keyof typeof TONES; children: ReactNode; className?: string }) {
  const { box, icon: Icon } = TONES[tone]
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('flex items-start gap-2.5 rounded-xl border px-4 py-3 text-[13px] leading-relaxed', box, className)}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

/** A config file's list editor writes the whole file again: comments someone typed in it would be lost without a word. */
export function CommentsNotice() {
  return <Notice>This file has comments. Saving the list writes the file again without them; "Edit as text" keeps them.</Notice>
}

/** Shown where a list would be when there is nothing in it yet. */
export function EmptyState({ icon: Icon, title, children }: { icon: ComponentType<{ className?: string }>; title: string; children?: ReactNode }) {
  return (
    <div className="grid place-items-center px-6 py-12 text-center">
      <span className="grid size-11 place-items-center rounded-xl bg-white/10 text-white">
        <Icon className="size-5" />
      </span>
      <p className="mt-4 text-sm font-semibold text-white">{title}</p>
      {children && <div className="mt-1 max-w-sm text-[13px] leading-relaxed text-muted-foreground">{children}</div>}
    </div>
  )
}

/** A page could not load what it shows. */
export function LoadError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="surface">
      <EmptyState icon={TriangleAlertIcon} title="This page could not load">
        <p>{message}</p>
        {onRetry && (
          <Button variant="secondary" className="mt-5" onClick={onRetry}>
            Try again
          </Button>
        )}
      </EmptyState>
    </div>
  )
}

/** The outline of a page while its data or its code loads. */
export function PageSkeleton({ header = false }: { header?: boolean }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      {header && (
        <div className="flex min-h-[132px] flex-col justify-end gap-3 pt-10 pb-7">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-8 w-56" />
        </div>
      )}
      <div className="space-y-4">
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
    </div>
  )
}
