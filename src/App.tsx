import { useCallback, useRef, useState } from 'react'
import { LandingScreen } from './screens/LandingScreen'
import { HomeScreen } from './screens/HomeScreen'
import { RachaScreen } from './screens/RachaScreen'
import { usePelada } from './hooks/usePelada'
import { useRachaSync } from './hooks/useRachaSync'
import { clearSession, getUser } from './lib/session'
import type { PersistedPeladaState } from './lib/storage'
import './App.css'

export default function App() {
  const pelada = usePelada()
  const [user, setUser] = useState(() => getUser())
  const hydrateRef = useRef(pelada.hydrate)
  hydrateRef.current = pelada.hydrate
  const onRemoteState = useCallback((state: PersistedPeladaState) => {
    hydrateRef.current(state)
  }, [])

  const sync = useRachaSync({
    snapshot: pelada.snapshot,
    onRemoteState,
    loggedIn: Boolean(user),
  })

  function handleLoggedIn() {
    setUser(getUser())
  }

  function handleLogout() {
    clearSession()
    setUser(null)
    sync.leaveRacha()
  }

  function handleBackFromRacha() {
    sync.leaveRacha()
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
          pelada={pelada}
          title={sync.title}
          code={sync.code}
          canEdit={sync.canEdit}
          isOwner={sync.isOwner}
          peers={sync.peers}
          shareUrl={sync.shareUrl}
          status={sync.status}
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
          Vencedor fica · empate: você escolhe o próximo · 3 vitórias sai ·
          link = só ver · co-organizador edita.
        </p>
      </footer>
    </div>
  )
}
