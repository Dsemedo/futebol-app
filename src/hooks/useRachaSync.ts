import { useCallback, useEffect, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import {
  ApiError,
  createRacha,
  deleteRacha,
  fetchRacha,
  listRachas,
  pushRachaState,
  rachaShareUrl,
  renameRacha,
  type RachaDetail,
  type RachaSummary,
} from '../lib/api'
import { getClientId } from '../lib/clientId'
import { getUser } from '../lib/session'
import type { PersistedRachaState } from '../lib/storage'
import { getSupabase } from '../lib/supabase'
import { mergeGoals, normalizeGoals, sameMatch } from '../lib/goals'
import { nextPollDelayMs, nextPushRetryDelayMs } from '../lib/syncPolicy'

type Options = {
  snapshot: PersistedRachaState
  onRemoteState: (state: PersistedRachaState) => void
  loggedIn: boolean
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
  const pushFailuresRef = useRef(0)
  const pushRetryTimerRef = useRef<number | null>(null)
  const realtimeLiveRef = useRef(false)
  const prevLoggedInRef = useRef(loggedIn)
  const reschedulePollRef = useRef<() => void>(() => {})
  const snapshotRef = useRef(snapshot)
  const snapshotSigRef = useRef('')
  const attachedCodeRef = useRef<string | null>(null)
  const codeRef = useRef<string | null>(null)
  const channelRef = useRef<RealtimeChannel | null>(null)
  /** Last state the server confirmed: the common base when two organizers edit at once. */
  const serverStateRef = useRef<PersistedRachaState | null>(null)
  snapshotRef.current = snapshot
  revRef.current = rev
  canEditRef.current = canEdit
  codeRef.current = code

  const clearPushRetryTimer = useCallback(() => {
    if (pushRetryTimerRef.current !== null) {
      window.clearTimeout(pushRetryTimerRef.current)
      pushRetryTimerRef.current = null
    }
  }, [])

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

  /**
   * Another organizer saved while this device had unsent edits. Same match:
   * keep both sides' goals instead of overwriting theirs. Different match:
   * null, and the local state wins as before.
   */
  const mergeRemoteGoals = useCallback((remote: PersistedRachaState): PersistedRachaState | null => {
    const local = snapshotRef.current
    if (!sameMatch(local.match, remote.match)) return null
    const base = serverStateRef.current
    const baseGoals = base && sameMatch(base.match, local.match) ? normalizeGoals(base.goals) : []
    return {
      ...local,
      goals: mergeGoals(baseGoals, local.goals ?? [], normalizeGoals(remote.goals)),
    }
  }, [])

  const adoptMergedState = useCallback(
    (merged: PersistedRachaState) => {
      // flushPush reads the ref before React re-renders with the merged state.
      snapshotRef.current = merged
      applyRemoteState(merged)
    },
    [applyRemoteState],
  )

  const ingestRemote = useCallback(
    (incomingRev: number, state: PersistedRachaState) => {
      if (incomingRev <= revRef.current) return

      // Pending local edit: adopt newer rev, merge goals, and push on top.
      if (canEditRef.current && localGenRef.current !== pushedGenRef.current) {
        revRef.current = incomingRev
        setRev(incomingRev)
        const merged = mergeRemoteGoals(state)
        serverStateRef.current = state
        if (merged) adoptMergedState(merged)
        void flushPushRef.current()
        return
      }

      revRef.current = incomingRev
      setRev(incomingRev)
      serverStateRef.current = state
      applyRemoteState(state)
    },
    [applyRemoteState, adoptMergedState, mergeRemoteGoals],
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
      clearPushRetryTimer()
      pushFailuresRef.current = 0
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
      serverStateRef.current = input.state ?? null
      if (input.state) {
        applyRemoteState(input.state)
      }
      const url = new URL(window.location.href)
      url.searchParams.set('racha', upper)
      window.history.replaceState({}, '', url.toString())
      setStatus('live')
      setError(null)
    },
    [applyRemoteState, clearPushRetryTimer],
  )

  const leaveRacha = useCallback(() => {
    clearPushRetryTimer()
    pushFailuresRef.current = 0
    realtimeLiveRef.current = false
    attachedCodeRef.current = null
    serverStateRef.current = null
    localGenRef.current = 0
    pushedGenRef.current = 0
    snapshotSigRef.current = ''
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
  }, [clearPushRetryTimer])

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
      // The server is the only source of truth: local state may belong to another racha.
      attachRacha({
        code: data.racha.code,
        title: data.racha.title,
        rev: data.racha.rev,
        ownerId: data.racha.ownerId,
        canEdit: editable,
        isOwner: Boolean(data.racha.isOwner),
        forceViewOnly: options.forceViewOnly,
        state: data.racha.state,
      })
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

  // Re-check edit rights only when login state actually changes while a racha is open.
  useEffect(() => {
    const authChanged = prevLoggedInRef.current !== loggedIn
    prevLoggedInRef.current = loggedIn
    if (!authChanged || !code) return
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
    if (!snapshotSigRef.current) {
      // First observation after attach or edit-rights flip: establish baseline without pushing.
      snapshotSigRef.current = sig
      ignoreLocalBumpRef.current = false
      pushedGenRef.current = localGenRef.current
      return
    }
    if (sig === snapshotSigRef.current) {
      // Clear remote-hydrate marker even if normalized state matched the previous snapshot.
      ignoreLocalBumpRef.current = false
      return
    }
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

    clearPushRetryTimer()
    pushingRef.current = true
    const gen = localGenRef.current
    let succeeded = false
    try {
      let rev = revRef.current
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          const data = await pushRachaState(activeCode, snapshotRef.current, rev)
          revRef.current = data.racha.rev
          setRev(data.racha.rev)
          serverStateRef.current = data.racha.state
          if (gen === localGenRef.current) {
            pushedGenRef.current = gen
          }
          pushFailuresRef.current = 0
          succeeded = true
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
              // Organizer keeps local match result and retries on the newer rev,
              // merging goals the other organizer recorded in the same match.
              rev = body.racha.rev
              revRef.current = rev
              setRev(rev)
              const merged = mergeRemoteGoals(body.racha.state)
              serverStateRef.current = body.racha.state
              if (merged) adoptMergedState(merged)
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
        if (succeeded) {
          // A newer local edit arrived while this push was in flight: send it right away.
          void flushPush()
        } else {
          // Back off exponentially after a network/server error instead of tight-looping at 0ms.
          pushFailuresRef.current += 1
          const delay = nextPushRetryDelayMs(pushFailuresRef.current)
          pushRetryTimerRef.current = window.setTimeout(() => {
            pushRetryTimerRef.current = null
            void flushPushRef.current()
          }, delay)
        }
      }
    }
  }, [adoptMergedState, clearPushRetryTimer, mergeRemoteGoals])

  flushPushRef.current = flushPush

  useEffect(() => () => clearPushRetryTimer(), [clearPushRetryTimer])

  // Supabase Realtime: broadcast (primary) + postgres_changes (backup) + presence.
  // Polling below is the safety net — users should not see Realtime blips as errors.
  useEffect(() => {
    if (!code) return
    let closed = false
    const clientId = getClientId()
    realtimeLiveRef.current = false
    setStatus('connecting')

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
            realtimeLiveRef.current = true
            channelRef.current = channel
            setStatus('live')
            reschedulePollRef.current()
            await channel?.track({ clientId, at: Date.now() })
          } else if (
            subStatus === 'CHANNEL_ERROR' ||
            subStatus === 'TIMED_OUT' ||
            subStatus === 'CLOSED'
          ) {
            realtimeLiveRef.current = false
            channelRef.current = null
            setStatus('live')
            reschedulePollRef.current()
            console.warn('[sync] Realtime', subStatus, '— polling continua ativo')
          }
        })
      channelRef.current = channel
    } catch (err) {
      realtimeLiveRef.current = false
      channelRef.current = null
      setStatus('live')
      reschedulePollRef.current()
      console.warn('[sync] Realtime indisponível — polling continua ativo', err)
    }

    return () => {
      closed = true
      realtimeLiveRef.current = false
      channelRef.current = null
      if (channel) {
        void getSupabase().removeChannel(channel)
      }
      setPeers(0)
    }
  }, [code, ingestRemote])

  // Adaptive safety-net poll: 15-18s while Realtime is live, 5-6.5s fallback,
  // paused in hidden tabs, and jittered so 200+ users don't synchronize requests.
  useEffect(() => {
    if (!code) return
    let cancelled = false
    let pulling = false
    let timerId: number | null = null

    const clearTimer = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId)
        timerId = null
      }
    }

    const scheduleNext = () => {
      clearTimer()
      if (cancelled) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return
      }
      const delay = nextPollDelayMs(realtimeLiveRef.current)
      timerId = window.setTimeout(() => {
        timerId = null
        void pull()
      }, delay)
    }

    const pull = async () => {
      if (cancelled || pulling) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return
      }
      pulling = true
      try {
        const data = await fetchRacha(code)
        if (cancelled) return
        ingestRemote(data.racha.rev, data.racha.state)
      } catch {
        // Transient network errors — next tick retries.
      } finally {
        pulling = false
        scheduleNext()
      }
    }

    reschedulePollRef.current = scheduleNext

    const onVisible = () => {
      if (cancelled) return
      if (document.visibilityState === 'hidden') {
        clearTimer()
      } else {
        clearTimer()
        void pull()
      }
    }

    const onOnline = () => {
      if (cancelled) return
      clearTimer()
      void pull()
      if (canEditRef.current && localGenRef.current !== pushedGenRef.current) {
        pushFailuresRef.current = 0
        void flushPushRef.current()
      }
    }

    // Initial state was just loaded by the caller that attached `code`; start on the schedule.
    scheduleNext()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)

    return () => {
      cancelled = true
      clearTimer()
      reschedulePollRef.current = () => {}
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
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
        const data = await createRacha({ title: rachaTitle || 'Racha' })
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
        // 403 = conta ainda não aceita; 409 = limite de rachas — show the server message as-is.
        setError(err instanceof Error ? err.message : 'Falha ao criar racha')
        throw err
      } finally {
        setCreating(false)
      }
    },
    [attachRacha, refreshMine],
  )

  const renameCurrent = useCallback(
    async (nextTitle: string) => {
      if (!code) return
      const data = await renameRacha(code, nextTitle)
      setTitle(data.racha.title)
      void refreshMine()
    },
    [code, refreshMine],
  )

  /** Deletes the open racha on the server; the caller leaves the screen afterwards. */
  const deleteCurrent = useCallback(async () => {
    if (!code) return
    await deleteRacha(code)
    void refreshMine()
  }, [code, refreshMine])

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
    renameCurrent,
    deleteCurrent,
    joinAsViewer,
    openOwned,
    leaveRacha,
    refreshMine,
  }
}
