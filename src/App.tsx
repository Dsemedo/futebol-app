import { useCallback, useEffect, useRef, useState } from 'react'
import { LandingScreen } from './screens/LandingScreen'
import { HomeScreen } from './screens/HomeScreen'
import { RachaScreen } from './screens/RachaScreen'
import { useRacha } from './hooks/useRacha'
import { useRachaSync } from './hooks/useRachaSync'
import { fetchMe } from './lib/api'
import {
  clearSession,
  getToken,
  getUser,
  updateSessionUser,
  type SessionUser,
} from './lib/session'
import type { PersistedRachaState } from './lib/storage'
import './App.css'

const LOCAL_TITLE_KEY = 'meu-racha-local-title-v1'

function readLocalTitle(): string {
  try {
    return localStorage.getItem(LOCAL_TITLE_KEY)?.trim() || 'Racha no celular'
  } catch {
    return 'Racha no celular'
  }
}

export default function App() {
  const racha = useRacha()
  const [user, setUser] = useState<SessionUser | null>(() => getUser())
  const [localOpen, setLocalOpen] = useState(false)
  const [localTitle, setLocalTitle] = useState(readLocalTitle)
  const [authInitialTab, setAuthInitialTab] = useState<'login' | 'register'>('login')
  const hydrateRef = useRef(racha.hydrate)
  hydrateRef.current = racha.hydrate
  const onRemoteState = useCallback((state: PersistedRachaState) => {
    hydrateRef.current(state)
  }, [])

  const sync = useRachaSync({
    snapshot: racha.snapshot,
    onRemoteState,
    loggedIn: Boolean(user),
  })

  useEffect(() => {
    if (!getToken()) return
    let cancelled = false
    void fetchMe()
      .then((data) => {
        if (cancelled) return
        updateSessionUser(data.user)
        setUser(data.user)
      })
      .catch(() => {
        // Keep cached session; next protected action will surface auth errors.
      })
    return () => {
      cancelled = true
    }
  }, [])

  function handleLoggedIn() {
    // Another account may have used this device: never carry its names over.
    setLocalOpen(false)
    setAuthInitialTab('login')
    racha.clearLocal()
    setUser(getUser())
  }

  function handleLogout() {
    clearSession()
    setUser(null)
    setLocalOpen(false)
    setAuthInitialTab('login')
    sync.leaveRacha()
    racha.clearLocal()
  }

  function handleBackFromRacha() {
    if (sync.code) {
      sync.leaveRacha()
      racha.clearLocal()
      return
    }
    setAuthInitialTab('login')
    setLocalOpen(false)
  }

  async function handleRenameLocal(nextTitle: string) {
    const clean = nextTitle.trim() || 'Racha no celular'
    setLocalTitle(clean)
    try {
      localStorage.setItem(LOCAL_TITLE_KEY, clean)
    } catch {
      // ignore storage errors
    }
  }

  async function handleDeleteRacha() {
    await sync.deleteCurrent()
    handleBackFromRacha()
  }

  const hasSavedLocal = !sync.code && (racha.players.length > 0 || racha.history.length > 0)

  return (
    <div className="app">
      <div className="atmosphere" aria-hidden="true">
        <div className="turf" />
        <div className="floodlight floodlight-left" />
        <div className="floodlight floodlight-right" />
        <div className="noise" />
      </div>

      {sync.code ? (
        <RachaScreen
          racha={racha}
          title={sync.title}
          code={sync.code}
          canEdit={sync.canEdit}
          isOwner={sync.isOwner}
          peers={sync.peers}
          shareUrl={sync.shareUrl}
          status={sync.status}
          error={sync.error}
          onBack={handleBackFromRacha}
          onRename={sync.renameCurrent}
          onDelete={handleDeleteRacha}
        />
      ) : localOpen ? (
        <RachaScreen
          racha={racha}
          title={localTitle}
          code="LOCAL"
          canEdit={true}
          isOwner={true}
          peers={1}
          shareUrl={null}
          status="idle"
          isLocalMode={true}
          onGoOnline={() => {
            setAuthInitialTab('register')
            setLocalOpen(false)
          }}
          onBack={handleBackFromRacha}
          onRename={handleRenameLocal}
          onDelete={async () => {
            racha.fullReset()
            setLocalOpen(false)
          }}
        />
      ) : user ? (
        <HomeScreen
          user={user}
          rachas={sync.myRachas}
          rachasLoading={sync.myRachasLoading}
          creating={sync.creating}
          opening={sync.opening}
          error={sync.error}
          onLogout={handleLogout}
          onOpen={sync.openOwned}
          onCreate={sync.createShared}
          onOpenLocal={() => setLocalOpen(true)}
        />
      ) : (
        <LandingScreen
          initialTab={authInitialTab}
          onLoggedIn={handleLoggedIn}
          onJoinCode={sync.joinAsViewer}
          onStartLocal={() => setLocalOpen(true)}
          hasSavedLocal={hasSavedLocal}
          busy={sync.opening}
          error={sync.error}
        />
      )}
    </div>
  )
}
