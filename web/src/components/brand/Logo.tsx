import { cn } from '@/lib/utils'

const SHIELD = 'M32 2.5Q20.5 11 8.5 5C6.3 13 5.3 20 5.3 27C5.3 43 17 54 32 61C47 54 58.7 43 58.7 27C58.7 20 57.7 13 55.5 5Q43.5 11 32 2.5Z'
// "s&" set in Poppins Bold, converted to a path so the mark also works as a favicon.
const LETTERS = 'M21.07 38.24Q19.09 38.24 17.56 37.56Q16.02 36.89 15.13 35.71Q14.23 34.54 14.13 33.08L18.69 33.08Q18.77 33.86 19.42 34.35Q20.07 34.84 21.01 34.84Q21.88 34.84 22.35 34.49Q22.82 34.16 22.82 33.62Q22.82 32.97 22.15 32.66Q21.47 32.35 19.96 31.97Q18.34 31.6 17.26 31.17Q16.18 30.76 15.4 29.85Q14.61 28.95 14.61 27.41Q14.61 26.12 15.33 25.04Q16.04 23.98 17.44 23.36Q18.82 22.74 20.74 22.74Q23.58 22.74 25.21 24.14Q26.84 25.55 27.09 27.87L22.82 27.87Q22.71 27.09 22.14 26.63Q21.55 26.17 20.61 26.17Q19.8 26.17 19.36 26.48Q18.93 26.79 18.93 27.33Q18.93 27.98 19.63 28.3Q20.31 28.63 21.77 28.95Q23.44 29.38 24.49 29.8Q25.55 30.22 26.35 31.15Q27.14 32.08 27.17 33.65Q27.17 34.97 26.43 36.01Q25.68 37.05 24.3 37.64Q22.9 38.24 21.07 38.24M49.87 38.02L44.5 38.02L42.75 36.32Q40.13 38.32 36.48 38.32Q34.29 38.32 32.67 37.6Q31.06 36.89 30.18 35.57Q29.3 34.27 29.3 32.51Q29.3 30.73 30.26 29.28Q31.22 27.84 33.13 26.93Q32.43 26.06 32.14 25.26Q31.84 24.47 31.84 23.52Q31.84 22.17 32.54 21.07Q33.24 19.96 34.58 19.32Q35.92 18.69 37.75 18.69Q39.61 18.69 40.91 19.37Q42.21 20.04 42.85 21.17Q43.5 22.31 43.45 23.66L39.1 23.66Q39.13 22.93 38.73 22.53Q38.35 22.15 37.7 22.15Q37.05 22.15 36.62 22.52Q36.19 22.9 36.19 23.5Q36.19 24.06 36.54 24.68Q36.91 25.31 37.7 26.12L42.31 30.62Q42.37 30.49 42.47 30.3Q42.56 30.11 42.67 29.87L43.66 28.17L48.28 28.17L46.99 30.52Q46.26 32.11 45.31 33.54L49.87 38.02M36.7 34.59Q38.51 34.59 39.91 33.57L35.7 29.49Q33.76 30.49 33.76 32.19Q33.76 33.21 34.56 33.9Q35.35 34.59 36.7 34.59'

/** The sboxAdmin mark: a white shield with "s&" cut out of it, so the letters take the colour of what is behind. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('size-9 shrink-0 drop-shadow-[0_6px_18px_rgb(4_30_90/0.45)]', className)} aria-hidden="true">
      <path d={SHIELD + LETTERS} fill="#fff" fillRule="evenodd" />
    </svg>
  )
}

/** The mark followed by the rest of the name, so the whole reads "s&boxAdmin". */
export function Logo({ className, markClassName }: { className?: string; markClassName?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 text-[22px] leading-none text-white', className)}>
      <LogoMark className={markClassName} />
      <span>
        <span className="font-bold">box</span>
        <span className="font-normal text-white/80">Admin</span>
      </span>
    </span>
  )
}
