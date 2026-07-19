import bcrypt from 'bcryptjs'
import cors from 'cors'
import express from 'express'
import jwt from 'jsonwebtoken'
import { ensureSchema } from './db.js'
import {
  createRacha,
  createUser,
  findRachaByCode,
  findUserByEmail,
  findUserById,
  listRachasForUser,
  updateRachaState,
  type RachaState,
} from './store.js'

const JWT_SECRET = process.env.JWT_SECRET || 'pelada-dev-secret-change-me'

type AuthPayload = { sub: string; email: string; name: string }

const app = express()
app.use(cors())
app.use(express.json({ limit: '1mb' }))

let schemaReady: Promise<void> | null = null
function readySchema() {
  if (!schemaReady) schemaReady = ensureSchema()
  return schemaReady
}

app.use(async (_req, res, next) => {
  try {
    await readySchema()
    next()
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Banco indisponível.' })
  }
})

function signToken(user: { id: string; email: string; name: string }): string {
  return jwt.sign(
    { sub: user.id, email: user.email, name: user.name } satisfies AuthPayload,
    JWT_SECRET,
    { expiresIn: '30d' },
  )
}

function readAuth(req: express.Request): AuthPayload | null {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) return null
  try {
    return jwt.verify(header.slice(7), JWT_SECRET) as AuthPayload
  } catch {
    return null
  }
}

function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  const auth = readAuth(req)
  if (!auth) {
    res.status(401).json({ error: 'Faça login para continuar.' })
    return
  }
  ;(req as express.Request & { auth: AuthPayload }).auth = auth
  next()
}

const defaultState = (): RachaState => ({
  players: [],
  playersPerTeam: 5,
  matchDurationMinutes: 7,
  teams: [],
  match: null,
  queue: [],
  phase: 'setup',
  history: [],
  entrySeq: 0,
})

app.get('/api/health', (_req, res) => {
  res.json({ ok: true })
})

app.post('/api/auth/register', async (req, res) => {
  try {
    const email = String(req.body?.email || '')
      .trim()
      .toLowerCase()
    const name = String(req.body?.name || '').trim()
    const password = String(req.body?.password || '')

    if (!email || !name || password.length < 6) {
      res.status(400).json({ error: 'Nome, e-mail e senha (mín. 6) são obrigatórios.' })
      return
    }
    if (await findUserByEmail(email)) {
      res.status(409).json({ error: 'Esse e-mail já tem conta.' })
      return
    }

    const passwordHash = await bcrypt.hash(password, 10)
    const user = await createUser({ email, name, passwordHash })
    const token = signToken(user)
    res.status(201).json({
      token,
      user: { id: user.id, email: user.email, name: user.name },
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao criar conta.' })
  }
})

app.post('/api/auth/login', async (req, res) => {
  try {
    const email = String(req.body?.email || '')
      .trim()
      .toLowerCase()
    const password = String(req.body?.password || '')
    const user = await findUserByEmail(email)
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      res.status(401).json({ error: 'E-mail ou senha inválidos.' })
      return
    }
    res.json({
      token: signToken(user),
      user: { id: user.id, email: user.email, name: user.name },
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao entrar.' })
  }
})

app.get('/api/me', requireAuth, async (req, res) => {
  try {
    const auth = (req as express.Request & { auth: AuthPayload }).auth
    const user = await findUserById(auth.sub)
    if (!user) {
      res.status(401).json({ error: 'Sessão inválida.' })
      return
    }
    res.json({ user: { id: user.id, email: user.email, name: user.name } })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao carregar sessão.' })
  }
})

app.get('/api/rachas', requireAuth, async (req, res) => {
  try {
    const auth = (req as express.Request & { auth: AuthPayload }).auth
    const rachas = (await listRachasForUser(auth.sub)).map((r) => ({
      id: r.id,
      code: r.code,
      title: r.title,
      rev: r.rev,
      updatedAt: r.updatedAt,
      createdAt: r.createdAt,
    }))
    res.json({ rachas })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao listar rachas.' })
  }
})

app.post('/api/rachas', requireAuth, async (req, res) => {
  try {
    const auth = (req as express.Request & { auth: AuthPayload }).auth
    const existing = await listRachasForUser(auth.sub)
    if (existing.length > 0) {
      res.status(409).json({
        error: 'Nesta versão, cada conta pode administrar somente uma pelada.',
      })
      return
    }
    const title = String(req.body?.title || 'Racha').trim()
    const state =
      req.body?.state && typeof req.body.state === 'object'
        ? (req.body.state as RachaState)
        : defaultState()
    const racha = await createRacha({ ownerId: auth.sub, title, state })
    res.status(201).json({
      racha: {
        id: racha.id,
        code: racha.code,
        title: racha.title,
        ownerId: racha.ownerId,
        rev: racha.rev,
        state: racha.state,
        updatedAt: racha.updatedAt,
      },
    })
  } catch (err) {
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === '23505'
    ) {
      res.status(409).json({
        error: 'Nesta versão, cada conta pode administrar somente uma pelada.',
      })
      return
    }
    console.error(err)
    res.status(500).json({ error: 'Falha ao criar racha.' })
  }
})

app.get('/api/rachas/:code', async (req, res) => {
  try {
    const racha = await findRachaByCode(req.params.code)
    if (!racha) {
      res.status(404).json({ error: 'Racha não encontrado.' })
      return
    }
    const owner = await findUserById(racha.ownerId)
    const auth = readAuth(req)
    res.json({
      racha: {
        id: racha.id,
        code: racha.code,
        title: racha.title,
        ownerId: racha.ownerId,
        rev: racha.rev,
        state: racha.state,
        updatedAt: racha.updatedAt,
        ownerName: owner?.name ?? 'Organizador',
        canEdit: Boolean(auth && auth.sub === racha.ownerId),
      },
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao carregar racha.' })
  }
})

app.put('/api/rachas/:code/state', async (req, res) => {
  try {
    const auth = readAuth(req)
    if (!auth) {
      res.status(401).json({ error: 'Faça login para editar o racha.' })
      return
    }

    const existing = await findRachaByCode(req.params.code)
    if (!existing) {
      res.status(404).json({ error: 'Racha não encontrado.' })
      return
    }
    if (existing.ownerId !== auth.sub) {
      res.status(403).json({ error: 'Só o organizador pode editar este racha.' })
      return
    }

    const state = req.body?.state
    const expectedRev =
      typeof req.body?.rev === 'number' ? (req.body.rev as number) : undefined
    if (!state || typeof state !== 'object') {
      res.status(400).json({ error: 'Estado inválido.' })
      return
    }

    const result = await updateRachaState(req.params.code, state as RachaState, expectedRev)
    if (result.ok === false) {
      if (result.reason === 'not_found') {
        res.status(404).json({ error: 'Racha não encontrado.' })
        return
      }
      if (result.reason === 'conflict' && result.racha) {
        res.status(409).json({
          error: 'Estado desatualizado.',
          racha: {
            code: result.racha.code,
            rev: result.racha.rev,
            state: result.racha.state,
            updatedAt: result.racha.updatedAt,
          },
        })
        return
      }
      res.status(500).json({ error: 'Falha ao salvar.' })
      return
    }

    // Live sync goes through Supabase Realtime (postgres_changes on rachas).
    res.json({
      racha: {
        code: result.racha.code,
        rev: result.racha.rev,
        state: result.racha.state,
        updatedAt: result.racha.updatedAt,
      },
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao salvar racha.' })
  }
})

export default app
