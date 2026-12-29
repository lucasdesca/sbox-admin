import { PackageIcon } from 'lucide-react'
import type { WorkshopItem } from '@/lib/types'

/** A Workshop item's picture on Steam. `details` is undefined while loading, null when Steam did not answer. */
export function WorkshopPicture({ details }: { details: WorkshopItem | null | undefined }) {
  if (details?.preview) return <img src={details.preview} alt="" className="size-12 shrink-0 rounded-lg border object-cover" />
  return (
    <span className="grid size-12 shrink-0 place-items-center rounded-lg border bg-white/6 text-faint">
      <PackageIcon className="size-5" />
    </span>
  )
}
