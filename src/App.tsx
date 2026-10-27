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

export default function App() {
  const racha = useRacha()
  const [user, setUser] = useState<SessionUser | null>(() => getUser())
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
    racha.clearLocal()
    setUser(getUser())
  }

  function handleLogout() {
    clearSession()
    setUser(null)
    sync.leaveRacha()
    racha.clearLocal()
  }

  function handleBackFromRacha() {
    sync.leaveRacha()
    racha.clearLocal()
  }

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
        />
      ) : (
        <LandingScreen
          onLoggedIn={handleLoggedIn}
          onJoinCode={sync.joinAsViewer}
          busy={sync.opening}
          error={sync.error}
        />
      )}

      <footer className="footer">
        <p>
          Vencedor fica · empate: você escolhe o próximo · link = só ver ·
          co-organizador edita.
        </p>
      </footer>
    </div>
  )
}
