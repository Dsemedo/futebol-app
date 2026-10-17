import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Participants } from '../components/Participants'
import { MatchArena } from '../components/MatchArena'
import { HistoryStrip } from '../components/HistoryStrip'
import type { TimerStatus } from '../hooks/useMatchTimer'
import {
  addRachaEditor,
  listRachaEditors,
  removeRachaEditor,
  type RachaEditor,
} from '../lib/api'
import { hasFieldVacancy } from '../lib/racha'
import type { useRacha } from '../hooks/useRacha'

type RachaApi = ReturnType<typeof useRacha>
type DeskMode = 'prepare' | 'live'

type Props = {
  racha: RachaApi
  title: string
  code: string
  canEdit: boolean
  isOwner: boolean
  peers: number
  shareUrl: string | null
  status: string
  error?: string | null
  syncNotice?: string | null
  onBack: () => void
}

function hasLiveMatch(racha: RachaApi) {
  return Boolean(racha.match && (racha.phase === 'ready' || racha.phase === 'playing'))
}

export function RachaScreen({
  racha,
  title,
  code,
  canEdit,
  isOwner,
  peers,
  shareUrl,
  status,
  error,
  syncNotice,
  onBack,
}: Props) {
  const [copied, setCopied] = useState(false)
  const [timerStatus, setTimerStatus] = useState<TimerStatus>('idle')
  const [editors, setEditors] = useState<RachaEditor[]>([])
  const [editorEmail, setEditorEmail] = useState('')
  const [editorsBusy, setEditorsBusy] = useState(false)
  const [editorsError, setEditorsError] = useState<string | null>(null)
  const [mode, setMode] = useState<DeskMode>(() =>
    hasLiveMatch(racha) ? 'live' : 'prepare',
  )
  const [settingsOpen, setSettingsOpen] = useState(false)
  const wasLiveRef = useRef(hasLiveMatch(racha))

  const inMatch = racha.phase === 'ready' || racha.phase === 'playing'
  const live = hasLiveMatch(racha)
  const fieldPlayerIds = new Set(
    racha.match
      ? [...racha.match.sideA.playerIds, ...racha.match.sideB.playerIds]
      : [],
  )
  const canSubstitute =
    canEdit &&
    racha.phase === 'playing' &&
    (timerStatus === 'paused' || timerStatus === 'finished')
  const fieldVacancy = Boolean(
    racha.match && hasFieldVacancy(racha.match, racha.playersPerTeam),
  )
  const loanPlayerIds = new Set(racha.loans.map((loan) => loan.playerId))

  const onTimerStatusChange = useCallback((status: TimerStatus) => {
    setTimerStatus(status)
  }, [])

  const refreshEditors = useCallback(async () => {
    if (!canEdit) {
      setEditors([])
      return
    }
    try {
      const data = await listRachaEditors(code)
      setEditors(data.editors)
      setEditorsError(null)
    } catch (err) {
      setEditorsError(err instanceof Error ? err.message : 'Falha ao carregar co-organizadores')
    }
  }, [canEdit, code])

  useEffect(() => {
    void refreshEditors()
  }, [refreshEditors])

  // Jump to Em campo only when a match appears or disappears — never trap the user.
  useEffect(() => {
    if (live && !wasLiveRef.current) {
      setMode('live')
      setSettingsOpen(false)
    }
    if (!live && wasLiveRef.current) {
      setMode('prepare')
    }
    wasLiveRef.current = live
  }, [live])

  async function copyShare() {
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt('Copie o link:', shareUrl)
    }
  }

  async function handleAddEditor(event: FormEvent) {
    event.preventDefault()
    if (!isOwner) return
    setEditorsBusy(true)
    setEditorsError(null)
    try {
      await addRachaEditor(code, editorEmail.trim())
      setEditorEmail('')
      await refreshEditors()
    } catch (err) {
      setEditorsError(err instanceof Error ? err.message : 'Não deu pra adicionar')
    } finally {
      setEditorsBusy(false)
    }
  }

  async function handleRemoveEditor(userId: string) {
    if (!isOwner) return
    setEditorsBusy(true)
    setEditorsError(null)
    try {
      await removeRachaEditor(code, userId)
      await refreshEditors()
    } catch (err) {
      setEditorsError(err instanceof Error ? err.message : 'Não deu pra remover')
    } finally {
      setEditorsBusy(false)
    }
  }

  function openDesk(next: DeskMode) {
    setSettingsOpen(false)
    setMode(next)
  }

  function toggleSettings() {
    setSettingsOpen((open) => !open)
  }

  const showLiveDesk = mode === 'live' && live && !settingsOpen
  const showPrepareDesk = !settingsOpen && (mode === 'prepare' || !live)

  return (
    <main
      className={`screen racha-screen ${showLiveDesk ? 'is-live-desk' : ''} ${
        !canEdit ? 'is-viewer' : ''
      }`}
    >
      <header className="racha-chrome">
        <div className="racha-topbar">
          <button type="button" className="btn btn-ghost back-btn" onClick={onBack}>
            ← Voltar
          </button>
          <p className="brand brand-compact">Meu Racha</p>
          {canEdit ? (
            <button
              type="button"
              className={`btn btn-ghost racha-settings-btn ${settingsOpen ? 'is-active' : ''}`}
              onClick={toggleSettings}
              aria-expanded={settingsOpen}
              aria-controls="racha-settings"
            >
              Config
            </button>
          ) : (
            <span className="live-pill racha-view-pill">Só ver</span>
          )}
        </div>

        <div className="racha-title-row">
          <h1>{title}</h1>
          <p className="racha-meta">
            <span>{code}</span>
            {status === 'live' ? <span className="racha-dot">ao vivo</span> : null}
            {peers > 1 ? <span>{peers - 1} online</span> : null}
            {canEdit && !isOwner ? <span>co-organizador</span> : null}
          </p>
        </div>

        {!settingsOpen ? (
          <nav className="desk-tabs" aria-label="Modo do racha">
            <button
              type="button"
              className={`desk-tab ${showPrepareDesk ? 'is-active' : ''}`}
              onClick={() => openDesk('prepare')}
            >
              Preparar
            </button>
            <button
              type="button"
              className={`desk-tab ${showLiveDesk ? 'is-active' : ''}`}
              onClick={() => openDesk('live')}
              disabled={!live}
            >
              Em campo
            </button>
          </nav>
        ) : null}
      </header>

      {error ? (
        <div className="toast toast-error" role="alert">
          {error}
        </div>
      ) : null}

      {!error && syncNotice ? (
        <div className="toast toast-soft" role="status">
          {syncNotice}
        </div>
      ) : null}

      {racha.lastMessage ? (
        <div className="toast" role="status">
          {racha.lastMessage}
        </div>
      ) : null}

      {settingsOpen ? (
        <div className="layout racha-settings-layout" id="racha-settings">
          <section className="panel">
            <div className="panel-head">
              <h2>Compartilhar</h2>
              <p>Quem abre o link só acompanha — sem editar.</p>
            </div>
            <div className="secondary-actions">
              <button
                type="button"
                className="btn btn-accent"
                onClick={() => void copyShare()}
                disabled={!shareUrl}
              >
                {copied ? 'Link copiado!' : 'Copiar link pra galera'}
              </button>
            </div>
            {shareUrl ? <p className="share-url">{shareUrl}</p> : null}
          </section>

          {isOwner ? (
            <section className="panel">
              <div className="panel-head">
                <h2>Co-organizadores</h2>
                <p>
                  Convide por e-mail (a pessoa precisa já ter conta). Ela poderá editar a
                  racha junto com você.
                </p>
              </div>
              <form className="auth-form" onSubmit={(e) => void handleAddEditor(e)}>
                <label>
                  E-mail do co-organizador
                  <input
                    type="email"
                    value={editorEmail}
                    onChange={(e) => setEditorEmail(e.target.value)}
                    placeholder="amigo@email.com"
                    required
                  />
                </label>
                {editorsError ? <p className="form-error">{editorsError}</p> : null}
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={editorsBusy || !editorEmail.trim()}
                >
                  {editorsBusy ? 'Salvando…' : 'Adicionar'}
                </button>
              </form>
              {editors.length === 0 ? (
                <p className="empty">Nenhum co-organizador ainda.</p>
              ) : (
                <ul className="editor-list">
                  {editors.map((editor) => (
                    <li key={editor.userId} className="editor-list-item">
                      <div>
                        <strong>{editor.name}</strong>
                        <span>{editor.email}</span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost danger"
                        disabled={editorsBusy}
                        onClick={() => void handleRemoveEditor(editor.userId)}
                      >
                        Remover
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}

          {canEdit ? (
            <section className="panel actions-panel">
              <div className="panel-head">
                <h2>Zona de risco</h2>
                <p>Limpa o jogo atual ou zera o racha inteiro.</p>
              </div>
              <div className="action-stack">
                <div className="secondary-actions">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={racha.resetMatch}
                    disabled={!inMatch}
                  >
                    Limpar times
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost danger"
                    onClick={racha.fullReset}
                  >
                    Zerar racha
                  </button>
                </div>
              </div>
            </section>
          ) : null}

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setSettingsOpen(false)}
          >
            Fechar configurações
          </button>
        </div>
      ) : null}

      {showLiveDesk && racha.match ? (
        <div className="layout live-layout">
          <MatchArena
            match={racha.match}
            queue={racha.queue}
            players={racha.players}
            phase={racha.phase === 'playing' ? 'playing' : 'ready'}
            clock={racha.clock}
            matchDurationMinutes={racha.matchDurationMinutes}
            readOnly={!canEdit}
            liveFocus
            onDurationChange={racha.setMatchDuration}
            onStart={racha.startMatch}
            onWinner={racha.declareWinner}
            onDraw={racha.declareDraw}
            onRedraw={(mode) => racha.drawTeams(mode)}
            onClockPause={racha.pauseClock}
            onClockResume={racha.resumeClock}
            onClockReset={racha.resetClock}
            onClockAdjust={racha.adjustClock}
            onReorderQueuePlayers={racha.reorderQueuePlayers}
            onTimerStatusChange={onTimerStatusChange}
          />
          {racha.history.length > 0 ? <HistoryStrip history={racha.history} /> : null}
        </div>
      ) : null}

      {showPrepareDesk ? (
        <div className="layout prepare-layout">
          <Participants
            players={racha.players}
            playersPerTeam={racha.playersPerTeam}
            drawn={racha.drawn}
            fieldPlayerIds={fieldPlayerIds}
            readOnly={!canEdit}
            canSubstitute={canSubstitute}
            hasFieldVacancy={fieldVacancy}
            loanPlayerIds={loanPlayerIds}
            onAdd={racha.addPlayer}
            onRemove={racha.removePlayer}
            onReorder={racha.reorderPlayers}
            onRemoveFieldPlayer={racha.removeFieldPlayer}
            onEnterField={racha.enterFieldSlot}
            onPlayersPerTeam={racha.setPlayersPerTeam}
          />

          {canEdit ? (
            <section className="panel actions-panel">
              <div className="panel-head">
                <h2>Montar times</h2>
                <p>
                  2 times de {racha.playersPerTeam} com os primeiros da lista; o resto vai
                  pra fila.
                </p>
              </div>
              <div className="action-stack">
                <button
                  type="button"
                  className="btn btn-accent btn-lg"
                  onClick={() => {
                    racha.drawTeams('random')
                    setMode('live')
                  }}
                  disabled={!racha.canDraw || racha.phase === 'playing'}
                >
                  {live ? 'Sortear de novo' : 'Sortear times'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => {
                    racha.drawTeams('alternate')
                    setMode('live')
                  }}
                  disabled={!racha.canDraw || racha.phase === 'playing'}
                >
                  {live ? 'Alternar de novo' : 'Ordem alternada'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-lg"
                  onClick={() => {
                    racha.drawTeams('arrival')
                    setMode('live')
                  }}
                  disabled={!racha.canDraw || racha.phase === 'playing'}
                >
                  {live ? 'Chegada de novo' : 'Ordem de chegada'}
                </button>
                <p className="hint">
                  Sorteio mistura os primeiros da lista. Alternada: 1º no A, 2º no B…
                  Chegada: primeiros {racha.playersPerTeam} no A, próximos no B.
                </p>
                {!racha.canDraw ? (
                  <p className="hint">
                    Precisa de {racha.playersPerTeam * 2} nomes na lista pra montar.
                  </p>
                ) : null}
                {live ? (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => openDesk('live')}
                  >
                    Ir pra Em campo
                  </button>
                ) : null}
              </div>
            </section>
          ) : (
            <section className="panel">
              <div className="panel-head">
                <h2>Acompanhar</h2>
                <p>
                  {live
                    ? 'Os times já estão montados — toque em Em campo pra ver o jogo.'
                    : 'Você está só visualizando. Quem organiza atualiza em tempo real.'}
                </p>
              </div>
              {live ? (
                <button
                  type="button"
                  className="btn btn-accent btn-lg"
                  onClick={() => openDesk('live')}
                >
                  Ver Em campo
                </button>
              ) : null}
            </section>
          )}

          {racha.history.length > 0 ? <HistoryStrip history={racha.history} /> : null}
        </div>
      ) : null}
    </main>
  )
}
