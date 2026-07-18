import { getToken } from './session'
import type { PersistedPeladaState } from './storage'

export type RachaSummary = {
  id: string
  code: string
  title: string
  rev: number
  updatedAt: number
  createdAt?: number
}

export type RachaDetail = {
  id: string
  code: string
  title: string
  ownerId?: string
  rev: number
  state: PersistedPeladaState
  updatedAt: number
  ownerName?: string
  canEdit?: boolean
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
  return request<{ token: string; user: { id: string; email: string; name: string } }>(
    '/api/auth/register',
    { method: 'POST', body: JSON.stringify(input) },
  )
}

export function loginAccount(input: { email: string; password: string }) {
  return request<{ token: string; user: { id: string; email: string; name: string } }>(
    '/api/auth/login',
    { method: 'POST', body: JSON.stringify(input) },
  )
}

export function fetchMe() {
  return request<{ user: { id: string; email: string; name: string } }>('/api/me')
}

export function listRachas() {
  return request<{ rachas: RachaSummary[] }>('/api/rachas')
}

export function createRacha(input: { title: string; state?: PersistedPeladaState }) {
  return request<{ racha: RachaDetail }>('/api/rachas', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function fetchRacha(code: string) {
  return request<{ racha: RachaDetail }>(`/api/rachas/${code.toUpperCase()}`)
}

export function pushRachaState(
  code: string,
  state: PersistedPeladaState,
  rev: number,
) {
  return request<{ racha: { code: string; rev: number; state: PersistedPeladaState; updatedAt: number } }>(
    `/api/rachas/${code.toUpperCase()}/state`,
    {
      method: 'PUT',
      body: JSON.stringify({ state, rev }),
    },
  )
}

export function rachaShareUrl(code: string): string {
  const url = new URL(window.location.href)
  url.searchParams.set('racha', code.toUpperCase())
  return url.toString()
}

export function wsUrl(code: string, clientId: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  const params = new URLSearchParams({
    code: code.toUpperCase(),
    clientId,
  })
  return `${protocol}//${window.location.host}/ws?${params.toString()}`
}
