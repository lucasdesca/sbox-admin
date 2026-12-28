import { ExternalLinkIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { TemplateArg } from '@/lib/types'

/** What a template says about one of its arguments: what it is for and where to get its value. */
export function ArgHelp({ arg }: { arg: TemplateArg }) {
  return (
    <div className="grid justify-items-start gap-2">
      <p className="text-xs leading-relaxed text-muted-foreground">
        {arg.help}
        {arg.required && ' The server does not start without it.'}
      </p>
      {arg.link && (
        <Button variant="secondary" size="sm" nativeButton={false} render={<a href={arg.link.url} target="_blank" rel="noopener noreferrer" />}>
          <ExternalLinkIcon data-icon="inline-start" />
          {arg.link.label}
        </Button>
      )}
    </div>
  )
}
