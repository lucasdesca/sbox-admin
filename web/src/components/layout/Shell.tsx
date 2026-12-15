import { Suspense, type ReactNode } from 'react'
import { Outlet } from 'react-router-dom'
import { Backdrop } from '@/components/brand/Backdrop'
import { Sidebar } from './Sidebar'
import { UpdateBanner } from './UpdateBanner'
import { PageSkeleton } from './States'

/** The panel once logged in: the scene, the sidebar, and the current page. */
export function Shell() {
  return (
    <>
      <Backdrop />
      <Sidebar />
      <main className="min-h-svh pl-[268px]">
        <div className="mx-auto max-w-[1320px] px-8 pb-16">
          <UpdateBanner />
          <Suspense fallback={<PageSkeleton header />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
    </>
  )
}

/** Top of a page, sitting on the blue: a small label, the title, and the page's main actions. */
export function PageHeader({ eyebrow, title, children }: { eyebrow?: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex min-h-[132px] flex-wrap items-end justify-between gap-x-6 gap-y-4 pt-10 pb-7">
      {/* The title keeps room for itself: on a narrow window the actions go under it. */}
      <div className="min-w-0 flex-1 basis-72">
        {eyebrow && <p className="mb-2 text-[11px] font-semibold tracking-[0.14em] text-white/70 uppercase">{eyebrow}</p>}
        <h1 className="truncate text-[30px] leading-tight font-semibold text-white">{title}</h1>
      </div>
      {children && <div className="flex shrink-0 items-center gap-2.5">{children}</div>}
    </header>
  )
}
