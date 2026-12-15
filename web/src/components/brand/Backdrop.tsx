import { useState } from 'react'
import sceneVideo from '@/assets/scene.mp4'
import { cn } from '@/lib/utils'

/**
 * What is behind every page: the scene of the official s&box site (Facepunch's work), over the brand blue that
 * shows until the video plays. `hero` shows the scene in full (login, setup); in the panel it is bright behind the
 * page header and darkens under the content, so figures stay easy to read.
 */
export function Backdrop({ hero = false }: { hero?: boolean }) {
  const [ready, setReady] = useState(false)
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-brand" aria-hidden="true">
      <video
        src={sceneVideo}
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        onLoadedData={() => setReady(true)}
        onError={() => setReady(false)}
        className={cn('absolute inset-0 size-full object-cover transition-opacity duration-1000', ready ? 'opacity-100' : 'opacity-0')}
      />
      <div
        className="absolute inset-0"
        style={{
          background: hero
            ? 'linear-gradient(rgb(0 42 135 / 0) 15%, rgb(0 42 135 / 0.34) 75%)'
            : 'linear-gradient(rgb(0 42 135 / 0.12) 0, rgb(1 24 84 / 0.78) 300px, rgb(2 13 44 / 0.93) 760px)',
        }}
      />
    </div>
  )
}
