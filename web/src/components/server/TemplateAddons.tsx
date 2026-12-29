import { useState } from 'react'
import { ExternalLinkIcon } from 'lucide-react'
import { WorkshopPicture } from '@/components/server/WorkshopPicture'
import { Checkbox } from '@/components/ui/checkbox'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useLoad } from '@/hooks/use-load'
import type { TemplateAddon, WorkshopItem } from '@/lib/types'
import { workshopTitle, workshopUrl } from '@/lib/workshop'

/** The Workshop addons a template puts forward, to tick in the form that holds them. */
export function TemplateAddons({ addons }: { addons: TemplateAddon[] }) {
  const [picked, setPicked] = useState(() => addons.filter((a) => a.default).map((a) => a.id))
  // Titles and pictures come from Steam through the panel. Without them the ids are still listed.
  const { data, error } = useLoad<Record<string, WorkshopItem | null>>(`/api/workshop?ids=${addons.map((a) => a.id).join(',')}`)

  return (
    <fieldset className="min-w-0">
      <legend className="float-left mb-2 flex w-full items-baseline justify-between text-sm font-medium">
        Workshop addons
        <span className="tabular text-xs font-normal text-muted-foreground">{picked.length} selected</span>
      </legend>
      <div className="clear-both -mx-1 grid max-h-[min(24rem,calc(100dvh-16rem))] gap-2 overflow-y-auto p-1">
        {addons.map(({ id }) => {
          const details = error ? null : data?.[id]
          const title = workshopTitle(id, details)
          return (
            <label key={id} className="relative flex cursor-pointer items-center gap-3 rounded-lg border bg-white/4 p-2 transition-colors hover:bg-white/8 has-data-checked:border-white/35">
              <Tooltip>
                <TooltipTrigger
                  render={<a href={workshopUrl(id)} target="_blank" rel="noopener noreferrer" aria-label={`View ${title} on Workshop`} />}
                  className="group relative shrink-0 overflow-hidden rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <WorkshopPicture details={details} />
                  <span className="absolute inset-0 grid place-items-center bg-black/45 text-white opacity-0 backdrop-blur-xs transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                    <ExternalLinkIcon className="size-5" />
                  </span>
                </TooltipTrigger>
                <TooltipContent>View on Workshop</TooltipContent>
              </Tooltip>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-white">{title}</span>
              <Checkbox aria-label={title} name="workshop" value={id} checked={picked.includes(id)} onCheckedChange={(on) => setPicked(on ? [...picked, id] : picked.filter((x) => x !== id))} className="mr-1" />
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
