import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'

interface Answer<T> {
  url: string
  data: T | null
  error: string | null
}

interface Loaded<T> {
  data: T | null
  error: string | null
  /** Fetches again, keeping what is on screen until the answer comes. */
  reload: () => Promise<void>
}

/** Loads one GET endpoint for a page. A new url starts over. */
export function useLoad<T>(url: string): Loaded<T> {
  const [answer, setAnswer] = useState<Answer<T>>({ url, data: null, error: null })

  const request = useCallback(
    (): Promise<Answer<T>> =>
      api<T>('GET', url).then(
        (data) => ({ url, data, error: null }),
        (e: Error) => ({ url, data: null, error: e.message }),
      ),
    [url],
  )

  useEffect(() => {
    let current = true
    void request().then((next) => {
      if (current) setAnswer(next)
    })
    return () => {
      current = false
    }
  }, [request])

  const reload = useCallback(async () => setAnswer(await request()), [request])

  // An answer to a previous url is not this page's data.
  return answer.url === url ? { data: answer.data, error: answer.error, reload } : { data: null, error: null, reload }
}
