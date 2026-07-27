import { useCallback, useEffect, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import {
  ApiError,
  createRacha,
  fetchRacha,
  listRachas,
  pushRachaState,
  rachaShareUrl,
  type RachaDetail,
  type RachaSummary,
} from '../lib/api'
import { getClientId } from '../lib/clientId'
import { getUser } from '../lib/session'
import type { PersistedPeladaState } from '../lib/storage'
import { getSupabase } from '../lib/supabase'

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
  if (!user) return false
  // Server is authoritative (owner or co-organizer).
  if (typeof canEditFlag === 'boolean') return canEditFlag
  return Boolean(ownerId && user.id === ownerId)
}

export function useRachaSync({ snapshot, onRemoteState, loggedIn }: Options) {
  const [code, setCode] = useState<string | null>(null)
  const [title, setTitle] = useState('Racha')
  const [ownerId, setOwnerId] = useState<string | null>(null)
  const [isOwner, setIsOwner] = useState(false)
  const [canEdit, setCanEdit] = useState(false)
  const [rev, setRev] = useState(0)
  const [peers, setPeers] = useState(0)
  const [creating, setCreating] = useState(false)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [myRachas, setMyRachas] = useState<RachaSummary[]>([])
  const [myRachasLoading, setMyRachasLoading] = useState(loggedIn)
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle')

  const revRef = useRef(0)
  const canEditRef = useRef(false)
  const forceViewOnlyRef = useRef(false)
  const applyingRemote = useRef(false)
  const ignoreLocalBumpRef = useRef(false)
  const localGenRef = useRef(0)
  const pushedGenRef = useRef(0)
  const pushingRef = useRef(false)
  const snapshotRef = useRef(snapshot)
  const attachedCodeRef = useRef<string | null>(null)
  const codeRef = useRef<string | null>(null)
  snapshotRef.current = snapshot
  revRef.current = rev
  canEditRef.current = canEdit
  codeRef.current = code

  const applyRemoteState = useCallback(
    (state: PersistedPeladaState) => {
      ignoreLocalBumpRef.current = true
      applyingRemote.current = true
      onRemoteState(state)
      queueMicrotask(() => {
        applyingRemote.current = false
      })
    },
    [onRemoteState],
  )

  const attachRacha = useCallback(
    (input: {
      code: string
      title?: string
      rev?: number
      ownerId?: string
      canEdit: boolean
      isOwner?: boolean
      forceViewOnly?: boolean
      state?: PersistedPeladaState
    }) => {
      const upper = input.code.toUpperCase()
      forceViewOnlyRef.current = Boolean(input.forceViewOnly)
      attachedCodeRef.current = upper
      localGenRef.current = 0
      pushedGenRef.current = 0
      setCode(upper)
      if (input.title) setTitle(input.title)
      if (typeof input.rev === 'number') {
        setRev(input.rev)
        revRef.current = input.rev
      }
      setOwnerId(input.ownerId ?? null)
      const owner =
        typeof input.isOwner === 'boolean'
          ? input.isOwner
          : Boolean(getUser() && input.ownerId && getUser()?.id === input.ownerId)
      setIsOwner(owner)
      setCanEdit(input.canEdit)
      canEditRef.current = input.canEdit
      if (input.state) {
        applyRemoteState(input.state)
      }
      const url = new URL(window.location.href)
      url.searchParams.set('racha', upper)
      window.history.replaceState({}, '', url.toString())
      setStatus('live')
      setError(null)
    },
    [applyRemoteState],
  )

  const leaveRacha = useCallback(() => {
    attachedCodeRef.current = null
    localGenRef.current = 0
    pushedGenRef.current = 0
    setCode(null)
    setOwnerId(null)
    setIsOwner(false)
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
      setMyRachasLoading(false)
      return [] as RachaSummary[]
    }
    setMyRachasLoading(true)
    const maxAttempts = 6
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const data = await listRachas()
        setMyRachas(data.rachas)
        setMyRachasLoading(false)
        return data.rachas
      } catch {
        // Dev boot race: Vite can call /api before the local server is listening.
        if (attempt < maxAttempts - 1) {
          await new Promise((resolve) => window.setTimeout(resolve, 350 * (attempt + 1)))
          continue
        }
        setMyRachas([])
        setMyRachasLoading(false)
        return []
      }
    }
    setMyRachasLoading(false)
    return []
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
        isOwner: Boolean(data.racha.isOwner),
        forceViewOnly: options.forceViewOnly,
        state: chosen.state,
      })

      return chosen.seededFromLocal
    },
    [attachRacha],
  )

  // Share / deep link: logged-in owner or co-organizer can edit; guests stay view-only.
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
        openFromDetail(data, { forceViewOnly: !data.racha.canEdit })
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

  // Re-check edit rights when login changes.
  useEffect(() => {
    if (!code) return
    if (forceViewOnlyRef.current) {
      setCanEdit(false)
      canEditRef.current = false
      setIsOwner(false)
      return
    }
    let cancelled = false
    void fetchRacha(code)
      .then((data) => {
        if (cancelled) return
        const editable = Boolean(data.racha.canEdit)
        setCanEdit(editable)
        canEditRef.current = editable
        setIsOwner(Boolean(data.racha.isOwner))
        if (data.racha.ownerId) setOwnerId(data.racha.ownerId)
      })
      .catch(() => {
        // keep current flags on transient errors
      })
    return () => {
      cancelled = true
    }
  }, [loggedIn, code])

  // Track organizer edits so stale websocket/push replies can't undo empate/results.
  useEffect(() => {
    if (!code || !canEdit) return
    if (ignoreLocalBumpRef.current) {
      ignoreLocalBumpRef.current = false
      pushedGenRef.current = localGenRef.current
      return
    }
    localGenRef.current += 1
  }, [snapshot, code, canEdit])

  const flushPush = useCallback(async () => {
    const activeCode = codeRef.current
    if (!activeCode || !canEditRef.current || pushingRef.current) return
    if (localGenRef.current === pushedGenRef.current) return

    pushingRef.current = true
    const gen = localGenRef.current
    try {
      let rev = revRef.current
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          const data = await pushRachaState(activeCode, snapshotRef.current, rev)
          revRef.current = data.racha.rev
          setRev(data.racha.rev)
          if (gen === localGenRef.current) {
            pushedGenRef.current = gen
          }
          setError(null)
          break
        } catch (err) {
          if (err instanceof ApiError && err.status === 409) {
            const body = err.body as { racha?: { rev: number; state: PersistedPeladaState } }
            if (body.racha) {
              // Organizer keeps local match result and retries on the newer rev.
              rev = body.racha.rev
              revRef.current = rev
              setRev(rev)
              continue
            }
          }
          if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
            setCanEdit(false)
            canEditRef.current = false
          }
          setError(err instanceof Error ? err.message : 'Falha ao sincronizar')
          break
        }
      }
    } finally {
      pushingRef.current = false
      if (
        canEditRef.current &&
        codeRef.current === activeCode &&
        localGenRef.current !== pushedGenRef.current
      ) {
        void flushPush()
      }
    }
  }, [])

  // Supabase Realtime: state sync + presence (online count)
  useEffect(() => {
    if (!code) return
    let closed = false
    const clientId = getClientId()
    setStatus('connecting')

    let channel: RealtimeChannel | null = null
    try {
      const supabase = getSupabase()
      channel = supabase
        .channel(`racha:${code}`, {
          config: { presence: { key: clientId } },
        })
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'rachas',
            filter: `code=eq.${code}`,
          },
          (payload) => {
            const row = payload.new as {
              rev?: number
              state?: PersistedPeladaState
            } | null
            if (!row || typeof row.rev !== 'number' || !row.state) return
            if (row.rev <= revRef.current) return

            // Pending local edit (empate/result): never let a stale broadcast wipe it.
            if (canEditRef.current && localGenRef.current !== pushedGenRef.current) {
              revRef.current = row.rev
              setRev(row.rev)
              void flushPush()
              return
            }

            if (
              canEditRef.current &&
              isRemoteEmpty(row.state) &&
              playerCount(snapshotRef.current) > 0
            ) {
              revRef.current = row.rev
              setRev(row.rev)
              void flushPush()
              return
            }

            revRef.current = row.rev
            setRev(row.rev)
            applyRemoteState(row.state)
          },
        )
        .on('presence', { event: 'sync' }, () => {
          if (closed || !channel) return
          const state = channel.presenceState()
          setPeers(Object.keys(state).length)
        })
        .subscribe(async (status) => {
          if (closed) return
          if (status === 'SUBSCRIBED') {
            setStatus('live')
            setError(null)
            await channel?.track({ clientId, at: Date.now() })
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setStatus('error')
            setError('Falha na conexão ao vivo. Recarregue a página.')
          }
        })
    } catch (err) {
      setStatus('error')
      setError(err instanceof Error ? err.message : 'Realtime indisponível')
    }

    return () => {
      closed = true
      if (channel) {
        void getSupabase().removeChannel(channel)
      }
      setPeers(0)
    }
  }, [code, applyRemoteState, flushPush])

  // Push local changes only when organizer can edit.
  useEffect(() => {
    if (!code || !canEdit || status !== 'live') return
    const handle = window.setTimeout(() => {
      void flushPush()
    }, 200)
    return () => window.clearTimeout(handle)
  }, [snapshot, code, status, canEdit, flushPush])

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
          isOwner: true,
          forceViewOnly: false,
          state: data.racha.state,
        })
        void refreshMine()
      } catch (err) {
        // One pelada per account: if it already exists, open that instead of
        // leaving the home screen looking empty / broken.
        if (err instanceof ApiError && err.status === 409) {
          const mine = await refreshMine()
          const existing = mine[0]
          if (existing) {
            await openOwned(existing.code)
            return
          }
        }
        setError(err instanceof Error ? err.message : 'Falha ao criar racha')
        throw err
      } finally {
        setCreating(false)
      }
    },
    [attachRacha, refreshMine, openOwned],
  )

  /** Entrada por código: co-organizador logado edita; demais só visualizam. */
  const joinAsViewer = useCallback(
    async (joinCode: string) => {
      setOpening(true)
      setError(null)
      try {
        const data = await fetchRacha(joinCode)
        openFromDetail(data, { forceViewOnly: !data.racha.canEdit })
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha ao entrar no racha')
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
    isOwner,
    canEdit,
    rev,
    peers,
    creating,
    opening,
    busy: creating || opening,
    error,
    status,
    myRachas,
    myRachasLoading,
    shareUrl: code ? rachaShareUrl(code) : null,
    createShared,
    joinAsViewer,
    openOwned,
    leaveRacha,
    refreshMine,
  }
}
