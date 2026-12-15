import { formatClock } from '@/lib/format'
import type { ConsoleLine } from '@/lib/types'

/** Lines kept on screen. The panel keeps the full day in the log file. */
const MAX_LINES = 3000

const STREAM_TONE: Record<ConsoleLine['s'], string> = {
  out: 'text-[#dbe6ff]',
  err: 'text-danger',
  cmd: 'font-medium text-white',
  ctl: 'text-brand-bright',
  upd: 'text-faint',
}

function lineTone(line: ConsoleLine): string {
  if (line.s !== 'out') return STREAM_TONE[line.s]
  if (/\berror\b|exception|failed/i.test(line.text)) return 'text-danger'
  if (/\bwarn(ing)?\b/i.test(line.text)) return 'text-warning'
  return STREAM_TONE.out
}

function lineElement(line: ConsoleLine): HTMLDivElement {
  const row = document.createElement('div')
  row.className = `flex gap-3 px-4 py-px hover:bg-white/5 ${lineTone(line)}`
  row.dataset.text = line.text.toLowerCase()
  // s&box starts its lines with its own clock: that one is shown, not a second one beside it.
  const own = line.text.match(/^(\d{2}:\d{2}:\d{2})\s+(.*)$/)
  const time = document.createElement('span')
  time.className = 'shrink-0 text-faint select-none'
  time.textContent = own ? own[1] : formatClock(line.t, true)
  const text = document.createElement('span')
  text.className = 'min-w-0 [overflow-wrap:anywhere] whitespace-pre-wrap'
  text.textContent = own ? own[2] : line.text
  row.append(time, text)
  return row
}

/**
 * The console's lines, written to the page directly instead of going through React state:
 * a busy server prints hundreds of lines a second, and each would redraw the whole list.
 */
export class ConsoleView {
  private readonly box: HTMLElement
  private filter = ''
  /** While true, the view stays scrolled to the newest line. */
  private follow = true

  constructor(box: HTMLElement) {
    this.box = box
  }

  get empty(): boolean {
    return this.box.childElementCount === 0
  }

  /** True when the newest line is in view. */
  get atBottom(): boolean {
    return this.box.scrollHeight - this.box.scrollTop - this.box.clientHeight < 30
  }

  add(line: ConsoleLine) {
    this.append(line)
    this.settle()
  }

  replace(lines: ConsoleLine[]) {
    this.box.replaceChildren()
    for (const line of lines) this.append(line)
    this.settle()
  }

  clear() {
    this.box.replaceChildren()
  }

  setFilter(text: string) {
    this.filter = text.trim().toLowerCase()
    for (const row of this.box.children as HTMLCollectionOf<HTMLElement>) row.hidden = !this.matches(row)
    this.settle()
  }

  setFollow(on: boolean) {
    this.follow = on
    this.settle()
  }

  private matches(row: HTMLElement): boolean {
    return row.dataset.text!.includes(this.filter)
  }

  private append(line: ConsoleLine) {
    const row = lineElement(line)
    row.hidden = !this.matches(row)
    this.box.append(row)
    if (this.box.childElementCount > MAX_LINES) this.box.firstElementChild!.remove()
  }

  private settle() {
    if (this.follow) this.box.scrollTop = this.box.scrollHeight
  }
}
