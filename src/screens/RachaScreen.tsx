import { useCallback, useState } from 'react'
import { Participants } from '../components/Participants'
import { MatchArena } from '../components/MatchArena'
import { HistoryStrip } from '../components/HistoryStrip'
import type { TimerStatus } from '../hooks/useMatchTimer'
import { hasFieldVacancy } from '../lib/pelada'
import type { usePelada } from '../hooks/usePelada'

type PeladaApi = ReturnType<typeof usePelada>

type Props = {
  pelada: PeladaApi
  title: string
  code: string
  canEdit: boolean
  peers: number
  shareUrl: string | null
  status: string
  onBack: () => void
}

export function RachaScreen({
  pelada,
  title,
  code,
  canEdit,
  peers,
  shareUrl,
  status,
  onBack,
}: Props) {
  const [copied, setCopied] = useState(false)
  const [timerStatus, setTimerStatus] = useState<TimerStatus>('idle')
  const inMatch = pelada.phase === 'ready' || pelada.phase === 'playing'
  const fieldPlayerIds = new Set(
    pelada.match
      ? [...pelada.match.sideA.playerIds, ...pelada.match.sideB.playerIds]
      : [],
  )
  const canSubstitute =
    canEdit &&
    pelada.phase === 'playing' &&
    (timerStatus === 'paused' || timerStatus === 'finished')
  const fieldVacancy = Boolean(
    pelada.match && hasFieldVacancy(pelada.match, pelada.playersPerTeam),
  )
  const loanPlayerIds = new Set(pelada.loans.map((loan) => loan.playerId))

  const onTimerStatusChange = useCallback((status: TimerStatus) => {
    setTimerStatus(status)
  }, [])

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

  return (
    <main className="screen racha-screen">
      <header className="hero racha-hero">
        <button type="button" className="btn btn-ghost back-btn" onClick={onBack}>
          ← Voltar
        </button>
        <p className="brand">Pelada</p>
        <h1>{title}</h1>
        <p className="lede">
          Código <strong>{code}</strong>
          {status === 'live' ? ' · ao vivo' : ''}
          {peers > 1 ? ` · ${peers - 1} assistindo` : ''}
        </p>
        {canEdit ? (
          <div className="secondary-actions">
            <button type="button" className="btn btn-accent" onClick={() => void copyShare()}>
              {copied ? 'Link copiado!' : 'Compartilhar (só visualização)'}
            </button>
          </div>
        ) : (
          <p className="live-pill">Modo visualização</p>
        )}
      </header>

      {pelada.lastMessage ? (
        <div className="toast" role="status">
          {pelada.lastMessage}
        </div>
      ) : null}

      <div className="layout">
        <Participants
          players={pelada.players}
          playersPerTeam={pelada.playersPerTeam}
          drawn={pelada.drawn}
          fieldPlayerIds={fieldPlayerIds}
          readOnly={!canEdit}
          canSubstitute={canSubstitute}
          hasFieldVacancy={fieldVacancy}
          loanPlayerIds={loanPlayerIds}
          onAdd={pelada.addPlayer}
          onRemove={pelada.removePlayer}
          onReorder={pelada.reorderPlayers}
          onRemoveFieldPlayer={pelada.removeFieldPlayer}
          onEnterField={pelada.enterFieldSlot}
          onPlayersPerTeam={pelada.setPlayersPerTeam}
        />

        {canEdit ? (
          <section className="panel actions-panel">
            <div className="panel-head">
              <h2>Sorteio</h2>
              <p>
                Só no começo: sorteia os primeiros {pelada.playersPerTeam * 2} da lista
                (2 times de {pelada.playersPerTeam}). O resto entra na fila na ordem.
              </p>
            </div>
            <div className="action-stack">
              <button
                type="button"
                className="btn btn-accent btn-lg"
                onClick={pelada.drawTeams}
                disabled={!pelada.canDraw || pelada.phase === 'playing'}
              >
                Sortear times
              </button>
              {!pelada.canDraw ? (
                <p className="hint">
                  Faltam nomes: precisa dos primeiros {pelada.playersPerTeam * 2} da lista
                  pra sortear.
                </p>
              ) : (
                <p className="hint">
                  Sorteio entre os {pelada.playersPerTeam * 2} primeiros ·{' '}
                  {pelada.players.length} na lista
                  {pelada.players.length > pelada.playersPerTeam * 2
                    ? ` · ${pelada.players.length - pelada.playersPerTeam * 2} já vão pra fila`
                    : ''}
                  .
                </p>
              )}
              <div className="secondary-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={pelada.resetMatch}
                  disabled={!inMatch}
                >
                  Limpar times
                </button>
                <button
                  type="button"
                  className="btn btn-ghost danger"
                  onClick={pelada.fullReset}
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

        {pelada.match && (pelada.phase === 'ready' || pelada.phase === 'playing') ? (
          <MatchArena
            match={pelada.match}
            queue={pelada.queue}
            players={pelada.players}
            phase={pelada.phase}
            clock={pelada.clock}
            matchDurationMinutes={pelada.matchDurationMinutes}
            readOnly={!canEdit}
            onDurationChange={pelada.setMatchDuration}
            onStart={pelada.startMatch}
            onWinner={pelada.declareWinner}
            onDraw={pelada.declareDraw}
            onRedraw={pelada.drawTeams}
            onClockPause={pelada.pauseClock}
            onClockResume={pelada.resumeClock}
            onClockReset={pelada.resetClock}
            onClockAdjust={pelada.adjustClock}
            onTimerStatusChange={onTimerStatusChange}
          />
        ) : null}

        <HistoryStrip history={pelada.history} />
      </div>
    </main>
  )
}
