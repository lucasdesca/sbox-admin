import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/layout/Shell'
import { Button } from '@/components/ui/button'

export function NotFound() {
  return (
    <>
      <PageHeader eyebrow="404" title="Page not found" />
      <div className="surface p-8">
        <p className="text-sm text-muted-foreground">This page does not exist, or the server it belongs to was deleted.</p>
        <Button className="mt-5" nativeButton={false} render={<Link to="/" />}>
          Back to all servers
        </Button>
      </div>
    </>
  )
}
