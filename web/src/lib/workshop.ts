import type { WorkshopItem } from '@/lib/types'

/** What to call a Workshop item. `details` is undefined while loading, null when Steam did not answer. */
export const workshopTitle = (id: string, details: WorkshopItem | null | undefined) =>
  details?.title ?? (details === undefined ? 'Loading…' : details && !details.ok ? 'Not found on the Workshop' : `Item ${id}`)

/** An item's page on Steam. */
export const workshopUrl = (id: string) => `https://steamcommunity.com/sharedfiles/filedetails/?id=${id}`
