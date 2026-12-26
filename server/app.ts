import bcrypt from 'bcryptjs'
import cors from 'cors'
import express from 'express'
import jwt from 'jsonwebtoken'
import { describeDbError, ensureSchema, isTransientDbError, queryWithRetry } from './db.js'
import {
  addEditor,
  createRacha,
  createUser,
  deleteRacha,
  deleteUser,
  findRachaByCode,
  findRachaViewByCode,
  findUserByEmail,
  findUserById,
  getAdminOverview,
  listEditors,
  listRachasForUser,
  rejectUser,
  removeEditor,
  renameRacha,
  setUserApproved,
  toPublicUser,
  updateRachaState,
  userCanEditRacha,
  type RachaState,
  type UserRecord,
} from './store.js'

const JWT_SECRET = process.env.JWT_SECRET || 'meu-racha-dev-secret-change-me'

const MAX_OWNED_RACHAS = 5
const MAX_TITLE_LENGTH = 60

function sendRouteError(res: express.Response, err: unknown, fallbackMessage: string) {
  console.error(err)
  if (isTransientDbError(err)) {
    res.status(503).json({ error: describeDbError(err) })
    return
  }
  res.status(500).json({ error: fallbackMessage })
}

function rachaTitle(value: unknown): string {
  return String(value ?? '')
    .trim()
    .slice(0, MAX_TITLE_LENGTH)
}

type AuthPayload = { sub: string; email: string; name: string }

function appOwnerEmail(): string {
  return (process.env.APP_OWNER_EMAIL || '').trim().toLowerCase()
}

function isAppOwner(user: Pick<UserRecord, 'email'>): boolean {
  const owner = appOwnerEmail()
  return Boolean(owner && user.email.toLowerCase() === owner)
}

function clientUser(user: UserRecord) {
  return {
    ...toPublicUser(user),
    approved: true,
    isAppOwner: isAppOwner(user),
  }
}

const app = express()
app.use(cors())
app.use(express.json({ limit: '1mb' }))

let schemaReady: Promise<void> | null = null
function readySchema() {
  if (!schemaReady) {
    // On failure, clear the cache so the next request can retry
    // (cold-start / pooler blips must not brick the isolate forever).
    schemaReady = ensureSchema().catch((err) => {
      schemaReady = null
      throw err
    })
  }
  return schemaReady
}

app.use(async (_req, res, next) => {
  try {
    await readySchema()
    next()
  } catch (err) {
    console.error('[api] database unavailable', err)
    res.status(503).json({ error: describeDbError(err) })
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

app.get('/api/health', async (_req, res) => {
  try {
    await queryWithRetry('select 1')
    res.setHeader('Cache-Control', 'no-store')
    res.json({ ok: true })
  } catch (err) {
    console.error('[api] health check failed', err)
    res.status(503).json({ ok: false, error: describeDbError(err) })
  }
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
    const user = await createUser({
      email,
      name,
      passwordHash,
      approved: true,
    })
    const token = signToken(user)
    res.status(201).json({
      token,
      user: clientUser(user),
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
      user: clientUser(user),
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
    res.json({ user: clientUser(user) })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao carregar sessão.' })
  }
})

app.delete('/api/me', requireAuth, async (req, res) => {
  try {
    const auth = (req as express.Request & { auth: AuthPayload }).auth
    const user = await findUserById(auth.sub)
    if (!user) {
      res.status(401).json({ error: 'Sessão inválida.' })
      return
    }
    if (isAppOwner(user)) {
      res.status(400).json({
        error: 'A conta do dono do app não pode ser excluída por aqui.',
      })
      return
    }

    const password = String(req.body?.password ?? '')
    if (!password) {
      res.status(400).json({ error: 'Informe a senha para confirmar.' })
      return
    }
    const ok = await bcrypt.compare(password, user.passwordHash)
    if (!ok) {
      res.status(401).json({ error: 'Senha incorreta.' })
      return
    }

    const deleted = await deleteUser(user.id)
    if (!deleted) {
      res.status(404).json({ error: 'Conta não encontrada.' })
      return
    }
    res.json({ ok: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao excluir a conta.' })
  }
})

async function requireAppOwner(
  req: express.Request,
  res: express.Response,
): Promise<UserRecord | null> {
  const auth = (req as express.Request & { auth: AuthPayload }).auth
  const user = await findUserById(auth.sub)
  if (!user || !isAppOwner(user)) {
    res.status(403).json({ error: 'Só o dono do app pode fazer isso.' })
    return null
  }
  return user
}

app.get('/api/admin/overview', requireAuth, async (req, res) => {
  try {
    if (!(await requireAppOwner(req, res))) return
    const overview = await getAdminOverview()
    res.json({
      stats: overview.stats,
      users: overview.users.map((user) => ({
        ...user,
        isAppOwner: isAppOwner(user),
      })),
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao carregar painel de administrador.' })
  }
})

app.get('/api/admin/users', requireAuth, async (req, res) => {
  try {
    if (!(await requireAppOwner(req, res))) return
    const overview = await getAdminOverview()
    res.json({
      stats: overview.stats,
      users: overview.users.map((user) => ({
        ...user,
        isAppOwner: isAppOwner(user),
      })),
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao listar contas.' })
  }
})

app.delete('/api/admin/users/:id', requireAuth, async (req, res) => {
  try {
    const owner = await requireAppOwner(req, res)
    if (!owner) return
    if (req.params.id === owner.id) {
      res.status(400).json({ error: 'Você não pode excluir a própria conta.' })
      return
    }
    const target = await findUserById(req.params.id)
    if (!target) {
      res.status(404).json({ error: 'Conta não encontrada.' })
      return
    }
    if (isAppOwner(target)) {
      res.status(400).json({ error: 'Não dá pra excluir o dono do app.' })
      return
    }
    await deleteUser(req.params.id)
    res.json({ ok: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao excluir conta.' })
  }
})

app.post('/api/admin/users/:id/approve', requireAuth, async (req, res) => {
  try {
    if (!(await requireAppOwner(req, res))) return
    const updated = await setUserApproved(req.params.id, true)
    if (!updated) {
      res.status(404).json({ error: 'Conta não encontrada.' })
      return
    }
    res.json({
      user: {
        ...updated,
        isAppOwner: isAppOwner(updated),
      },
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao aceitar conta.' })
  }
})

app.post('/api/admin/users/:id/revoke', requireAuth, async (req, res) => {
  try {
    const owner = await requireAppOwner(req, res)
    if (!owner) return
    if (req.params.id === owner.id) {
      res.status(400).json({ error: 'Você não pode revogar a própria conta.' })
      return
    }
    const target = await findUserById(req.params.id)
    if (!target) {
      res.status(404).json({ error: 'Conta não encontrada.' })
      return
    }
    if (isAppOwner(target)) {
      res.status(400).json({ error: 'Não dá pra revogar o dono do app.' })
      return
    }
    const updated = await setUserApproved(req.params.id, false)
    res.json({
      user: {
        ...updated!,
        isAppOwner: false,
      },
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao revogar conta.' })
  }
})

app.post('/api/admin/users/:id/reject', requireAuth, async (req, res) => {
  try {
    const owner = await requireAppOwner(req, res)
    if (!owner) return
    if (req.params.id === owner.id) {
      res.status(400).json({ error: 'Você não pode reprovar a própria conta.' })
      return
    }
    const target = await findUserById(req.params.id)
    if (!target) {
      res.status(404).json({ error: 'Conta não encontrada.' })
      return
    }
    if (isAppOwner(target)) {
      res.status(400).json({ error: 'Não dá pra reprovar o dono do app.' })
      return
    }
    const updated = await rejectUser(req.params.id)
    if (!updated) {
      res.status(404).json({ error: 'Conta não encontrada.' })
      return
    }
    res.json({
      user: {
        ...updated,
        isAppOwner: false,
      },
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao reprovar conta.' })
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
      role: r.role,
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
    const user = await findUserById(auth.sub)
    if (!user) {
      res.status(401).json({ error: 'Sessão inválida.' })
      return
    }
    const title = rachaTitle(req.body?.title) || 'Racha'
    // A new racha always starts empty: client state may belong to another racha/account.
    const racha = await createRacha({
      ownerId: auth.sub,
      title,
      state: defaultState(),
      maxOwned: MAX_OWNED_RACHAS,
    })
    if (!racha) {
      res.status(409).json({
        error: `Você já tem ${MAX_OWNED_RACHAS} rachas, o limite por conta. Exclua um para criar outro.`,
      })
      return
    }
    res.status(201).json({
      racha: {
        id: racha.id,
        code: racha.code,
        title: racha.title,
        ownerId: racha.ownerId,
        rev: racha.rev,
        state: racha.state,
        updatedAt: racha.updatedAt,
        canEdit: true,
      },
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao criar racha.' })
  }
})

app.patch('/api/rachas/:code', requireAuth, async (req, res) => {
  try {
    const auth = (req as express.Request & { auth: AuthPayload }).auth
    const racha = await findRachaByCode(req.params.code)
    if (!racha) {
      res.status(404).json({ error: 'Racha não encontrado.' })
      return
    }
    if (racha.ownerId !== auth.sub) {
      res.status(403).json({ error: 'Só o dono pode renomear o racha.' })
      return
    }
    const title = rachaTitle(req.body?.title)
    if (!title) {
      res.status(400).json({ error: 'Informe o nome do racha.' })
      return
    }
    const updated = await renameRacha(racha.id, title)
    if (!updated) {
      res.status(404).json({ error: 'Racha não encontrado.' })
      return
    }
    res.json({ racha: { code: updated.code, title: updated.title, updatedAt: updated.updatedAt } })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao renomear racha.' })
  }
})

app.delete('/api/rachas/:code', requireAuth, async (req, res) => {
  try {
    const auth = (req as express.Request & { auth: AuthPayload }).auth
    const racha = await findRachaByCode(req.params.code)
    if (!racha) {
      res.status(404).json({ error: 'Racha não encontrado.' })
      return
    }
    if (racha.ownerId !== auth.sub) {
      res.status(403).json({ error: 'Só o dono pode excluir o racha.' })
      return
    }
    await deleteRacha(racha.id)
    res.json({ ok: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao excluir racha.' })
  }
})

app.get('/api/rachas/:code', async (req, res) => {
  try {
    const auth = readAuth(req)
    const racha = await findRachaViewByCode(req.params.code, auth?.sub ?? null)
    if (!racha) {
      res.setHeader('Cache-Control', 'no-store')
      res.status(404).json({ error: 'Racha não encontrado.' })
      return
    }
    res.setHeader('Vary', 'Authorization')
    if (req.headers.authorization) {
      res.setHeader('Cache-Control', 'private, no-store')
    } else {
      // Edge CDN absorbs bursts from 200+ anonymous viewers while Realtime delivers instant updates.
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=2, stale-while-revalidate=5')
    }
    res.json({
      racha: {
        id: racha.id,
        code: racha.code,
        title: racha.title,
        ownerId: racha.ownerId,
        rev: racha.rev,
        state: racha.state,
        updatedAt: racha.updatedAt,
        ownerName: racha.ownerName,
        canEdit: racha.canEdit,
        isOwner: Boolean(auth && auth.sub === racha.ownerId),
      },
    })
  } catch (err) {
    sendRouteError(res, err, 'Falha ao carregar racha.')
  }
})

app.put('/api/rachas/:code/state', async (req, res) => {
  try {
    const auth = readAuth(req)
    if (!auth) {
      res.status(401).json({ error: 'Faça login para editar o racha.' })
      return
    }

    const existing = await findRachaViewByCode(req.params.code, auth.sub)
    if (!existing) {
      res.status(404).json({ error: 'Racha não encontrado.' })
      return
    }
    if (!existing.canEdit) {
      res.status(403).json({ error: 'Você não tem permissão para editar este racha.' })
      return
    }

    const state = req.body?.state
    const expectedRev =
      typeof req.body?.rev === 'number' ? (req.body.rev as number) : undefined
    if (!state || typeof state !== 'object') {
      res.status(400).json({ error: 'Estado inválido.' })
      return
    }

    const result = await updateRachaState(
      req.params.code,
      state as RachaState,
      expectedRev,
      existing,
    )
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
    sendRouteError(res, err, 'Falha ao salvar racha.')
  }
})

app.get('/api/rachas/:code/editors', requireAuth, async (req, res) => {
  try {
    const auth = (req as express.Request & { auth: AuthPayload }).auth
    const racha = await findRachaByCode(req.params.code)
    if (!racha) {
      res.status(404).json({ error: 'Racha não encontrado.' })
      return
    }
    if (!(await userCanEditRacha(racha, auth.sub))) {
      res.status(403).json({ error: 'Sem permissão para ver co-organizadores.' })
      return
    }
    const editors = await listEditors(racha.id)
    res.json({
      isOwner: auth.sub === racha.ownerId,
      editors,
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao listar co-organizadores.' })
  }
})

app.post('/api/rachas/:code/editors', requireAuth, async (req, res) => {
  try {
    const auth = (req as express.Request & { auth: AuthPayload }).auth
    const racha = await findRachaByCode(req.params.code)
    if (!racha) {
      res.status(404).json({ error: 'Racha não encontrado.' })
      return
    }
    if (racha.ownerId !== auth.sub) {
      res.status(403).json({ error: 'Só o dono pode adicionar co-organizadores.' })
      return
    }

    const email = String(req.body?.email || '')
      .trim()
      .toLowerCase()
    if (!email) {
      res.status(400).json({ error: 'Informe o e-mail da conta.' })
      return
    }

    const user = await findUserByEmail(email)
    if (!user) {
      res.status(404).json({
        error: 'Não achamos conta com esse e-mail. A pessoa precisa se cadastrar antes.',
      })
      return
    }
    if (user.id === racha.ownerId) {
      res.status(400).json({ error: 'Esse e-mail já é o dono do racha.' })
      return
    }

    const editor = await addEditor({ rachaId: racha.id, userId: user.id })
    res.status(201).json({ editor })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao adicionar co-organizador.' })
  }
})

app.delete('/api/rachas/:code/editors/:userId', requireAuth, async (req, res) => {
  try {
    const auth = (req as express.Request & { auth: AuthPayload }).auth
    const racha = await findRachaByCode(req.params.code)
    if (!racha) {
      res.status(404).json({ error: 'Racha não encontrado.' })
      return
    }
    if (racha.ownerId !== auth.sub) {
      res.status(403).json({ error: 'Só o dono pode remover co-organizadores.' })
      return
    }

    const removed = await removeEditor(racha.id, req.params.userId)
    if (!removed) {
      res.status(404).json({ error: 'Co-organizador não encontrado.' })
      return
    }
    res.json({ ok: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Falha ao remover co-organizador.' })
  }
})

export default app
