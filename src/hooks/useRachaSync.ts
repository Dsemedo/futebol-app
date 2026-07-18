import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ApiError,
  createRacha,
  fetchRacha,
  listRachas,
  pushRachaState,
  rachaShareUrl,
  wsUrl,
  type RachaSummary,
} from '../lib/api'
import { getActiveRachaCode, setActiveRachaCode } from '../lib/session'
import type { PersistedPeladaState } from '../lib/storage'

type Options = {
  snapshot: PersistedPeladaState
  onRemoteState: (state: PersistedPeladaState) => void
  loggedIn: boolean
}

export function useRachaSync({ snapshot, onRemoteState, loggedIn }: Options) {
  const [code, setCode] = useState<string | null>(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('racha')
    return (fromUrl || getActiveRachaCode() || '').toUpperCase() || null
  })
  const [title, setTitle] = useState('Racha')
  const [rev, setRev] = useState(0)
  const [peers, setPeers] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [myRachas, setMyRachas] = useState<RachaSummary[]>([])
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle')

  const revRef = useRef(0)
  const applyingRemote = useRef(false)
  const snapshotRef = useRef(snapshot)
  snapshotRef.current = snapshot
  revRef.current = rev

  const attachCode = useCallback((next: string, nextTitle?: string, nextRev?: number) => {
    const upper = next.toUpperCase()
    setCode(upper)
    setActiveRachaCode(upper)
    if (nextTitle) setTitle(nextTitle)
    if (typeof nextRev === 'number') {
      setRev(nextRev)
      revRef.current = nextRev
    }
    const url = new URL(window.location.href)
    url.searchParams.set('racha', upper)
    window.history.replaceState({}, '', url.toString())
  }, [])

  const leaveRacha = useCallback(() => {
    setCode(null)
    setActiveRachaCode(null)
    setRev(0)
    revRef.current = 0
    setPeers(0)
    setStatus('idle')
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

  // Load racha from URL/code
  useEffect(() => {
    if (!code) return
    let cancelled = false
    setStatus('connecting')
    setError(null)
    void fetchRacha(code)
      .then((data) => {
        if (cancelled) return
        setTitle(data.racha.title)
        setRev(data.racha.rev)
        revRef.current = data.racha.rev
        applyingRemote.current = true
        onRemoteState(data.racha.state)
        queueMicrotask(() => {
          applyingRemote.current = false
        })
        setStatus('live')
      })
      .catch((err: Error) => {
        if (cancelled) return
        setError(err.message)
        setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [code, onRemoteState])

  // WebSocket live updates
  useEffect(() => {
    if (!code) return
    let closed = false
    let socket: WebSocket | null = null
    let retry: number | undefined

    const connect = () => {
      socket = new WebSocket(wsUrl(code))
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
      socket.onclose = () => {
        if (closed) return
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

  // Push local changes
  useEffect(() => {
    if (!code || applyingRemote.current) return
    if (status !== 'live') return

    const handle = window.setTimeout(() => {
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
          setError(err instanceof Error ? err.message : 'Falha ao sincronizar')
        })
    }, 350)

    return () => window.clearTimeout(handle)
  }, [snapshot, code, status, onRemoteState])

  const createShared = useCallback(
    async (rachaTitle: string) => {
      setBusy(true)
      setError(null)
      try {
        const data = await createRacha({
          title: rachaTitle || 'Racha',
          state: snapshotRef.current,
        })
        attachCode(data.racha.code, data.racha.title, data.racha.rev)
        await refreshMine()
        setStatus('live')
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha ao criar racha')
      } finally {
        setBusy(false)
      }
    },
    [attachCode, refreshMine],
  )

  const joinShared = useCallback(
    async (joinCode: string) => {
      setBusy(true)
      setError(null)
      try {
        const data = await fetchRacha(joinCode)
        attachCode(data.racha.code, data.racha.title, data.racha.rev)
        applyingRemote.current = true
        onRemoteState(data.racha.state)
        queueMicrotask(() => {
          applyingRemote.current = false
        })
        setStatus('live')
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha ao entrar no racha')
      } finally {
        setBusy(false)
      }
    },
    [attachCode, onRemoteState],
  )

  return {
    code,
    title,
    rev,
    peers,
    busy,
    error,
    status,
    myRachas,
    shareUrl: code ? rachaShareUrl(code) : null,
    createShared,
    joinShared,
    leaveRacha,
    openRacha: attachCode,
    refreshMine,
  }
}
