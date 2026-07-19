import { randomBytes, randomInt } from 'node:crypto'
import { getPool } from './db.js'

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

type UserRow = {
  id: string
  email: string
  name: string
  password_hash: string
  created_at: string | number
}

type RachaRow = {
  id: string
  code: string
  title: string
  owner_id: string
  state: RachaState
  rev: number
  created_at: string | number
  updated_at: string | number
}

function toMs(value: string | number): number {
  return typeof value === 'number' ? value : Number(value)
}

function mapUser(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    passwordHash: row.password_hash,
    createdAt: toMs(row.created_at),
  }
}

function mapRacha(row: RachaRow): RachaRecord {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    ownerId: row.owner_id,
    state: row.state ?? {},
    rev: row.rev,
    createdAt: toMs(row.created_at),
    updatedAt: toMs(row.updated_at),
  }
}

export function createId(): string {
  return randomBytes(12).toString('hex')
}

function generateShareCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[randomInt(alphabet.length)]
  }
  return code
}

export async function createShareCode(): Promise<string> {
  const pool = getPool()
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const code = generateShareCode()
    const existing = await pool.query('select 1 from rachas where code = $1 limit 1', [code])
    if (existing.rowCount === 0) return code
  }
  throw new Error('Não foi possível gerar código único para o racha.')
}

export async function findUserByEmail(email: string): Promise<UserRecord | undefined> {
  const result = await getPool().query<UserRow>(
    'select id, email, name, password_hash, created_at from users where email = $1 limit 1',
    [email.toLowerCase()],
  )
  return result.rows[0] ? mapUser(result.rows[0]) : undefined
}

export async function findUserById(id: string): Promise<UserRecord | undefined> {
  const result = await getPool().query<UserRow>(
    'select id, email, name, password_hash, created_at from users where id = $1 limit 1',
    [id],
  )
  return result.rows[0] ? mapUser(result.rows[0]) : undefined
}

export async function createUser(input: {
  email: string
  name: string
  passwordHash: string
}): Promise<UserRecord> {
  const user: UserRecord = {
    id: createId(),
    email: input.email.toLowerCase().trim(),
    name: input.name.trim(),
    passwordHash: input.passwordHash,
    createdAt: Date.now(),
  }
  await getPool().query(
    `insert into users (id, email, name, password_hash, created_at)
     values ($1, $2, $3, $4, $5)`,
    [user.id, user.email, user.name, user.passwordHash, user.createdAt],
  )
  return user
}

export async function listRachasForUser(userId: string): Promise<RachaRecord[]> {
  const result = await getPool().query<RachaRow>(
    `select id, code, title, owner_id, state, rev, created_at, updated_at
     from rachas
     where owner_id = $1
     order by updated_at desc`,
    [userId],
  )
  return result.rows.map(mapRacha)
}

export async function findRachaByCode(code: string): Promise<RachaRecord | undefined> {
  const result = await getPool().query<RachaRow>(
    `select id, code, title, owner_id, state, rev, created_at, updated_at
     from rachas
     where code = $1
     limit 1`,
    [code.toUpperCase()],
  )
  return result.rows[0] ? mapRacha(result.rows[0]) : undefined
}

export async function findRachaById(id: string): Promise<RachaRecord | undefined> {
  const result = await getPool().query<RachaRow>(
    `select id, code, title, owner_id, state, rev, created_at, updated_at
     from rachas
     where id = $1
     limit 1`,
    [id],
  )
  return result.rows[0] ? mapRacha(result.rows[0]) : undefined
}

export async function createRacha(input: {
  ownerId: string
  title: string
  state: RachaState
}): Promise<RachaRecord> {
  const now = Date.now()
  const racha: RachaRecord = {
    id: createId(),
    code: await createShareCode(),
    title: input.title.trim() || 'Racha',
    ownerId: input.ownerId,
    state: input.state,
    rev: 1,
    createdAt: now,
    updatedAt: now,
  }
  await getPool().query(
    `insert into rachas (id, code, title, owner_id, state, rev, created_at, updated_at)
     values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)`,
    [
      racha.id,
      racha.code,
      racha.title,
      racha.ownerId,
      JSON.stringify(racha.state),
      racha.rev,
      racha.createdAt,
      racha.updatedAt,
    ],
  )
  return racha
}

export async function updateRachaState(
  code: string,
  state: RachaState,
  expectedRev?: number,
): Promise<
  | { ok: true; racha: RachaRecord }
  | { ok: false; reason: 'not_found' | 'conflict'; racha?: RachaRecord }
> {
  const normalized = code.toUpperCase()
  const existing = await findRachaByCode(normalized)
  if (!existing) return { ok: false, reason: 'not_found' }

  if (expectedRev != null && expectedRev !== existing.rev) {
    return { ok: false, reason: 'conflict', racha: existing }
  }

  const nextRev = existing.rev + 1
  const updatedAt = Date.now()
  const result = await getPool().query<RachaRow>(
    `update rachas
     set state = $1::jsonb, rev = $2, updated_at = $3
     where code = $4 and rev = $5
     returning id, code, title, owner_id, state, rev, created_at, updated_at`,
    [JSON.stringify(state), nextRev, updatedAt, normalized, existing.rev],
  )

  if (result.rowCount === 0) {
    const current = await findRachaByCode(normalized)
    if (!current) return { ok: false, reason: 'not_found' }
    return { ok: false, reason: 'conflict', racha: current }
  }

  return { ok: true, racha: mapRacha(result.rows[0]) }
}
