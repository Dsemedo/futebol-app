import { useCallback, useEffect, useState, type FormEvent } from 'react'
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
  onBack: () => void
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
  onBack,
}: Props) {
  const [copied, setCopied] = useState(false)
  const [timerStatus, setTimerStatus] = useState<TimerStatus>('idle')
  const [editors, setEditors] = useState<RachaEditor[]>([])
  const [editorEmail, setEditorEmail] = useState('')
  const [editorsBusy, setEditorsBusy] = useState(false)
  const [editorsError, setEditorsError] = useState<string | null>(null)
  const inMatch = racha.phase === 'ready' || racha.phase === 'playing'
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

  return (
    <main className="screen racha-screen">
      <header className="hero racha-hero">
        <div className="racha-topbar">
          <button type="button" className="btn btn-ghost back-btn" onClick={onBack}>
            ← Voltar
          </button>
          <p className="brand brand-compact">Meu Racha</p>
        </div>
        <h1>{title}</h1>
        <p className="lede">
          Código <strong>{code}</strong>
          {status === 'live' ? ' · ao vivo' : ''}
          {peers > 1 ? ` · ${peers - 1} online` : ''}
          {canEdit && !isOwner ? ' · co-organizador' : ''}
        </p>
        {canEdit ? (
          <div className="secondary-actions">
            <button type="button" className="btn btn-accent" onClick={() => void copyShare()}>
              {copied ? 'Link copiado!' : 'Link pra galera (só ver)'}
            </button>
          </div>
        ) : (
          <p className="live-pill">Modo visualização</p>
        )}
      </header>

      {error ? (
        <div className="toast toast-error" role="alert">
          {error}
        </div>
      ) : racha.lastMessage ? (
        <div className="toast" role="status">
          {racha.lastMessage}
        </div>
      ) : null}

      <div className="layout">
        {racha.match && (racha.phase === 'ready' || racha.phase === 'playing') ? (
          <MatchArena
            match={racha.match}
            queue={racha.queue}
            players={racha.players}
            phase={racha.phase}
            clock={racha.clock}
            matchDurationMinutes={racha.matchDurationMinutes}
            readOnly={!canEdit}
            onDurationChange={racha.setMatchDuration}
            onStart={racha.startMatch}
            onWinner={racha.declareWinner}
            onDraw={racha.declareDraw}
            onRedraw={racha.drawTeams}
            onClockPause={racha.pauseClock}
            onClockResume={racha.resumeClock}
            onClockReset={racha.resetClock}
            onClockAdjust={racha.adjustClock}
            onReorderQueuePlayers={racha.reorderQueuePlayers}
            onTimerStatusChange={onTimerStatusChange}
          />
        ) : null}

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
              <h2>Sorteio</h2>
              <p>
                2 times de {racha.playersPerTeam} com os primeiros da lista; o resto vai
                pra fila.
              </p>
            </div>
            <div className="action-stack">
              <button
                type="button"
                className="btn btn-accent btn-lg"
                onClick={racha.drawTeams}
                disabled={!racha.canDraw || racha.phase === 'playing'}
              >
                Sortear times
              </button>
              {!racha.canDraw ? (
                <p className="hint">
                  Precisa de {racha.playersPerTeam * 2} nomes na lista pra sortear.
                </p>
              ) : null}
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
        ) : (
          <section className="panel">
            <div className="panel-head">
              <h2>Acompanhar</h2>
              <p>Você está só visualizando. Quem organiza atualiza em tempo real.</p>
            </div>
          </section>
        )}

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

        <HistoryStrip history={racha.history} />
      </div>
    </main>
  )
}
