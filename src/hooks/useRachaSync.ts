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
import type { PersistedRachaState } from '../lib/storage'
import { getSupabase } from '../lib/supabase'

type Options = {
  snapshot: PersistedRachaState
  onRemoteState: (state: PersistedRachaState) => void
  loggedIn: boolean
}

const emptyState = (): PersistedRachaState => ({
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

function playerCount(state: PersistedRachaState | undefined | null): number {
  return Array.isArray(state?.players) ? state.players.length : 0
}

function isRemoteEmpty(state: PersistedRachaState): boolean {
  return (
    playerCount(state) === 0 &&
    (!state.teams || state.teams.length === 0) &&
    !state.match &&
    (!state.queue || state.queue.length === 0)
  )
}

/** Prefer remote when it has data; otherwise keep local session so we don't wipe names. */
function pickOwnerState(
  remote: PersistedRachaState,
  local: PersistedRachaState,
): { state: PersistedRachaState; seededFromLocal: boolean } {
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
  /** Soft Realtime degradation — polling still works; not a hard failure. */
  const [syncNotice, setSyncNotice] = useState<string | null>(null)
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
  const snapshotSigRef = useRef('')
  const unstableTimerRef = useRef<number | null>(null)

  const clearUnstableTimer = useCallback(() => {
    if (unstableTimerRef.current != null) {
      window.clearTimeout(unstableTimerRef.current)
      unstableTimerRef.current = null
    }
  }, [])

  const markRealtimeUnstable = useCallback(() => {
    // Brief CHANNEL_ERROR/TIMED_OUT blips are normal on mobile — only warn if it sticks.
    if (unstableTimerRef.current != null) return
    unstableTimerRef.current = window.setTimeout(() => {
      unstableTimerRef.current = null
      setSyncNotice('Sync ao vivo oscilando — ainda atualiza, só um pouco mais lento.')
    }, 5000)
  }, [])
  const attachedCodeRef = useRef<string | null>(null)
  const codeRef = useRef<string | null>(null)
  const channelRef = useRef<RealtimeChannel | null>(null)
  snapshotRef.current = snapshot
  revRef.current = rev
  canEditRef.current = canEdit
  codeRef.current = code

  const applyRemoteState = useCallback(
    (state: PersistedRachaState) => {
      ignoreLocalBumpRef.current = true
      applyingRemote.current = true
      onRemoteState(state)
      queueMicrotask(() => {
        applyingRemote.current = false
      })
    },
    [onRemoteState],
  )

  const ingestRemote = useCallback(
    (incomingRev: number, state: PersistedRachaState) => {
      if (incomingRev <= revRef.current) return

      // Pending local edit: adopt newer rev and push our state on top.
      if (canEditRef.current && localGenRef.current !== pushedGenRef.current) {
        revRef.current = incomingRev
        setRev(incomingRev)
        void flushPushRef.current()
        return
      }

      if (
        canEditRef.current &&
        isRemoteEmpty(state) &&
        playerCount(snapshotRef.current) > 0
      ) {
        revRef.current = incomingRev
        setRev(incomingRev)
        void flushPushRef.current()
        return
      }

      revRef.current = incomingRev
      setRev(incomingRev)
      applyRemoteState(state)
    },
    [applyRemoteState],
  )

  const flushPushRef = useRef<() => Promise<void>>(async () => {})

  const attachRacha = useCallback(
    (input: {
      code: string
      title?: string
      rev?: number
      ownerId?: string
      canEdit: boolean
      isOwner?: boolean
      forceViewOnly?: boolean
      state?: PersistedRachaState
    }) => {
      const upper = input.code.toUpperCase()
      forceViewOnlyRef.current = Boolean(input.forceViewOnly)
      attachedCodeRef.current = upper
      localGenRef.current = 0
      pushedGenRef.current = 0
      snapshotSigRef.current = ''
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
      setSyncNotice(null)
      clearUnstableTimer()
    },
    [applyRemoteState, clearUnstableTimer],
  )

  const leaveRacha = useCallback(() => {
    attachedCodeRef.current = null
    localGenRef.current = 0
    pushedGenRef.current = 0
    snapshotSigRef.current = ''
    clearUnstableTimer()
    setSyncNotice(null)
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
  }, [clearUnstableTimer])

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
  // Compare serialized content: a new object identity (peer presence, status)
  // must not look like a match result.
  useEffect(() => {
    if (!code || !canEdit) return
    const sig = JSON.stringify(snapshot)
    if (sig === snapshotSigRef.current) return
    snapshotSigRef.current = sig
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

          // Fan-out immediately — postgres_changes alone is unreliable for viewers.
          const channel = channelRef.current
          if (channel) {
            void channel.send({
              type: 'broadcast',
              event: 'racha_state',
              payload: {
                rev: data.racha.rev,
                state: data.racha.state,
                from: getClientId(),
              },
            })
          }
          break
        } catch (err) {
          if (err instanceof ApiError && err.status === 409) {
            const body = err.body as { racha?: { rev: number; state: PersistedRachaState } }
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

  flushPushRef.current = flushPush

  // Supabase Realtime: broadcast (primary) + postgres_changes (backup) + presence
  useEffect(() => {
    if (!code) return
    let closed = false
    const clientId = getClientId()
    setStatus('connecting')
    clearUnstableTimer()

    let channel: RealtimeChannel | null = null
    try {
      const supabase = getSupabase()
      channel = supabase
        .channel(`racha:${code}`, {
          config: {
            presence: { key: clientId },
            broadcast: { self: false },
          },
        })
        .on('broadcast', { event: 'racha_state' }, ({ payload }) => {
          const body = payload as {
            rev?: number
            state?: PersistedRachaState
            from?: string
          }
          if (typeof body.rev !== 'number' || !body.state) return
          if (body.from === clientId) return
          ingestRemote(body.rev, body.state)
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
              state?: PersistedRachaState
            } | null
            if (!row || typeof row.rev !== 'number' || !row.state) return
            ingestRemote(row.rev, row.state)
          },
        )
        .on('presence', { event: 'sync' }, () => {
          if (closed || !channel) return
          const state = channel.presenceState()
          setPeers(Object.keys(state).length)
        })
        .subscribe(async (subStatus) => {
          if (closed) return
          if (subStatus === 'SUBSCRIBED') {
            channelRef.current = channel
            clearUnstableTimer()
            setSyncNotice(null)
            setStatus('live')
            await channel?.track({ clientId, at: Date.now() })
          } else if (subStatus === 'CHANNEL_ERROR' || subStatus === 'TIMED_OUT') {
            channelRef.current = null
            // Polling below still keeps viewers in sync — warn only if it sticks.
            setStatus('live')
            markRealtimeUnstable()
          }
        })
      channelRef.current = channel
    } catch (err) {
      channelRef.current = null
      setStatus('live')
      // Missing env / client init — show soft notice; polling still runs.
      setSyncNotice(
        err instanceof Error
          ? err.message
          : 'Realtime indisponível — atualizando periodicamente.',
      )
    }

    return () => {
      closed = true
      clearUnstableTimer()
      channelRef.current = null
      if (channel) {
        void getSupabase().removeChannel(channel)
      }
      setPeers(0)
    }
  }, [code, ingestRemote, clearUnstableTimer, markRealtimeUnstable])

  // Fallback poll so viewers never depend only on Realtime delivery.
  useEffect(() => {
    if (!code) return
    let cancelled = false

    const pull = async () => {
      try {
        const data = await fetchRacha(code)
        if (cancelled) return
        ingestRemote(data.racha.rev, data.racha.state)
      } catch {
        // Transient network errors — next tick retries.
      }
    }

    void pull()
    const id = window.setInterval(() => {
      void pull()
    }, 2000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [code, ingestRemote])

  // Push local changes whenever the organizer can edit (do not wait for Realtime).
  useEffect(() => {
    if (!code || !canEdit) return
    const handle = window.setTimeout(() => {
      void flushPush()
    }, 150)
    return () => window.clearTimeout(handle)
  }, [snapshot, code, canEdit, flushPush])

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
        // One racha per owned account: if it already exists, open that instead of
        // leaving the home screen looking empty / broken.
        if (err instanceof ApiError && err.status === 409) {
          const mine = await refreshMine()
          const existing = mine[0]
          if (existing) {
            await openOwned(existing.code)
            return
          }
        }
        // 403 = conta ainda não aceita — surface the server message as-is.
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
    syncNotice,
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
