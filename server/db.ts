import pg from 'pg'

const { Pool } = pg

let pool: pg.Pool | null = null

/** Split a SQL script into single statements (required for PgBouncer transaction mode). */
export function splitSqlStatements(sql: string): string[] {
  return sql
    .split(';')
    .map((part) =>
      part
        .split('\n')
        .map((line) => {
          const trimmed = line.trim()
          return trimmed.startsWith('--') ? '' : line
        })
        .join('\n')
        .trim(),
    )
    .filter(Boolean)
}

const CORE_SCHEMA_SQL = `
create table if not exists users (
  id text primary key,
  email text not null unique,
  name text not null,
  password_hash text not null,
  created_at bigint not null,
  approved boolean not null default true
);

create table if not exists rachas (
  id text primary key,
  code text not null unique,
  title text not null,
  owner_id text not null references users (id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  rev integer not null default 1,
  created_at bigint not null,
  updated_at bigint not null
);

create index if not exists rachas_owner_id_idx on rachas (owner_id);
create index if not exists rachas_updated_at_idx on rachas (updated_at desc);
drop index if exists rachas_single_owner_idx;

create table if not exists racha_editors (
  racha_id text not null references rachas (id) on delete cascade,
  user_id text not null references users (id) on delete cascade,
  created_at bigint not null,
  primary key (racha_id, user_id)
);

create index if not exists racha_editors_user_id_idx on racha_editors (user_id);
`

const SECURITY_SCHEMA_SQL = `
alter table users enable row level security;
alter table rachas enable row level security;
alter table racha_editors enable row level security;

drop policy if exists users_no_client_access on users;
create policy users_no_client_access on users for all using (false) with check (false);

drop policy if exists racha_editors_no_client_access on racha_editors;
create policy racha_editors_no_client_access on racha_editors for all using (false) with check (false);

drop policy if exists rachas_public_select on rachas;
create policy rachas_public_select on rachas for select using (true);

alter table rachas replica identity full;
`

const SUPABASE_ROLE_SQL = `
grant select on table rachas to anon, authenticated;
revoke all on table users from anon, authenticated;
revoke all on table racha_editors from anon, authenticated;
`

function isLocalDatabase(connectionString: string): boolean {
  return (
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1') ||
    connectionString.includes('@postgres:')
  )
}

function withPoolerFlags(connectionString: string): string {
  // Transaction pooler (6543) rejects prepared statements; tell node drivers to skip them.
  if (connectionString.includes('pgbouncer=')) return connectionString
  const join = connectionString.includes('?') ? '&' : '?'
  return `${connectionString}${join}pgbouncer=true`
}

function pgErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    return String((err as { code?: string }).code || '')
  }
  return ''
}

export function isTransientDbError(err: unknown): boolean {
  const code = pgErrorCode(err)
  if (
    code === '57P01' || // admin_shutdown
    code === '57P02' || // crash_shutdown
    code === '57P03' || // cannot_connect_now
    code === '57014' || // query_canceled / statement_timeout
    code === '53300' || // too_many_connections
    code === '53400' || // configuration_limit_exceeded
    code === '08000' ||
    code === '08003' ||
    code === '08006' ||
    code === '08001' ||
    code === '08P01' ||
    code === '40001' || // serialization_failure
    code === '40P01' || // deadlock_detected
    code === '55P03' || // lock_not_available
    code === 'XX000' // internal_error (e.g. tuple concurrently updated)
  ) {
    return true
  }
  const message = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase()
  return (
    message.includes('timeout') ||
    message.includes('econnreset') ||
    message.includes('econnrefused') ||
    message.includes('epipe') ||
    message.includes('broken pipe') ||
    message.includes('socket hang up') ||
    message.includes('connection terminated') ||
    message.includes('connection ended unexpectedly') ||
    message.includes('server closed the connection') ||
    message.includes('client has encountered a connection error') ||
    message.includes('cannot use a pool after calling end') ||
    message.includes('too many clients') ||
    message.includes('max clients reached') ||
    message.includes('maxclientsinsessionmode') ||
    message.includes('tuple concurrently updated')
  )
}

function retryDelayMs(attempt: number): number {
  const base = 120 * attempt
  const jitter = Math.floor(Math.random() * 80)
  return base + jitter
}

async function runStatements(
  db: pg.Pool,
  sql: string,
  options?: { ignoreCodes?: string[]; soft?: boolean },
): Promise<void> {
  const ignore = new Set(options?.ignoreCodes || [])
  for (const statement of splitSqlStatements(sql)) {
    try {
      await db.query(statement)
    } catch (err) {
      const code = pgErrorCode(err)
      if (ignore.has(code) || options?.soft) {
        if (options?.soft) {
          console.warn('[db] soft schema step failed:', statement.slice(0, 80), err)
        }
        continue
      }
      throw err
    }
  }
}

export function getPool(): pg.Pool {
  if (pool) return pool
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL não definida. No Vercel, configure o Transaction pooler (porta 6543).',
    )
  }
  const local = isLocalDatabase(connectionString)
  const created = new Pool({
    connectionString: local ? connectionString : withPoolerFlags(connectionString),
    // Serverless-friendly: 1 connection per isolate prevents exhausting pooler limits under 200+ users.
    max: process.env.VERCEL ? 1 : 10,
    idleTimeoutMillis: process.env.VERCEL ? 3_000 : 30_000,
    connectionTimeoutMillis: 8_000,
    query_timeout: 8_000,
    ssl: local ? undefined : { rejectUnauthorized: false },
    allowExitOnIdle: Boolean(process.env.VERCEL),
  })
  created.on('error', (err) => {
    console.error('[db] idle client error', err)
    void resetPool(created)
  })
  pool = created
  return created
}

/** Drop the pool so the next call reconnects (guarded so concurrent callers never close a newer pool). */
export async function resetPool(expectedPool?: pg.Pool): Promise<void> {
  if (expectedPool && pool !== expectedPool) return
  const current = pool
  pool = null
  if (current) {
    try {
      await current.end()
    } catch {
      // ignore close races on serverless
    }
  }
}

export async function withDbRetry<T>(
  operation: (db: pg.Pool) => Promise<T>,
  maxAttempts = 2,
): Promise<T> {
  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const db = getPool()
    try {
      return await operation(db)
    } catch (err) {
      lastError = err
      if (!isTransientDbError(err) || attempt === maxAttempts) {
        throw err
      }
      console.warn(
        `[db] transient query error (attempt ${attempt}/${maxAttempts}), resetting pool`,
        pgErrorCode(err) || (err instanceof Error ? err.message : String(err)),
      )
      await resetPool(db)
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs(attempt)))
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Falha ao consultar o banco.')
}

export function queryWithRetry<R extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  values?: unknown[],
  maxAttempts = 2,
): Promise<pg.QueryResult<R>> {
  return withDbRetry((db) => db.query<R>(text, values), maxAttempts)
}

type SchemaCheckRow = {
  has_users: boolean
  has_rachas: boolean
  has_editors: boolean
  has_approved: boolean
  has_rejected_at: boolean
  has_legacy_single_owner_idx: boolean
}

const READ_ONLY_SCHEMA_CHECK_SQL = `
select
  to_regclass('public.users') is not null as has_users,
  to_regclass('public.rachas') is not null as has_rachas,
  to_regclass('public.racha_editors') is not null as has_editors,
  exists (
    select 1 from pg_attribute
    where attrelid = to_regclass('public.users')
      and attname = 'approved'
      and not attisdropped
  ) as has_approved,
  exists (
    select 1 from pg_attribute
    where attrelid = to_regclass('public.users')
      and attname = 'rejected_at'
      and not attisdropped
  ) as has_rejected_at,
  to_regclass('public.rachas_single_owner_idx') is not null as has_legacy_single_owner_idx
`

/**
 * Fast, lock-free check using pg_catalog. Avoids running ACCESS EXCLUSIVE DDL
 * (ALTER TABLE / DROP POLICY / CREATE POLICY) on every Vercel serverless cold start.
 */
export async function isSchemaReady(db: Pick<pg.Pool, 'query'>): Promise<boolean> {
  const result = await db.query<SchemaCheckRow>(READ_ONLY_SCHEMA_CHECK_SQL)
  const row = result.rows[0]
  return Boolean(
    row &&
      row.has_users &&
      row.has_rachas &&
      row.has_editors &&
      row.has_approved &&
      row.has_rejected_at &&
      !row.has_legacy_single_owner_idx,
  )
}

async function migrateApprovedColumn(db: pg.Pool): Promise<void> {
  await db.query(`
    alter table users add column if not exists approved boolean
  `)
  await db.query(`
    alter table users add column if not exists rejected_at bigint
  `)
  await db.query(`
    update users set approved = true where approved is null or (approved = false and rejected_at is null)
  `)
  await db.query(`
    alter table users
      alter column approved set default true,
      alter column approved set not null
  `)

  const ownerEmail = (process.env.APP_OWNER_EMAIL || '').trim().toLowerCase()
  if (ownerEmail) {
    await db.query('update users set approved = true, rejected_at = null where email = $1', [ownerEmail])
  }
}

async function ensureSchemaOnce(db: pg.Pool): Promise<void> {
  // Fast path for already-migrated databases: 1 read-only catalog query, zero DDL locks.
  if (await isSchemaReady(db)) {
    return
  }

  // Bootstrap path for fresh / local databases — must succeed.
  await runStatements(db, CORE_SCHEMA_SQL, {
    ignoreCodes: ['23505'], // concurrent create table if not exists race on pg_type
  })
  await migrateApprovedColumn(db)

  // Security / Realtime extras — best-effort so a pooler/RLS hiccup
  // does not take down login, editors, or match sync.
  await runStatements(db, SECURITY_SCHEMA_SQL, { soft: true })
  await runStatements(db, SUPABASE_ROLE_SQL, {
    soft: true,
    ignoreCodes: ['42704'], // undefined_object (anon/authenticated missing locally)
  })

  try {
    await db.query('alter publication supabase_realtime add table rachas')
  } catch {
    // already in publication or publication missing on local postgres
  }

  // Cheap health check used by co-organizer / auth routes afterwards.
  await db.query('select 1 from racha_editors limit 0')
}

export async function ensureSchema(maxAttempts = 3): Promise<void> {
  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const db = getPool()
    try {
      await ensureSchemaOnce(db)
      return
    } catch (err) {
      lastError = err
      console.error(`[db] ensureSchema attempt ${attempt}/${maxAttempts} failed`, err)
      if (!isTransientDbError(err) || attempt === maxAttempts) {
        break
      }
      await resetPool(db)
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs(attempt)))
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Falha ao conectar no banco.')
}

export function describeDbError(err: unknown): string {
  if (!(err instanceof Error)) return 'Banco indisponível.'
  const code = pgErrorCode(err)
  const msg = err.message.toLowerCase()
  if (msg.includes('database_url')) {
    return 'Banco indisponível: DATABASE_URL não configurada no ambiente.'
  }
  if (msg.includes('password authentication failed') || msg.includes('28p01') || code === '28P01') {
    return 'Banco indisponível: senha do DATABASE_URL inválida.'
  }
  if (msg.includes('enotfound') || msg.includes('getaddrinfo')) {
    return 'Banco indisponível: host do DATABASE_URL não encontrado.'
  }
  if (
    code === '53300' ||
    msg.includes('too many clients') ||
    msg.includes('max clients reached') ||
    msg.includes('maxclientsinsessionmode')
  ) {
    return 'Banco sobrecarregado no momento. Tente novamente em alguns segundos.'
  }
  if (msg.includes('timeout') || msg.includes('econnrefused') || msg.includes('econnreset')) {
    return 'Banco indisponível: não deu pra conectar no Postgres (projeto pausado ou pooler fora).'
  }
  return 'Banco indisponível. Confira DATABASE_URL (pooler 6543) e se o Supabase está ativo.'
}
