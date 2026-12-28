import { useState } from 'react'
import { EyeIcon, EyeOffIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

/** A field shown as dots, with an eye to read it. `onReveal` runs first, to fetch a value the page does not hold; it resolves to whether it could. */
export function SecretInput({ className, disabled, onReveal, ...props }: React.ComponentProps<typeof Input> & { onReveal?: () => Promise<boolean> }) {
  const [shown, setShown] = useState(false)
  const toggle = async () => {
    if (!shown && onReveal && !(await onReveal())) return
    setShown(!shown)
  }
  return (
    <div className="relative">
      <Input type={shown ? 'text' : 'password'} autoComplete="off" spellCheck={false} disabled={disabled} className={cn('pr-11 font-mono text-[13px]', className)} {...props} />
      {!disabled && (
        <Button variant="ghost" size="icon-sm" aria-label={shown ? 'Hide the value' : 'Show the value'} onClick={() => void toggle()} className="absolute top-1 right-1">
          {shown ? <EyeOffIcon /> : <EyeIcon />}
        </Button>
      )}
    </div>
  )
}
