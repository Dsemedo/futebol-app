import 'dotenv/config'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import cors from 'cors'
import express from 'express'
import jwt from 'jsonwebtoken'
import { WebSocketServer, type WebSocket } from 'ws'
import { ensureSchema } from './db.ts'
import {
  createRacha,
  createUser,
  findRachaByCode,
  findUserByEmail,
  findUserById,
  listRachasForUser,
  updateRachaState,
  type RachaState,
} from './store.ts'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 8787)
const JWT_SECRET = process.env.JWT_SECRET || 'pelada-dev-secret-change-me'

type AuthPayload = { sub: string; email: string; name: string }

type SocketClient = WebSocket & { rachaCode?: string; clientId?: string }

const app = express()
app.use(cors())
app.use(express.json({ limit: '1mb' }))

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
    if (!result.ok && result.reason === 'not_found') {
      res.status(404).json({ error: 'Racha não encontrado.' })
      return
    }
    if (!result.ok && result.reason === 'conflict' && result.racha) {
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

    if (!result.ok) {
      res.status(500).json({ error: 'Falha ao salvar.' })
      return
    }

    broadcast(result.racha.code, {
      type: 'state',
      rev: result.racha.rev,
      state: result.racha.state,
      updatedAt: result.racha.updatedAt,
    })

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

const server = createServer(app)
const wss = new WebSocketServer({ server, path: '/ws' })
const rooms = new Map<string, Set<SocketClient>>()

function pruneRoom(room: Set<SocketClient>) {
  for (const client of [...room]) {
    // 1 = OPEN
    if (client.readyState !== 1) room.delete(client)
  }
}

function peerCount(code: string): number {
  const room = rooms.get(code.toUpperCase())
  if (!room) return 0
  pruneRoom(room)
  return room.size
}

function broadcast(code: string, payload: unknown, except?: SocketClient) {
  const room = rooms.get(code.toUpperCase())
  if (!room) return
  pruneRoom(room)
  const raw = JSON.stringify(payload)
  for (const client of room) {
    if (client === except || client.readyState !== 1) continue
    client.send(raw)
  }
}

wss.on('connection', (socket: SocketClient, req) => {
  void (async () => {
    const url = new URL(req.url || '', `http://${req.headers.host || 'localhost'}`)
    const code = (url.searchParams.get('code') || '').toUpperCase()
    const clientId = (url.searchParams.get('clientId') || '').trim().slice(0, 80)
    if (!code || !(await findRachaByCode(code))) {
      socket.close(4000, 'Racha inválido')
      return
    }

    socket.rachaCode = code
    socket.clientId = clientId || undefined
    if (!rooms.has(code)) rooms.set(code, new Set())
    const room = rooms.get(code)!

    // Same browser/tab reconnecting (Strict Mode, HMR, tunnel blip) replaces the old socket
    // instead of counting as another person online.
    if (clientId) {
      for (const existing of [...room]) {
        if (existing.clientId === clientId && existing !== socket) {
          room.delete(existing)
          try {
            existing.close(4001, 'replaced')
          } catch {
            // ignore
          }
        }
      }
    }

    room.add(socket)
    const peers = peerCount(code)

    socket.send(
      JSON.stringify({
        type: 'joined',
        code,
        peers,
      }),
    )
    broadcast(code, { type: 'peers', peers }, socket)

    socket.on('close', () => {
      const current = rooms.get(code)
      if (!current) return
      current.delete(socket)
      pruneRoom(current)
      if (current.size === 0) rooms.delete(code)
      else broadcast(code, { type: 'peers', peers: current.size })
    })
  })()
})

// In production, serve the built app.
app.use(express.static(join(__dirname, '../dist')))
app.get(/^(?!\/api)(?!\/ws).*/, (_req, res) => {
  res.sendFile(join(__dirname, '../dist/index.html'), (err) => {
    if (err) res.status(404).end()
  })
})

async function main() {
  await ensureSchema()
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Pelada API on http://0.0.0.0:${PORT}`)
  })
}

main().catch((err) => {
  console.error('Falha ao iniciar servidor:', err)
  process.exit(1)
})
