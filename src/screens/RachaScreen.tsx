import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Participants } from '../components/Participants'
import { MatchArena } from '../components/MatchArena'
import { HistoryStrip } from '../components/HistoryStrip'
import { MonthlyRanking } from '../components/MonthlyRanking'
import { ActionBar } from '../components/ActionBar'
import { ConfirmSheet } from '../components/ConfirmSheet'
import { NightRecapSheet } from '../components/NightRecapSheet'
import { OnboardingTour } from '../components/OnboardingTour'
import { SwapSheet, type SwapTarget } from '../components/SwapSheet'
import type { TimerStatus } from '../hooks/useMatchTimer'
import {
  addRachaEditor,
  listRachaEditors,
  removeRachaEditor,
  type RachaEditor,
} from '../lib/api'
import { formatMonthKey, monthKeyOf } from '../lib/goals'
import {
  loadOnboardingState,
  saveOnboardingState,
  type OnboardingStage,
  type OnboardingState,
} from '../lib/onboarding'
import type { TeamFormMode } from '../lib/racha'
import type { SwapScope, useRacha } from '../hooks/useRacha'

type RachaApi = ReturnType<typeof useRacha>
type DeskMode = 'prepare' | 'live' | 'ranking'

const MESSAGE_VISIBLE_MS = 4000
/** Longer when the message offers "Desfazer". */
const UNDO_VISIBLE_MS = 6000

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
  isLocalMode?: boolean
  onGoOnline?: () => void
  onBack: () => void
  onRename: (title: string) => Promise<void>
  onDelete: () => Promise<void>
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
  isLocalMode = false,
  onGoOnline,
  onBack,
  onRename,
  onDelete,
}: Props) {
  const [copied, setCopied] = useState(false)
  const [nameDraft, setNameDraft] = useState(title)
  const [nameBusy, setNameBusy] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [resetMonthConfirmOpen, setResetMonthConfirmOpen] = useState(false)
  const [recapOpen, setRecapOpen] = useState(false)
  const [, setTimerStatus] = useState<TimerStatus>('idle')
  const [swapTarget, setSwapTarget] = useState<SwapTarget | null>(null)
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
  const canSubstitute = canEdit && inMatch
  const tempPlayerIds = new Set(racha.matchSwaps.map((swap) => swap.inId))

  const onTimerStatusChange = useCallback((status: TimerStatus) => {
    setTimerStatus(status)
  }, [])

  const refreshEditors = useCallback(async () => {
    if (!canEdit || isLocalMode) {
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
  }, [canEdit, code, isLocalMode])

  useEffect(() => {
    void refreshEditors()
  }, [refreshEditors])

  useEffect(() => {
    if (!canSubstitute) setSwapTarget(null)
  }, [canSubstitute])

  const { lastMessage, dismissMessage, undo } = racha
  const canUndo = Boolean(undo)
  useEffect(() => {
    if (!lastMessage) return undefined
    const handle = window.setTimeout(dismissMessage, canUndo ? UNDO_VISIBLE_MS : MESSAGE_VISIBLE_MS)
    return () => window.clearTimeout(handle)
  }, [lastMessage, canUndo, dismissMessage])

  function handleSwap(outId: string, inId: string, scope: SwapScope) {
    setSwapTarget(null)
    racha.swapPlayers(outId, inId, scope)
  }

  function handleLeave(outId: string, replacementId: string | null) {
    setSwapTarget(null)
    racha.leaveFromField(outId, replacementId)
  }

  function handleFill(side: 'A' | 'B', inId: string) {
    setSwapTarget(null)
    racha.fillFieldSlot(side, inId)
  }

  const closeSwapSheet = useCallback(() => setSwapTarget(null), [])

  // Jump to Em campo only when a match appears or disappears — never trap the user.
  useEffect(() => {
    if (live && !wasLiveRef.current) {
      setMode('live')
      setSettingsOpen(false)
    }
    if (!live && wasLiveRef.current) {
      setMode((current) => (current === 'live' ? 'prepare' : current))
    }
    wasLiveRef.current = live
  }, [live])

  async function copyShare() {
    if (!shareUrl) return
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title,
          text: `Acompanhe o racha "${title}" ao vivo:`,
          url: shareUrl,
        })
        return
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // Share URL is already rendered below the button.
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
    if (!settingsOpen) {
      setNameDraft(title)
      setNameError(null)
      setDeleteError(null)
    }
    setSettingsOpen((open) => !open)
  }

  async function handleRename(event: FormEvent) {
    event.preventDefault()
    if (!isOwner) return
    setNameBusy(true)
    setNameError(null)
    try {
      await onRename(nameDraft.trim())
    } catch (err) {
      setNameError(err instanceof Error ? err.message : 'Não deu pra renomear')
    } finally {
      setNameBusy(false)
    }
  }

  async function handleDelete() {
    if (!isOwner) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await onDelete()
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Não deu pra excluir')
      setDeleting(false)
    }
  }

  function handleConfirmResetMonth() {
    const currentKey = monthKeyOf()
    racha.resetMonthlyRanking(currentKey)
    setResetMonthConfirmOpen(false)
    setSettingsOpen(false)
  }

  function drawAndShow(teamMode: TeamFormMode) {
    racha.drawTeams(teamMode)
    setMode('live')
  }

  const participantsPanel = (
    <Participants
      players={racha.players}
      playersPerTeam={racha.playersPerTeam}
      drawn={racha.drawn}
      fieldPlayerIds={fieldPlayerIds}
      readOnly={!canEdit}
      roster={racha.roster}
      monthlyScorers={racha.monthlyScorers}
      nightScorers={racha.scorers}
      onAdd={racha.addPlayer}
      onRemove={racha.removePlayer}
      onReorder={racha.reorderPlayers}
      onPlayersPerTeam={racha.setPlayersPerTeam}
    />
  )

  const showRankingDesk = mode === 'ranking' && !settingsOpen
  const showLiveDesk = mode === 'live' && live && !settingsOpen
  const showPrepareDesk = !settingsOpen && !showRankingDesk && (mode === 'prepare' || !live)
  const hasCurrentMonthData = Boolean((racha.monthlyScorers[monthKeyOf()] ?? []).length > 0)
  const hasNightRecap = racha.history.length > 0 || racha.scorers.length > 0

  const [onboarding, setOnboarding] = useState<OnboardingState>(() => loadOnboardingState())
  const [replayStage, setReplayStage] = useState<OnboardingStage | null>(null)

  const updateOnboarding = useCallback((updater: (prev: OnboardingState) => OnboardingState) => {
    setOnboarding((prev) => {
      const next = updater(prev)
      saveOnboardingState(next)
      return next
    })
  }, [])

  const currentStage: OnboardingStage | null = showPrepareDesk
    ? 'prepare'
    : showLiveDesk && racha.phase === 'ready'
      ? 'ready'
      : showLiveDesk && racha.phase === 'playing'
        ? 'playing'
        : null

  const openWelcome = canEdit && !settingsOpen && !onboarding.welcomeSeen
  const activeTourStage: OnboardingStage | null =
    !canEdit || settingsOpen || openWelcome || Boolean(swapTarget) || recapOpen
      ? null
      : replayStage
        ? replayStage
        : onboarding.mode === 'tour' && currentStage && !onboarding.seenStages[currentStage]
          ? currentStage
          : null

  const handleStartTour = useCallback(() => {
    updateOnboarding((prev) => ({ ...prev, welcomeSeen: true, mode: 'tour' }))
  }, [updateOnboarding])

  const handleSkipAllTour = useCallback(() => {
    setReplayStage(null)
    updateOnboarding((prev) => ({ ...prev, welcomeSeen: true, mode: 'skipped' }))
  }, [updateOnboarding])

  const handleCompleteStage = useCallback(
    (stage: OnboardingStage) => {
      if (replayStage) {
        setReplayStage(null)
        return
      }
      updateOnboarding((prev) => {
        const seenStages = { ...prev.seenStages, [stage]: true }
        const allSeen = Boolean(seenStages.prepare && seenStages.ready && seenStages.playing)
        return {
          ...prev,
          welcomeSeen: true,
          mode: allSeen ? 'done' : prev.mode,
          seenStages,
        }
      })
    },
    [replayStage, updateOnboarding],
  )

  function handleOpenHelp() {
    if (settingsOpen) setSettingsOpen(false)
    if (currentStage) {
      setReplayStage(currentStage)
      return
    }
    setMode('prepare')
    setReplayStage('prepare')
  }

  function dismissAccountNudge() {
    updateOnboarding((prev) => ({ ...prev, accountNudgeDismissed: true }))
  }

  const actionBarProps = {
    phase: racha.phase,
    match: racha.match,
    players: racha.players,
    canDraw: racha.canDraw,
    live,
    playersPerTeam: racha.playersPerTeam,
    onDrawTeams: drawAndShow,
    onStart: racha.startMatch,
    onWinner: racha.declareWinner,
    onDraw: racha.declareDraw,
    goals: racha.goals,
  }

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
            <div className="racha-topbar-actions">
              <button
                type="button"
                className="btn btn-ghost help-btn"
                onClick={handleOpenHelp}
                aria-label="Como usar esta tela"
                title="Dicas rápidas desta tela"
              >
                ?
              </button>
              <button
                type="button"
                className={`btn btn-ghost racha-settings-btn ${settingsOpen ? 'is-active' : ''}`}
                onClick={toggleSettings}
                aria-expanded={settingsOpen}
                aria-controls="racha-settings"
              >
                Config
              </button>
            </div>
          ) : (
            <span className="live-pill racha-view-pill">Só ver</span>
          )}
        </div>

        <div className="racha-title-row">
          <h1>{title}</h1>
          <p className="racha-meta">
            {isLocalMode ? (
              <>
                <span>No aparelho · sem internet</span>
                {onGoOnline ? (
                  <button type="button" className="local-account-chip" onClick={onGoOnline}>
                    Criar conta · link ao vivo →
                  </button>
                ) : null}
              </>
            ) : (
              <>
                <span>{code}</span>
                {status === 'live' ? <span className="racha-dot">ao vivo</span> : null}
                {peers > 1 ? <span>{peers - 1} online</span> : null}
                {canEdit && !isOwner ? <span>co-organizador</span> : null}
              </>
            )}
          </p>
        </div>

        {!settingsOpen ? (
          <nav className="desk-tabs three" aria-label="Modo do racha">
            <button
              type="button"
              className={`desk-tab ${showPrepareDesk ? 'is-active' : ''}`}
              onClick={() => openDesk('prepare')}
            >
              <span className="desk-tab-step" aria-hidden="true">1</span>
              <span>Preparar</span>
            </button>
            <button
              type="button"
              className={`desk-tab ${showLiveDesk ? 'is-active' : ''} ${live ? 'is-ready' : ''}`}
              onClick={() => openDesk('live')}
              disabled={!live}
              title={!live ? 'Sorteie os times primeiro para abrir Em campo' : undefined}
            >
              <span className="desk-tab-step" aria-hidden="true">2</span>
              <span>Em campo</span>
            </button>
            <button
              type="button"
              className={`desk-tab ${showRankingDesk ? 'is-active' : ''}`}
              onClick={() => openDesk('ranking')}
            >
              <span className="desk-tab-step" aria-hidden="true">3</span>
              <span>Ranking</span>
            </button>
          </nav>
        ) : null}
      </header>

      {isLocalMode &&
      onGoOnline &&
      !settingsOpen &&
      racha.history.length > 0 &&
      !onboarding.accountNudgeDismissed ? (
        <aside className="account-nudge-card" aria-label="Convite para criar conta">
          <div className="account-nudge-copy">
            <strong>Quer mandar o link ao vivo pra galera?</strong>
            <p>Crie uma conta grátis para compartilhar o placar em tempo real e salvar o ranking na nuvem.</p>
          </div>
          <div className="account-nudge-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={onGoOnline}>
              Criar conta grátis
            </button>
            <button
              type="button"
              className="btn btn-icon account-nudge-close"
              aria-label="Dispensar aviso"
              onClick={dismissAccountNudge}
            >
              ×
            </button>
          </div>
        </aside>
      ) : null}

      {error ? (
        <div className="toast toast-error" role="alert">
          {error}
        </div>
      ) : null}

      {racha.lastMessage ? (
        <div className={`toast ${canUndo ? 'toast-undo' : ''}`} role="status">
          <span>{racha.lastMessage}</span>
          {canUndo && canEdit ? (
            <button type="button" onClick={racha.undoLineup}>
              Desfazer
            </button>
          ) : null}
        </div>
      ) : null}

      {settingsOpen ? (
        <div className="layout racha-settings-layout" id="racha-settings">
          {isOwner ? (
            <section className="panel">
              <div className="panel-head">
                <h2>Nome do racha</h2>
              </div>
              <form className="auth-form" onSubmit={(e) => void handleRename(e)}>
                <label>
                  <span className="sr-only">Nome do racha</span>
                  <input
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    maxLength={60}
                    required
                  />
                </label>
                {nameError ? <p className="form-error">{nameError}</p> : null}
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={nameBusy || !nameDraft.trim() || nameDraft.trim() === title}
                >
                  {nameBusy ? 'Salvando…' : 'Salvar nome'}
                </button>
              </form>
            </section>
          ) : null}

          <section className="panel">
            <div className="panel-head">
              <h2>Compartilhar</h2>
              <p>
                {isLocalMode
                  ? 'Este racha está salvo só neste celular. Crie ou entre numa conta pra gerar um link ao vivo pra galera.'
                  : 'Quem abre o link só acompanha — sem editar.'}
              </p>
            </div>
            <div className="secondary-actions">
              {isLocalMode && onGoOnline ? (
                <button
                  type="button"
                  className="btn btn-accent"
                  onClick={onGoOnline}
                >
                  Entrar / Criar conta pra compartilhar
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-accent"
                  onClick={() => void copyShare()}
                  disabled={!shareUrl}
                >
                  {copied ? 'Link copiado!' : 'Copiar link pra galera'}
                </button>
              )}
            </div>
            {shareUrl ? <p className="share-url">{shareUrl}</p> : null}
          </section>

          {isOwner && !isLocalMode ? (
            <section className="panel">
              <div className="panel-head">
                <h2>Co-organizadores</h2>
                <p>A pessoa precisa ter conta. Ela edita o racha com você.</p>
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
                <p>Zerar o racha limpa a noite de hoje, mas preserva o ranking mensal.</p>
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
                  <button
                    type="button"
                    className="btn btn-ghost danger"
                    onClick={() => setResetMonthConfirmOpen(true)}
                    disabled={!hasCurrentMonthData}
                  >
                    Zerar ranking do mês
                  </button>
                </div>
              </div>
            </section>
          ) : null}

          {isOwner && !isLocalMode ? (
            <section className="panel actions-panel">
              <div className="panel-head">
                <h2>Excluir racha</h2>
                <p>Apaga o racha de vez, com lista, times e histórico.</p>
              </div>
              {deleteError ? <p className="form-error">{deleteError}</p> : null}
              <div className="secondary-actions">
                <button
                  type="button"
                  className="btn btn-ghost danger"
                  onClick={() => {
                    setDeleteError(null)
                    setDeleteConfirmOpen(true)
                  }}
                  disabled={deleting}
                >
                  {deleting ? 'Excluindo…' : 'Excluir racha'}
                </button>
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
            onDurationChange={racha.setMatchDuration}
            onClockPause={racha.pauseClock}
            onClockResume={racha.resumeClock}
            onClockReset={racha.resetClock}
            onClockAdjust={racha.adjustClock}
            onReorderQueuePlayers={racha.reorderQueuePlayers}
            goals={racha.goals}
            onAddGoal={canEdit ? racha.addGoal : undefined}
            onUpdateGoal={canEdit ? racha.updateGoal : undefined}
            onRemoveGoal={canEdit ? racha.removeGoal : undefined}
            onTimerStatusChange={onTimerStatusChange}
            onSubstitute={canEdit ? () => setSwapTarget({ mode: 'pick' }) : undefined}
            onFieldPlayerTap={
              canSubstitute ? (outId) => setSwapTarget({ mode: 'swap', outId }) : undefined
            }
            onFillSide={canSubstitute ? (side) => setSwapTarget({ mode: 'fill', side }) : undefined}
            playersPerTeam={racha.playersPerTeam}
            tempPlayerIds={tempPlayerIds}
            afterTeams={
              canEdit && racha.phase === 'ready' ? (
                <ActionBar {...actionBarProps} desk="live" docked={false} />
              ) : null
            }
          />
          {swapTarget && canSubstitute ? (
            <SwapSheet
              key={swapTarget.mode === 'swap' ? swapTarget.outId : swapTarget.mode}
              target={swapTarget}
              match={racha.match}
              queue={racha.queue}
              players={racha.players}
              onPickOut={(outId) => setSwapTarget({ mode: 'swap', outId })}
              onSwap={handleSwap}
              onLeave={handleLeave}
              onFill={handleFill}
              onClose={closeSwapSheet}
            />
          ) : null}
          {racha.history.length > 0 ? <HistoryStrip history={racha.history} /> : null}
          {hasNightRecap ? (
            <section className="panel recap-cta-panel">
              <div className="recap-cta-row">
                <div>
                  <h2>Resenha da noite</h2>
                  <p>Card pros Stories e resumo pronto pro WhatsApp.</p>
                </div>
                <button
                  type="button"
                  className="btn btn-accent"
                  onClick={() => setRecapOpen(true)}
                >
                  Gerar resenha
                </button>
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {showPrepareDesk ? (
        <div className="layout prepare-layout">
          {participantsPanel}

          {canEdit ? (
            <section className="panel actions-panel">
              <div className="panel-head">
                <h2>Montar times</h2>
              </div>
              <div className="action-stack">
                <p className="hint">
                  Sorteio mistura · Alternada: 1º no A, 2º no B · Chegada: na ordem da lista
                </p>
                <ActionBar {...actionBarProps} desk="prepare" docked={false} />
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
          ) : live ? (
            <section className="panel">
              <div className="panel-head">
                <h2>Acompanhar</h2>
              </div>
              <button
                type="button"
                className="btn btn-accent btn-lg"
                onClick={() => openDesk('live')}
              >
                Ver Em campo
              </button>
            </section>
          ) : null}

          {racha.history.length > 0 ? <HistoryStrip history={racha.history} /> : null}
          {hasNightRecap ? (
            <section className="panel recap-cta-panel">
              <div className="recap-cta-row">
                <div>
                  <h2>Resenha da noite</h2>
                  <p>Card pros Stories e resumo pronto pro WhatsApp.</p>
                </div>
                <button
                  type="button"
                  className="btn btn-accent"
                  onClick={() => setRecapOpen(true)}
                >
                  Gerar resenha
                </button>
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {showRankingDesk ? (
        <div className="layout ranking-layout">
          <MonthlyRanking
            monthlyScorers={racha.monthlyScorers}
            nightScorers={racha.scorers}
          />
          {hasNightRecap ? (
            <section className="panel recap-cta-panel">
              <div className="recap-cta-row">
                <div>
                  <h2>Resenha da noite</h2>
                  <p>Card pros Stories e resumo pronto pro WhatsApp.</p>
                </div>
                <button
                  type="button"
                  className="btn btn-accent"
                  onClick={() => setRecapOpen(true)}
                >
                  Gerar resenha
                </button>
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {canEdit && !settingsOpen && showLiveDesk && racha.phase === 'playing' ? (
        <ActionBar {...actionBarProps} desk="live" />
      ) : null}

      {recapOpen ? (
        <NightRecapSheet
          title={title}
          history={racha.history}
          scorers={racha.scorers}
          playersCount={racha.players.length}
          onClose={() => setRecapOpen(false)}
        />
      ) : null}

      {resetMonthConfirmOpen ? (
        <ConfirmSheet
          title={`Zerar ranking de ${formatMonthKey(monthKeyOf())}?`}
          description="Os gols e assistências acumulados neste mês serão apagados."
          confirmLabel="Zerar mês"
          onConfirm={handleConfirmResetMonth}
          onCancel={() => setResetMonthConfirmOpen(false)}
        />
      ) : null}

      {deleteConfirmOpen ? (
        <ConfirmSheet
          title={`Excluir "${title}"?`}
          description="A lista, os times e o histórico serão apagados. Não dá pra desfazer."
          confirmLabel="Excluir racha"
          busy={deleting}
          error={deleteError}
          onConfirm={() => void handleDelete()}
          onCancel={() => setDeleteConfirmOpen(false)}
        />
      ) : null}

      <OnboardingTour
        openWelcome={openWelcome}
        activeStage={activeTourStage}
        isLocalMode={isLocalMode}
        onStartTour={handleStartTour}
        onSkipAll={handleSkipAllTour}
        onCompleteStage={handleCompleteStage}
        onGoOnline={onGoOnline}
      />
    </main>
  )
}
