import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ApiError,
  createRacha,
  fetchRacha,
  listRachas,
  pushRachaState,
  rachaShareUrl,
  wsUrl,
  type RachaDetail,
  type RachaSummary,
} from '../lib/api'
import { getClientId } from '../lib/clientId'
import { getUser } from '../lib/session'
import type { PersistedPeladaState } from '../lib/storage'

type Options = {
  snapshot: PersistedPeladaState
  onRemoteState: (state: PersistedPeladaState) => void
  loggedIn: boolean
}

const emptyState = (): PersistedPeladaState => ({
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

function playerCount(state: PersistedPeladaState | undefined | null): number {
  return Array.isArray(state?.players) ? state.players.length : 0
}

function isRemoteEmpty(state: PersistedPeladaState): boolean {
  return (
    playerCount(state) === 0 &&
    (!state.teams || state.teams.length === 0) &&
    !state.match &&
    (!state.queue || state.queue.length === 0)
  )
}

/** Prefer remote when it has data; otherwise keep local session so we don't wipe names. */
function pickOwnerState(
  remote: PersistedPeladaState,
  local: PersistedPeladaState,
): { state: PersistedPeladaState; seededFromLocal: boolean } {
  if (!isRemoteEmpty(remote)) {
    return { state: remote, seededFromLocal: false }
  }
  if (playerCount(local) > 0) {
    return { state: local, seededFromLocal: true }
  }
  return { state: remote, seededFromLocal: false }
}

function resolveEditable(
  canEditFlag: boolean | undefined,
  ownerId: string | undefined,
  forceViewOnly: boolean,
): boolean {
  if (forceViewOnly) return false
  const user = getUser()
  return Boolean(canEditFlag || (user && ownerId && user.id === ownerId))
}

export function useRachaSync({ snapshot, onRemoteState, loggedIn }: Options) {
  const [code, setCode] = useState<string | null>(null)
  const [title, setTitle] = useState('Racha')
  const [ownerId, setOwnerId] = useState<string | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [rev, setRev] = useState(0)
  const [peers, setPeers] = useState(0)
  const [creating, setCreating] = useState(false)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [myRachas, setMyRachas] = useState<RachaSummary[]>([])
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle')

  const revRef = useRef(0)
  const canEditRef = useRef(false)
  const forceViewOnlyRef = useRef(false)
  const applyingRemote = useRef(false)
  const snapshotRef = useRef(snapshot)
  const attachedCodeRef = useRef<string | null>(null)
  snapshotRef.current = snapshot
  revRef.current = rev
  canEditRef.current = canEdit

  const attachRacha = useCallback(
    (input: {
      code: string
      title?: string
      rev?: number
      ownerId?: string
      canEdit: boolean
      forceViewOnly?: boolean
      state?: PersistedPeladaState
    }) => {
      const upper = input.code.toUpperCase()
      forceViewOnlyRef.current = Boolean(input.forceViewOnly)
      attachedCodeRef.current = upper
      setCode(upper)
      if (input.title) setTitle(input.title)
      if (typeof input.rev === 'number') {
        setRev(input.rev)
        revRef.current = input.rev
      }
      setOwnerId(input.ownerId ?? null)
      setCanEdit(input.canEdit)
      canEditRef.current = input.canEdit
      if (input.state) {
        applyingRemote.current = true
        onRemoteState(input.state)
        queueMicrotask(() => {
          applyingRemote.current = false
        })
      }
      const url = new URL(window.location.href)
      url.searchParams.set('racha', upper)
      window.history.replaceState({}, '', url.toString())
      setStatus('live')
      setError(null)
    },
    [onRemoteState],
  )

  const leaveRacha = useCallback(() => {
    attachedCodeRef.current = null
    setCode(null)
    setOwnerId(null)
    setCanEdit(false)
    canEditRef.current = false
    forceViewOnlyRef.current = false
    setRev(0)
    revRef.current = 0
    setPeers(0)
    setStatus('idle')
    setTitle('Racha')
    const url = new URL(window.location.href)
    url.searchParams.delete('racha')
    window.history.replaceState({}, '', url.toString())
  }, [])

  const refreshMine = useCallback(async () => {
    if (!loggedIn) {
      setMyRachas([])
      return
    }
    try {
      const data = await listRachas()
      setMyRachas(data.rachas)
    } catch {
      setMyRachas([])
    }
  }, [loggedIn])

  useEffect(() => {
    void refreshMine()
  }, [refreshMine])

  const openFromDetail = useCallback(
    (data: { racha: RachaDetail }, options: { forceViewOnly: boolean }) => {
      const editable = resolveEditable(
        data.racha.canEdit,
        data.racha.ownerId,
        options.forceViewOnly,
      )
      const remote = data.racha.state
      const local = snapshotRef.current
      const chosen =
        editable && !options.forceViewOnly
          ? pickOwnerState(remote, local)
          : { state: remote, seededFromLocal: false }

      attachRacha({
        code: data.racha.code,
        title: data.racha.title,
        rev: data.racha.rev,
        ownerId: data.racha.ownerId,
        canEdit: editable,
        forceViewOnly: options.forceViewOnly,
        state: chosen.state,
      })

      return chosen.seededFromLocal
    },
    [attachRacha],
  )

  // Open from share link once (owner can edit; guests view-only).
  // Clear opening on cleanup so React Strict Mode can't leave the UI stuck.
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('racha')
    if (!fromUrl) return
    if (attachedCodeRef.current === fromUrl.toUpperCase()) return

    let cancelled = false
    setOpening(true)
    setError(null)
    void fetchRacha(fromUrl)
      .then((data) => {
        if (cancelled) return
        openFromDetail(data, { forceViewOnly: false })
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message)
      })
      .finally(() => {
        if (!cancelled) setOpening(false)
      })

    return () => {
      cancelled = true
      setOpening(false)
    }
  }, [openFromDetail])

  // Keep canEdit in sync when login changes — unless code entry forced view-only.
  useEffect(() => {
    if (!code || !ownerId) return
    if (forceViewOnlyRef.current) {
      setCanEdit(false)
      canEditRef.current = false
      return
    }
    const user = getUser()
    const editable = Boolean(user && user.id === ownerId)
    setCanEdit(editable)
    canEditRef.current = editable
  }, [loggedIn, code, ownerId])

  // WebSocket live updates (viewers + editors)
  useEffect(() => {
    if (!code) return
    let closed = false
    let socket: WebSocket | null = null
    let retry: number | undefined
    const clientId = getClientId()

    const connect = () => {
      if (closed) return
      socket = new WebSocket(wsUrl(code, clientId))
      socket.onopen = () => {
        if (!closed) setStatus('live')
      }
      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type: string
            peers?: number
            rev?: number
            state?: PersistedPeladaState
          }
          if (msg.type === 'peers' || msg.type === 'joined') {
            if (typeof msg.peers === 'number') setPeers(msg.peers)
          }
          if (msg.type === 'state' && msg.state && typeof msg.rev === 'number') {
            if (msg.rev <= revRef.current) return
            // Don't let an empty remote wipe a richer local session the owner just seeded.
            if (
              canEditRef.current &&
              isRemoteEmpty(msg.state) &&
              playerCount(snapshotRef.current) > 0
            ) {
              setRev(msg.rev)
              revRef.current = msg.rev
              return
            }
            setRev(msg.rev)
            revRef.current = msg.rev
            applyingRemote.current = true
            onRemoteState(msg.state)
            queueMicrotask(() => {
              applyingRemote.current = false
            })
          }
        } catch {
          // ignore malformed
        }
      }
      socket.onclose = (event) => {
        if (closed) return
        // 4001 = replaced by a newer socket from this same tab — don't thrash reconnects.
        if (event.code === 4001) return
        setStatus('connecting')
        retry = window.setTimeout(connect, 1500)
      }
    }

    connect()
    return () => {
      closed = true
      if (retry) window.clearTimeout(retry)
      socket?.close()
    }
  }, [code, onRemoteState])

  // Push local changes only when organizer can edit.
  useEffect(() => {
    if (!code || !canEdit || applyingRemote.current) return
    if (status !== 'live') return

    const handle = window.setTimeout(() => {
      if (!canEditRef.current) return
      const currentRev = revRef.current
      void pushRachaState(code, snapshotRef.current, currentRev)
        .then((data) => {
          setRev(data.racha.rev)
          revRef.current = data.racha.rev
          setError(null)
        })
        .catch(async (err: unknown) => {
          if (err instanceof ApiError && err.status === 409) {
            const body = err.body as {
              racha?: { rev: number; state: PersistedPeladaState }
            }
            if (body.racha) {
              const remote = body.racha.state
              if (
                canEditRef.current &&
                isRemoteEmpty(remote) &&
                playerCount(snapshotRef.current) > 0
              ) {
                setRev(body.racha.rev)
                revRef.current = body.racha.rev
                // Retry push with local names on top of the newer rev.
                void pushRachaState(code, snapshotRef.current, body.racha.rev)
                  .then((data) => {
                    setRev(data.racha.rev)
                    revRef.current = data.racha.rev
                  })
                  .catch(() => {
                    /* next snapshot tick retries */
                  })
                return
              }
              setRev(body.racha.rev)
              revRef.current = body.racha.rev
              applyingRemote.current = true
              onRemoteState(body.racha.state)
              queueMicrotask(() => {
                applyingRemote.current = false
              })
              return
            }
          }
          if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
            setCanEdit(false)
            canEditRef.current = false
          }
          setError(err instanceof Error ? err.message : 'Falha ao sincronizar')
        })
    }, 350)

    return () => window.clearTimeout(handle)
  }, [snapshot, code, status, canEdit, onRemoteState])

  const createShared = useCallback(
    async (rachaTitle: string) => {
      setCreating(true)
      setError(null)
      try {
        const local = snapshotRef.current
        const seed = playerCount(local) > 0 ? local : emptyState()
        const data = await createRacha({
          title: rachaTitle || 'Racha',
          state: seed,
        })
        const user = getUser()
        attachRacha({
          code: data.racha.code,
          title: data.racha.title,
          rev: data.racha.rev,
          ownerId: data.racha.ownerId ?? user?.id,
          canEdit: true,
          forceViewOnly: false,
          state: data.racha.state,
        })
        void refreshMine()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha ao criar racha')
        throw err
      } finally {
        setCreating(false)
      }
    },
    [attachRacha, refreshMine],
  )

  /** Entrada por código na tela inicial: sempre só visualização. */
  const joinAsViewer = useCallback(
    async (joinCode: string) => {
      setOpening(true)
      setError(null)
      try {
        const data = await fetchRacha(joinCode)
        openFromDetail(data, { forceViewOnly: true })
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha ao entrar no racha')
        throw err
      } finally {
        setOpening(false)
      }
    },
    [openFromDetail],
  )

  const openOwned = useCallback(
    async (rachaCode: string) => {
      setOpening(true)
      setError(null)
      try {
        const data = await fetchRacha(rachaCode)
        openFromDetail(data, { forceViewOnly: false })
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha ao abrir racha')
        throw err
      } finally {
        setOpening(false)
      }
    },
    [openFromDetail],
  )

  return {
    code,
    title,
    ownerId,
    canEdit,
    rev,
    peers,
    creating,
    opening,
    busy: creating || opening,
    error,
    status,
    myRachas,
    shareUrl: code ? rachaShareUrl(code) : null,
    createShared,
    joinAsViewer,
    openOwned,
    leaveRacha,
    refreshMine,
  }
}
