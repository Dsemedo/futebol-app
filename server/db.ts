import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const { Pool } = pg

let pool: pg.Pool | null = null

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
    // Supabase pooler / SSL
    ssl: connectionString.includes('localhost')
      ? undefined
      : { rejectUnauthorized: false },
  })
  return pool
}

export async function ensureSchema(): Promise<void> {
  const __dirname = dirname(fileURLToPath(import.meta.url))
  const sql = readFileSync(join(__dirname, 'schema.sql'), 'utf8')
  await getPool().query(sql)
}
