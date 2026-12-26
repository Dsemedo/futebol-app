import assert from 'node:assert/strict'
import {
  describeDbError,
  isSchemaReady,
  isTransientDbError,
  splitSqlStatements,
} from './db.ts'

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
  assert.match(
    describeDbError(new Error('MaxClientsInSessionMode: max clients reached')),
    /sobrecarregado/i,
  )
  assert.match(describeDbError('x'), /Banco indisponível/)
}

{
  assert.equal(isTransientDbError(Object.assign(new Error('deadlock'), { code: '40P01' })), true)
  assert.equal(isTransientDbError(Object.assign(new Error('lock'), { code: '55P03' })), true)
  assert.equal(
    isTransientDbError(Object.assign(new Error('tuple concurrently updated'), { code: 'XX000' })),
    true,
  )
  assert.equal(
    isTransientDbError(new Error('MaxClientsInSessionMode: max clients reached')),
    true,
  )
  assert.equal(isTransientDbError(new Error('Connection ended unexpectedly')), true)
  assert.equal(isTransientDbError(Object.assign(new Error('bad auth'), { code: '28P01' })), false)
  assert.equal(isTransientDbError(Object.assign(new Error('dup key'), { code: '23505' })), false)
}

{
  const readyDb = {
    query: async () => ({
      rows: [
        {
          has_users: true,
          has_rachas: true,
          has_editors: true,
          has_approved: true,
          has_rejected_at: true,
          has_legacy_single_owner_idx: false,
        },
      ],
    }),
  }
  assert.equal(await isSchemaReady(readyDb as never), true)

  const unmigratedDb = {
    query: async () => ({
      rows: [
        {
          has_users: true,
          has_rachas: true,
          has_editors: true,
          has_approved: true,
          has_rejected_at: false,
          has_legacy_single_owner_idx: false,
        },
      ],
    }),
  }
  assert.equal(await isSchemaReady(unmigratedDb as never), false)

  const legacyIndexDb = {
    query: async () => ({
      rows: [
        {
          has_users: true,
          has_rachas: true,
          has_editors: true,
          has_approved: true,
          has_rejected_at: true,
          has_legacy_single_owner_idx: true,
        },
      ],
    }),
  }
  assert.equal(await isSchemaReady(legacyIndexDb as never), false)
}

console.log('db.test.ts: ok')
