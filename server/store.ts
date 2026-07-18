import { randomBytes, randomInt } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = join(__dirname, '../data')
const STORE_PATH = join(DATA_DIR, 'store.json')

export type UserRecord = {
  id: string
  email: string
  name: string
  passwordHash: string
  createdAt: number
}

export type RachaState = Record<string, unknown>

export type RachaRecord = {
  id: string
  code: string
  title: string
  ownerId: string
  state: RachaState
  rev: number
  createdAt: number
  updatedAt: number
}

type StoreFile = {
  users: UserRecord[]
  rachas: RachaRecord[]
}

const emptyStore = (): StoreFile => ({ users: [], rachas: [] })

function ensureStore(): StoreFile {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true })
  if (!existsSync(STORE_PATH)) {
    writeFileSync(STORE_PATH, JSON.stringify(emptyStore(), null, 2))
    return emptyStore()
  }
  try {
    return JSON.parse(readFileSync(STORE_PATH, 'utf8')) as StoreFile
  } catch {
    return emptyStore()
  }
}

let cache = ensureStore()

function persist() {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true })
  writeFileSync(STORE_PATH, JSON.stringify(cache, null, 2))
}

export function createId(): string {
  return randomBytes(12).toString('hex')
}

export function createShareCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[randomInt(alphabet.length)]
  }
  if (cache.rachas.some((r) => r.code === code)) return createShareCode()
  return code
}

export function findUserByEmail(email: string): UserRecord | undefined {
  return cache.users.find((u) => u.email === email.toLowerCase())
}

export function findUserById(id: string): UserRecord | undefined {
  return cache.users.find((u) => u.id === id)
}

export function createUser(input: {
  email: string
  name: string
  passwordHash: string
}): UserRecord {
  const user: UserRecord = {
    id: createId(),
    email: input.email.toLowerCase().trim(),
    name: input.name.trim(),
    passwordHash: input.passwordHash,
    createdAt: Date.now(),
  }
  cache.users.push(user)
  persist()
  return user
}

export function listRachasForUser(userId: string): RachaRecord[] {
  return cache.rachas
    .filter((r) => r.ownerId === userId)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export function findRachaByCode(code: string): RachaRecord | undefined {
  return cache.rachas.find((r) => r.code === code.toUpperCase())
}

export function findRachaById(id: string): RachaRecord | undefined {
  return cache.rachas.find((r) => r.id === id)
}

export function createRacha(input: {
  ownerId: string
  title: string
  state: RachaState
}): RachaRecord {
  const now = Date.now()
  const racha: RachaRecord = {
    id: createId(),
    code: createShareCode(),
    title: input.title.trim() || 'Racha',
    ownerId: input.ownerId,
    state: input.state,
    rev: 1,
    createdAt: now,
    updatedAt: now,
  }
  cache.rachas.push(racha)
  persist()
  return racha
}

export function updateRachaState(
  code: string,
  state: RachaState,
  expectedRev?: number,
): { ok: true; racha: RachaRecord } | { ok: false; reason: 'not_found' | 'conflict'; racha?: RachaRecord } {
  const racha = findRachaByCode(code)
  if (!racha) return { ok: false, reason: 'not_found' }
  if (expectedRev != null && expectedRev !== racha.rev) {
    return { ok: false, reason: 'conflict', racha }
  }
  racha.state = state
  racha.rev += 1
  racha.updatedAt = Date.now()
  persist()
  return { ok: true, racha }
}
