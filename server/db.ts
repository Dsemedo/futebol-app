import pg from 'pg'

const { Pool } = pg

let pool: pg.Pool | null = null

const CORE_SCHEMA_SQL = `
create table if not exists users (
  id text primary key,
  email text not null unique,
  name text not null,
  password_hash text not null,
  created_at bigint not null,
  approved boolean not null default false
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
create unique index if not exists rachas_single_owner_idx on rachas (owner_id);

create table if not exists racha_editors (
  racha_id text not null references rachas (id) on delete cascade,
  user_id text not null references users (id) on delete cascade,
  created_at bigint not null,
  primary key (racha_id, user_id)
);

create index if not exists racha_editors_user_id_idx on racha_editors (user_id);

alter table users enable row level security;
alter table rachas enable row level security;
alter table racha_editors enable row level security;

-- Client (anon key) must not read users / editors. Backend uses DATABASE_URL (bypasses RLS).
drop policy if exists users_no_client_access on users;
create policy users_no_client_access on users for all using (false) with check (false);

drop policy if exists racha_editors_no_client_access on racha_editors;
create policy racha_editors_no_client_access on racha_editors for all using (false) with check (false);

drop policy if exists rachas_public_select on rachas;
create policy rachas_public_select on rachas for select using (true);

alter table rachas replica identity full;
`

const SUPABASE_ROLE_SQL = `
-- Realtime (anon key) needs SELECT privilege + RLS policy to receive postgres_changes.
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

export function getPool(): pg.Pool {
  if (pool) return pool
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL não definida. Copie .env.example para .env e cole a connection string do Supabase.',
    )
  }
  pool = new Pool({
    connectionString,
    // Serverless-friendly: few connections per isolate
    max: process.env.VERCEL ? 1 : 10,
    ssl: isLocalDatabase(connectionString)
      ? undefined
      : { rejectUnauthorized: false },
  })
  return pool
}

export async function ensureSchema(): Promise<void> {
  const db = getPool()
  await db.query(CORE_SCHEMA_SQL)

  // Supabase roles do not exist on plain local Postgres.
  try {
    await db.query(SUPABASE_ROLE_SQL)
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: string }).code)
        : ''
    if (code !== '42704') throw err
  }

  // Existing DBs created before `approved`: keep current accounts usable, then
  // default new signups to pending.
  await db.query(`
    alter table users add column if not exists approved boolean
  `)
  await db.query(`
    update users set approved = true where approved is null
  `)
  await db.query(`
    alter table users
      alter column approved set default false,
      alter column approved set not null
  `)

  const ownerEmail = (process.env.APP_OWNER_EMAIL || '').trim().toLowerCase()
  if (ownerEmail) {
    await db.query('update users set approved = true where email = $1', [ownerEmail])
  }

  // Realtime publication — ignore if already added / missing locally.
  try {
    await db.query('alter publication supabase_realtime add table rachas')
  } catch {
    // already in publication or publication missing on local postgres
  }
}
