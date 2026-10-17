import assert from 'node:assert/strict'
import { describeDbError, splitSqlStatements } from './db.ts'

{
  const parts = splitSqlStatements(`
    create table if not exists users (id text primary key);
    -- comment only line should vanish
    create index if not exists users_idx on users (id);
  `)
  assert.equal(parts.length, 2)
  assert.match(parts[0], /create table if not exists users/i)
  assert.match(parts[1], /create index if not exists users_idx/i)
}

{
  const parts = splitSqlStatements(`
    drop policy if exists users_no_client_access on users;
    create policy users_no_client_access on users for all using (false) with check (false);
  `)
  assert.equal(parts.length, 2)
  assert.equal(parts.some((p) => p.includes('--')), false)
}

{
  assert.match(
    describeDbError(new Error('DATABASE_URL não definida')),
    /DATABASE_URL/,
  )
  assert.match(
    describeDbError(new Error('Connection timeout')),
    /conectar|pausado|pooler/i,
  )
  assert.match(describeDbError('x'), /Banco indisponível/)
}

console.log('db.test.ts: ok')
