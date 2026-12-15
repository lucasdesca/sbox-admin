/** Called when the panel answers 401 to a logged-in user: the session expired or was revoked. */
let onUnauthorized: () => void = () => {}

export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn
}

export async function api<T = { ok: true }>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    // The custom header is the panel's cross-site request protection.
    headers: { 'X-SboxAdmin': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => null)
  if (res.status === 401) onUnauthorized()
  if (!res.ok) throw new Error(data?.error ?? `The panel answered ${res.status}`)
  return data as T
}
