export type SessionUser = {
  id: string
  email: string
  name: string
  approved?: boolean
  rejected?: boolean
  isAppOwner?: boolean
}

const TOKEN_KEY = 'meu-racha-auth-token'
const USER_KEY = 'meu-racha-auth-user'
const RACHA_KEY = 'meu-racha-active-racha'

const LEGACY_TOKEN_KEY = 'pelada-auth-token'
const LEGACY_USER_KEY = 'pelada-auth-user'
const LEGACY_RACHA_KEY = 'pelada-active-racha'

function readItem(key: string, legacyKey: string): string | null {
  try {
    const value = localStorage.getItem(key) ?? localStorage.getItem(legacyKey)
    if (value && !localStorage.getItem(key) && localStorage.getItem(legacyKey)) {
      localStorage.setItem(key, value)
      localStorage.removeItem(legacyKey)
    }
    return value
  } catch {
    return null
  }
}

export function getToken(): string | null {
  return readItem(TOKEN_KEY, LEGACY_TOKEN_KEY)
}

export function getUser(): SessionUser | null {
  try {
    const raw = readItem(USER_KEY, LEGACY_USER_KEY)
    return raw ? (JSON.parse(raw) as SessionUser) : null
  } catch {
    return null
  }
}

export function saveSession(token: string, user: SessionUser): void {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, JSON.stringify(user))
  localStorage.removeItem(LEGACY_TOKEN_KEY)
  localStorage.removeItem(LEGACY_USER_KEY)
}

export function updateSessionUser(user: SessionUser): void {
  localStorage.setItem(USER_KEY, JSON.stringify(user))
  localStorage.removeItem(LEGACY_USER_KEY)
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
  localStorage.removeItem(LEGACY_TOKEN_KEY)
  localStorage.removeItem(LEGACY_USER_KEY)
}

export function getActiveRachaCode(): string | null {
  return readItem(RACHA_KEY, LEGACY_RACHA_KEY)
}

export function setActiveRachaCode(code: string | null): void {
  if (!code) {
    localStorage.removeItem(RACHA_KEY)
    localStorage.removeItem(LEGACY_RACHA_KEY)
    return
  }
  localStorage.setItem(RACHA_KEY, code.toUpperCase())
  localStorage.removeItem(LEGACY_RACHA_KEY)
}
