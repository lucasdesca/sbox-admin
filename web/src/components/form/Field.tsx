import { useId, type ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

/** A labelled control with an optional hint under it. `children` receives the id to put on the control. */
export function Field({ label, hint, className, children }: { label: string; hint?: ReactNode; className?: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className={cn('grid content-start gap-2', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint && <p className="text-xs leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** A setting that is on or off: what it does on the left, the switch on the right. */
export function SwitchRow({
  title,
  description,
  checked,
  onCheckedChange,
  disabled,
}: {
  title: string
  description?: ReactNode
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
}) {
  return (
    <label className={cn('flex items-center gap-4 py-3', disabled ? 'cursor-not-allowed' : 'cursor-pointer')}>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-white">{title}</span>
        {description && <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{description}</span>}
      </span>
      <Switch checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
    </label>
  )
}

/** A titled group of fields inside a form, on two columns unless `wide`. */
export function FieldGroup({ title, wide = false, children, className }: { title: string; wide?: boolean; children: ReactNode; className?: string }) {
  const id = useId()
  return (
    <div role="group" aria-labelledby={id} className={cn('grid gap-x-5 gap-y-4 border-t border-white/8 pt-5 first:border-0 first:pt-0', !wide && 'md:grid-cols-2', className)}>
      <p id={id} className={cn('eyebrow', !wide && 'md:col-span-2')}>
        {title}
      </p>
      {children}
    </div>
  )
}
