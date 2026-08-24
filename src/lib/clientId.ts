const KEY = 'meu-racha-client-id'
const LEGACY_KEY = 'pelada-ws-client-id'

/** Stable per browser tab — used so reconnects don't count as extra people online. */
export function getClientId(): string {
  try {
    const existing =
      sessionStorage.getItem(KEY) ?? sessionStorage.getItem(LEGACY_KEY)
    if (existing) {
      if (!sessionStorage.getItem(KEY)) {
        sessionStorage.setItem(KEY, existing)
        sessionStorage.removeItem(LEGACY_KEY)
      }
      return existing
    }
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
