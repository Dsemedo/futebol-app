const KEY = 'pelada-ws-client-id'

/** Stable per browser tab — used so reconnects don't count as extra people online. */
export function getClientId(): string {
  try {
    const existing = sessionStorage.getItem(KEY)
    if (existing) return existing
    const id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    sessionStorage.setItem(KEY, id)
    return id
  } catch {
    return `tmp-${Date.now().toString(36)}`
  }
}
