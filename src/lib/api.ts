import { getToken, type SessionUser } from './session'
import type { PersistedRachaState } from './storage'

export type AuthUser = SessionUser & {
  approved: boolean
  isAppOwner: boolean
  createdAt?: number
}

export type RachaSummary = {
  id: string
  code: string
  title: string
  rev: number
  updatedAt: number
  createdAt?: number
  role?: 'owner' | 'editor'
}

export type RachaDetail = {
  id: string
  code: string
  title: string
  ownerId?: string
  rev: number
  state: PersistedRachaState
  updatedAt: number
  ownerName?: string
  canEdit?: boolean
  isOwner?: boolean
}

export type RachaEditor = {
  userId: string
  email: string
  name: string
  createdAt: number
}

export class ApiError extends Error {
  status: number
  body: unknown
  constructor(message: string, status: number, body: unknown) {
    super(message)
    this.status = status
    this.body = body
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  headers.set('Content-Type', 'application/json')
  const token = getToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const res = await fetch(path, { ...init, headers })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) {
    throw new ApiError(data.error || `Erro ${res.status}`, res.status, data)
  }
  return data
}

export function registerAccount(input: {
  name: string
  email: string
  password: string
}) {
  return request<{ token: string; user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function loginAccount(input: { email: string; password: string }) {
  return request<{ token: string; user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function fetchMe() {
  return request<{ user: AuthUser }>('/api/me')
}

export function listAdminUsers() {
  return request<{ users: AuthUser[] }>('/api/admin/users')
}

export function approveAdminUser(userId: string) {
  return request<{ user: AuthUser }>(
    `/api/admin/users/${encodeURIComponent(userId)}/approve`,
    { method: 'POST' },
  )
}

export function revokeAdminUser(userId: string) {
  return request<{ user: AuthUser }>(
    `/api/admin/users/${encodeURIComponent(userId)}/revoke`,
    { method: 'POST' },
  )
}

export function rejectAdminUser(userId: string) {
  return request<{ user: AuthUser }>(
    `/api/admin/users/${encodeURIComponent(userId)}/reject`,
    { method: 'POST' },
  )
}

export function listRachas() {
  return request<{ rachas: RachaSummary[] }>('/api/rachas')
}

export function createRacha(input: { title: string }) {
  return request<{ racha: RachaDetail }>('/api/rachas', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function renameRacha(code: string, title: string) {
  return request<{ racha: { code: string; title: string; updatedAt: number } }>(
    `/api/rachas/${code.toUpperCase()}`,
    { method: 'PATCH', body: JSON.stringify({ title }) },
  )
}

export function deleteRacha(code: string) {
  return request<{ ok: boolean }>(`/api/rachas/${code.toUpperCase()}`, { method: 'DELETE' })
}

export function fetchRacha(code: string) {
  return request<{ racha: RachaDetail }>(`/api/rachas/${code.toUpperCase()}`)
}

export function pushRachaState(
  code: string,
  state: PersistedRachaState,
  rev: number,
) {
  return request<{ racha: { code: string; rev: number; state: PersistedRachaState; updatedAt: number } }>(
    `/api/rachas/${code.toUpperCase()}/state`,
    {
      method: 'PUT',
      body: JSON.stringify({ state, rev }),
    },
  )
}

export function listRachaEditors(code: string) {
  return request<{ isOwner: boolean; editors: RachaEditor[] }>(
    `/api/rachas/${code.toUpperCase()}/editors`,
  )
}

export function addRachaEditor(code: string, email: string) {
  return request<{ editor: RachaEditor }>(`/api/rachas/${code.toUpperCase()}/editors`, {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

export function removeRachaEditor(code: string, userId: string) {
  return request<{ ok: boolean }>(
    `/api/rachas/${code.toUpperCase()}/editors/${encodeURIComponent(userId)}`,
    { method: 'DELETE' },
  )
}

export function rachaShareUrl(code: string): string {
  const url = new URL(window.location.origin + window.location.pathname)
  url.searchParams.set('racha', code.toUpperCase())
  return url.toString()
}
