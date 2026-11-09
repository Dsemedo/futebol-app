-- Rode no SQL Editor do Supabase se preferir criar as tabelas manualmente.
-- O server também aplica isso no boot (ensureSchema).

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
-- Cada conta pode ter mais de um racha; o limite por conta fica no server.
drop index if exists rachas_single_owner_idx;

create table if not exists racha_editors (
  racha_id text not null references rachas (id) on delete cascade,
  user_id text not null references users (id) on delete cascade,
  created_at bigint not null,
  primary key (racha_id, user_id)
);

create index if not exists racha_editors_user_id_idx on racha_editors (user_id);

-- Contas antigas: liberar quem já existia; novos cadastros ficam pending.
alter table users add column if not exists approved boolean;
update users set approved = true where approved is null;
alter table users
  alter column approved set default false,
  alter column approved set not null;

-- Cadastro reprovado pelo dono do app (null = aguardando).
alter table users add column if not exists rejected_at bigint;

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

-- Realtime (anon key) needs SELECT privilege + RLS policy to receive postgres_changes.
grant select on table rachas to anon, authenticated;
alter table rachas replica identity full;

revoke all on table users from anon, authenticated;
revoke all on table racha_editors from anon, authenticated;

-- Necessário para sync ao vivo no browser (Supabase Realtime):
alter publication supabase_realtime add table rachas;
