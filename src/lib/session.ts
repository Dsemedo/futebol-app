export type SessionUser = {
  id: string
  email: string
  name: string
}

const TOKEN_KEY = 'pelada-auth-token'
const USER_KEY = 'pelada-auth-user'
const RACHA_KEY = 'pelada-active-racha'

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function getUser(): SessionUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY)
    return raw ? (JSON.parse(raw) as SessionUser) : null
  } catch {
    return null
  }
}

export function saveSession(token: string, user: SessionUser): void {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

export function getActiveRachaCode(): string | null {
  try {
    return localStorage.getItem(RACHA_KEY)
  } catch {
    return null
  }
}

export function setActiveRachaCode(code: string | null): void {
  if (!code) localStorage.removeItem(RACHA_KEY)
  else localStorage.setItem(RACHA_KEY, code.toUpperCase())
}
