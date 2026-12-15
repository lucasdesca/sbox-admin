import { CalendarClockIcon, ChevronDownIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { Range } from '@/lib/history'

/** The period a chart covers, chosen from a short menu. */
export function RangeSelect({ ranges, value, onChange }: { ranges: Range[]; value: Range; onChange: (range: Range) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="sm" aria-label={`Period: last ${value.label}`}>
            <CalendarClockIcon data-icon="inline-start" />
            Last {value.label}
            <ChevronDownIcon className="text-white/60" />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuRadioGroup value={value.label} onValueChange={(label) => onChange(ranges.find((r) => r.label === label) ?? value)}>
          {ranges.map((r) => (
            <DropdownMenuRadioItem key={r.label} value={r.label} closeOnClick>
              Last {r.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
