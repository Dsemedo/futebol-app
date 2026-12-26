import { randomBytes, randomInt } from 'node:crypto'
import { queryWithRetry, withDbRetry } from './db.js'

export type UserRecord = {
  id: string
  email: string
  name: string
  passwordHash: string
  createdAt: number
  approved: boolean
  rejected: boolean
}

export type PublicUser = {
  id: string
  email: string
  name: string
  approved: boolean
  rejected: boolean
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

export type RachaViewRecord = RachaRecord & {
  ownerName: string
  canEdit: boolean
}

type UserRow = {
  id: string
  email: string
  name: string
  password_hash: string
  created_at: string | number
  approved: boolean
  rejected_at: string | number | null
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

type RachaViewRow = RachaRow & {
  owner_name: string | null
  can_edit: boolean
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
    approved: Boolean(row.approved),
    rejected: !row.approved && row.rejected_at != null,
  }
}

export function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    approved: user.approved,
    rejected: user.rejected,
    createdAt: user.createdAt,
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
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const code = generateShareCode()
    const existing = await queryWithRetry('select 1 from rachas where code = $1 limit 1', [code])
    if (existing.rowCount === 0) return code
  }
  throw new Error('Não foi possível gerar código único para o racha.')
}

const USER_SELECT =
  'id, email, name, password_hash, created_at, approved, rejected_at'

export async function findUserByEmail(email: string): Promise<UserRecord | undefined> {
  const result = await queryWithRetry<UserRow>(
    `select ${USER_SELECT} from users where email = $1 limit 1`,
    [email.toLowerCase()],
  )
  return result.rows[0] ? mapUser(result.rows[0]) : undefined
}

export async function findUserById(id: string): Promise<UserRecord | undefined> {
  const result = await queryWithRetry<UserRow>(
    `select ${USER_SELECT} from users where id = $1 limit 1`,
    [id],
  )
  return result.rows[0] ? mapUser(result.rows[0]) : undefined
}

export async function createUser(input: {
  email: string
  name: string
  passwordHash: string
  approved?: boolean
}): Promise<UserRecord> {
  const user: UserRecord = {
    id: createId(),
    email: input.email.toLowerCase().trim(),
    name: input.name.trim(),
    passwordHash: input.passwordHash,
    createdAt: Date.now(),
    approved: input.approved ?? true,
    rejected: false,
  }
  await queryWithRetry(
    `insert into users (id, email, name, password_hash, created_at, approved)
     values ($1, $2, $3, $4, $5, $6)`,
    [user.id, user.email, user.name, user.passwordHash, user.createdAt, user.approved],
  )
  return user
}

export type AdminUserRachaItem = {
  id: string
  code: string
  title: string
  role: 'owner' | 'editor'
  playersCount: number
  matchesCount: number
  collaboratorsCount: number
  updatedAt: number
}

export type AdminUserOverview = PublicUser & {
  ownedRachasCount: number
  collaboratorRachasCount: number
  totalPlayersInOwnedRachas: number
  rachas: AdminUserRachaItem[]
}

export type AdminOverviewStats = {
  totalUsers: number
  ownersCount: number
  collaboratorsCount: number
  totalRachas: number
  totalPlayersAcrossRachas: number
  totalMatchesAcrossRachas: number
}

export async function getAdminOverview(): Promise<{
  stats: AdminOverviewStats
  users: AdminUserOverview[]
}> {
  const [usersRes, rachasRes, editorsRes] = await withDbRetry(async (pool) => {
    const users = await pool.query<UserRow>(`select ${USER_SELECT} from users order by created_at desc`)
    const rachas = await pool.query<RachaRow>(
      `select id, code, title, owner_id, state, rev, created_at, updated_at
       from rachas
       order by updated_at desc`,
    )
    const editors = await pool.query<{ racha_id: string; user_id: string; created_at: string | number }>(
      `select racha_id, user_id, created_at from racha_editors`,
    )
    return [users, rachas, editors] as const
  })

  const users = usersRes.rows.map((row) => toPublicUser(mapUser(row)))
  const rachas = rachasRes.rows.map(mapRacha)
  const editors = editorsRes.rows

  const editorsByRacha = new Map<string, string[]>()
  const rachaIdsByEditor = new Map<string, string[]>()
  for (const e of editors) {
    const rList = editorsByRacha.get(e.racha_id) ?? []
    rList.push(e.user_id)
    editorsByRacha.set(e.racha_id, rList)

    const uList = rachaIdsByEditor.get(e.user_id) ?? []
    uList.push(e.racha_id)
    rachaIdsByEditor.set(e.user_id, uList)
  }

  const rachaById = new Map<string, RachaRecord>()
  const ownedByUser = new Map<string, RachaRecord[]>()
  let totalPlayersAcrossRachas = 0
  let totalMatchesAcrossRachas = 0

  const rachaMeta = new Map<string, { playersCount: number; matchesCount: number; collaboratorsCount: number }>()

  for (const r of rachas) {
    rachaById.set(r.id, r)
    const list = ownedByUser.get(r.ownerId) ?? []
    list.push(r)
    ownedByUser.set(r.ownerId, list)

    const playersArr = Array.isArray((r.state as { players?: unknown[] })?.players)
      ? ((r.state as { players: unknown[] }).players)
      : []
    const historyArr = Array.isArray((r.state as { history?: unknown[] })?.history)
      ? ((r.state as { history: unknown[] }).history)
      : []
    const playersCount = playersArr.length
    const matchesCount = historyArr.length
    const collaboratorsCount = (editorsByRacha.get(r.id) ?? []).length

    totalPlayersAcrossRachas += playersCount
    totalMatchesAcrossRachas += matchesCount
    rachaMeta.set(r.id, { playersCount, matchesCount, collaboratorsCount })
  }

  let ownersCount = 0
  let collaboratorsCount = 0

  const userOverviews: AdminUserOverview[] = users.map((u) => {
    const owned = ownedByUser.get(u.id) ?? []
    const collabIds = rachaIdsByEditor.get(u.id) ?? []
    const collabRachas = collabIds
      .map((id) => rachaById.get(id))
      .filter((r): r is RachaRecord => Boolean(r))

    if (owned.length > 0) ownersCount += 1
    if (collabRachas.length > 0) collaboratorsCount += 1

    let totalPlayersInOwnedRachas = 0
    const items: AdminUserRachaItem[] = []

    for (const r of owned) {
      const meta = rachaMeta.get(r.id) ?? { playersCount: 0, matchesCount: 0, collaboratorsCount: 0 }
      totalPlayersInOwnedRachas += meta.playersCount
      items.push({
        id: r.id,
        code: r.code,
        title: r.title,
        role: 'owner',
        playersCount: meta.playersCount,
        matchesCount: meta.matchesCount,
        collaboratorsCount: meta.collaboratorsCount,
        updatedAt: r.updatedAt,
      })
    }

    for (const r of collabRachas) {
      const meta = rachaMeta.get(r.id) ?? { playersCount: 0, matchesCount: 0, collaboratorsCount: 0 }
      items.push({
        id: r.id,
        code: r.code,
        title: r.title,
        role: 'editor',
        playersCount: meta.playersCount,
        matchesCount: meta.matchesCount,
        collaboratorsCount: meta.collaboratorsCount,
        updatedAt: r.updatedAt,
      })
    }

    return {
      ...u,
      ownedRachasCount: owned.length,
      collaboratorRachasCount: collabRachas.length,
      totalPlayersInOwnedRachas,
      rachas: items,
    }
  })

  return {
    stats: {
      totalUsers: users.length,
      ownersCount,
      collaboratorsCount,
      totalRachas: rachas.length,
      totalPlayersAcrossRachas,
      totalMatchesAcrossRachas,
    },
    users: userOverviews,
  }
}

export async function listUsersForAdmin(): Promise<PublicUser[]> {
  const result = await queryWithRetry<UserRow>(
    `select ${USER_SELECT} from users
     order by approved asc, created_at desc`,
  )
  return result.rows.map((row) => toPublicUser(mapUser(row)))
}

/** Accept (true) or send back to pending (false). Always clears a previous rejection. */
export async function setUserApproved(
  userId: string,
  approved: boolean,
): Promise<PublicUser | undefined> {
  const result = await queryWithRetry<UserRow>(
    `update users set approved = $2, rejected_at = null
     where id = $1
     returning ${USER_SELECT}`,
    [userId, approved],
  )
  return result.rows[0] ? toPublicUser(mapUser(result.rows[0])) : undefined
}

export async function rejectUser(userId: string): Promise<PublicUser | undefined> {
  const result = await queryWithRetry<UserRow>(
    `update users set approved = false, rejected_at = $2
     where id = $1
     returning ${USER_SELECT}`,
    [userId, Date.now()],
  )
  return result.rows[0] ? toPublicUser(mapUser(result.rows[0])) : undefined
}

/** Hard-delete. Cascades owned rachas and editor memberships (see schema.sql). */
export async function deleteUser(userId: string): Promise<boolean> {
  const result = await queryWithRetry('delete from users where id = $1', [userId])
  return (result.rowCount ?? 0) > 0
}

export type RachaAccessRole = 'owner' | 'editor'

export type RachaWithRole = RachaRecord & { role: RachaAccessRole }

export type EditorRecord = {
  userId: string
  email: string
  name: string
  createdAt: number
}

export async function listRachasForUser(userId: string): Promise<RachaWithRole[]> {
  const result = await queryWithRetry<RachaRow & { role: RachaAccessRole }>(
    `select * from (
       select id, code, title, owner_id, state, rev, created_at, updated_at, 'owner'::text as role
       from rachas
       where owner_id = $1
       union all
       select r.id, r.code, r.title, r.owner_id, r.state, r.rev, r.created_at, r.updated_at, 'editor'::text as role
       from rachas r
       inner join racha_editors e on e.racha_id = r.id
       where e.user_id = $1
     ) t
     order by updated_at desc`,
    [userId],
  )
  return result.rows.map((row) => ({ ...mapRacha(row), role: row.role }))
}

export async function userCanEditRacha(
  racha: RachaRecord,
  userId: string,
): Promise<boolean> {
  if (racha.ownerId === userId) return true
  const result = await queryWithRetry(
    'select 1 from racha_editors where racha_id = $1 and user_id = $2 limit 1',
    [racha.id, userId],
  )
  return (result.rowCount ?? 0) > 0
}

export async function listEditors(rachaId: string): Promise<EditorRecord[]> {
  const result = await queryWithRetry<{
    user_id: string
    email: string
    name: string
    created_at: string | number
  }>(
    `select e.user_id, u.email, u.name, e.created_at
     from racha_editors e
     inner join users u on u.id = e.user_id
     where e.racha_id = $1
     order by e.created_at asc`,
    [rachaId],
  )
  return result.rows.map((row) => ({
    userId: row.user_id,
    email: row.email,
    name: row.name,
    createdAt: toMs(row.created_at),
  }))
}

export async function addEditor(input: {
  rachaId: string
  userId: string
}): Promise<EditorRecord> {
  const now = Date.now()
  await queryWithRetry(
    `insert into racha_editors (racha_id, user_id, created_at)
     values ($1, $2, $3)
     on conflict (racha_id, user_id) do nothing`,
    [input.rachaId, input.userId, now],
  )
  const editors = await listEditors(input.rachaId)
  const added = editors.find((e) => e.userId === input.userId)
  if (!added) throw new Error('Falha ao adicionar co-organizador.')
  return added
}

export async function removeEditor(rachaId: string, userId: string): Promise<boolean> {
  const result = await queryWithRetry(
    'delete from racha_editors where racha_id = $1 and user_id = $2',
    [rachaId, userId],
  )
  return (result.rowCount ?? 0) > 0
}

export async function findRachaByCode(code: string): Promise<RachaRecord | undefined> {
  const result = await queryWithRetry<RachaRow>(
    `select id, code, title, owner_id, state, rev, created_at, updated_at
     from rachas
     where code = $1
     limit 1`,
    [code.toUpperCase()],
  )
  return result.rows[0] ? mapRacha(result.rows[0]) : undefined
}

/** Single-query lookup for GET/PUT /api/rachas/:code (replaces 3 sequential DB round-trips). */
export async function findRachaViewByCode(
  code: string,
  userId?: string | null,
): Promise<RachaViewRecord | undefined> {
  const result = await queryWithRetry<RachaViewRow>(
    `select
       r.id, r.code, r.title, r.owner_id, r.state, r.rev, r.created_at, r.updated_at,
       u.name as owner_name,
       case
         when $2::text is null then false
         when r.owner_id = $2 then true
         else exists (
           select 1 from racha_editors e
           where e.racha_id = r.id and e.user_id = $2
         )
       end as can_edit
     from rachas r
     left join users u on u.id = r.owner_id
     where r.code = $1
     limit 1`,
    [code.toUpperCase(), userId ?? null],
  )
  const row = result.rows[0]
  if (!row) return undefined
  return {
    ...mapRacha(row),
    ownerName: row.owner_name ?? 'Organizador',
    canEdit: Boolean(row.can_edit),
  }
}

export async function findRachaById(id: string): Promise<RachaRecord | undefined> {
  const result = await queryWithRetry<RachaRow>(
    `select id, code, title, owner_id, state, rev, created_at, updated_at
     from rachas
     where id = $1
     limit 1`,
    [id],
  )
  return result.rows[0] ? mapRacha(result.rows[0]) : undefined
}

/** Returns null when the owner already has `maxOwned` rachas. */
export async function createRacha(input: {
  ownerId: string
  title: string
  state: RachaState
  maxOwned: number
}): Promise<RachaRecord | null> {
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
  return withDbRetry(async (pool) => {
    const client = await pool.connect()
    try {
      await client.query('begin')
      // Locking the owner row serializes concurrent creates, so the count below stays accurate.
      await client.query('select id from users where id = $1 for update', [input.ownerId])
      const owned = await client.query<{ count: string }>(
        'select count(*)::text as count from rachas where owner_id = $1',
        [input.ownerId],
      )
      if (Number(owned.rows[0]?.count ?? 0) >= input.maxOwned) {
        await client.query('rollback')
        return null
      }
      await client.query(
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
      await client.query('commit')
      return racha
    } catch (err) {
      await client.query('rollback').catch(() => {})
      throw err
    } finally {
      client.release()
    }
  })
}

export async function renameRacha(id: string, title: string): Promise<RachaRecord | undefined> {
  const result = await queryWithRetry<RachaRow>(
    `update rachas set title = $2, updated_at = $3
     where id = $1
     returning id, code, title, owner_id, state, rev, created_at, updated_at`,
    [id, title, Date.now()],
  )
  return result.rows[0] ? mapRacha(result.rows[0]) : undefined
}

/** Co-organizer links go with it (`on delete cascade`). */
export async function deleteRacha(id: string): Promise<boolean> {
  const result = await queryWithRetry('delete from rachas where id = $1', [id])
  return (result.rowCount ?? 0) > 0
}

export async function updateRachaState(
  code: string,
  state: RachaState,
  expectedRev?: number,
  existingHint?: RachaRecord,
): Promise<
  | { ok: true; racha: RachaRecord }
  | { ok: false; reason: 'not_found' | 'conflict'; racha?: RachaRecord }
> {
  const normalized = code.toUpperCase()
  const existing = existingHint ?? (await findRachaByCode(normalized))
  if (!existing) return { ok: false, reason: 'not_found' }

  if (expectedRev != null && expectedRev !== existing.rev) {
    return { ok: false, reason: 'conflict', racha: existing }
  }

  const nextRev = existing.rev + 1
  const updatedAt = Date.now()
  const result = await queryWithRetry<RachaRow>(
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
