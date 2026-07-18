-- Rode no SQL Editor do Supabase (uma vez).

create table if not exists users (
  id text primary key,
  email text not null unique,
  name text not null,
  password_hash text not null,
  created_at bigint not null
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
