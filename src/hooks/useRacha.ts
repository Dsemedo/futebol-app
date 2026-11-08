import { useReducer, useCallback, useEffect, useMemo } from 'react'
import type {
  FieldEnterMode,
  FieldExitDestination,
  FieldLoan,
  HistoryEntry,
  Match,
  MatchClock,
  MatchGoal,
  RachaPhase,
  Player,
  ScorerTally,
  Team,
} from '../types'
import {
  DEFAULT_MATCH_MINUTES,
  MAX_MATCH_MINUTES,
  MIN_MATCH_MINUTES,
  assignToQueue,
  canDrawTeams,
  createId,
  enterField,
  formTeams,
  enterFieldSlot,
  removeFieldPlayer as removeFieldPlayerFromMatch,
  resolveDraw,
  resolveDrawTeams,
  resolveWin,
  returnFieldLoans,
  takeNextChallenger,
  reorderQueuePlayerIds,
  withCaptainName,
  type RoundResolution,
  type TeamFormMode,
} from '../lib/racha'
import { clearRachaState, loadRachaState, saveRachaState } from '../lib/storage'
import {
  MAX_GOALS_PER_MATCH,
  addToTally,
  normalizeGoals,
  normalizeTally,
  sanitizeGoalsForMatch,
  scoreMatchesResult,
  scoreOf,
  scorerLabels,
  type ResultGoals,
} from '../lib/goals'

type State = {
  players: Player[]
  playersPerTeam: number
  matchDurationMinutes: number
  teams: Team[]
  match: Match | null
  queue: Team[]
  phase: RachaPhase
  history: HistoryEntry[]
  lastMessage: string | null
  /**
   * Wall-clock anchored match timer. While running it stores the end
   * timestamp, so time keeps passing even with the tab closed.
   */
  clock: MatchClock | null
  entrySeq: number
  /** Prefer filling this side after a mid-game removal. */
  openFieldSide: 'A' | 'B' | null
  loans: FieldLoan[]
  /**
   * Came off the field to the queue during this stop, oldest first. The next
   * transfer from an outside team gives them that player's slot. Local only.
   */
  swapOutIds: string[]
  /** Goals of the match on the field (cleared when the result is marked). */
  goals: MatchGoal[]
  /** Night top scorers (cleared by "Zerar racha"). */
  scorers: ScorerTally[]
}

type Action =
  | { type: 'ADD_PLAYER'; name: string }
  | { type: 'REMOVE_PLAYER'; id: string }
  | { type: 'REORDER_PLAYERS'; fromIndex: number; toIndex: number }
  | { type: 'REORDER_QUEUE_PLAYERS'; fromIndex: number; toIndex: number }
  | { type: 'REMOVE_FIELD_PLAYER'; id: string; destination: FieldExitDestination }
  | { type: 'ENTER_FIELD_SLOT'; id: string; mode: FieldEnterMode }
  | { type: 'SET_PLAYERS_PER_TEAM'; value: number }
  | { type: 'SET_MATCH_DURATION'; minutes: number }
  | { type: 'DRAW_TEAMS'; mode: TeamFormMode }
  | { type: 'START_MATCH' }
  | { type: 'DECLARE_WINNER'; side: 'A' | 'B'; goals?: ResultGoals }
  | { type: 'DECLARE_DRAW'; nextFirst: 'A' | 'B'; goals?: ResultGoals }
  | { type: 'ADD_GOAL'; side: 'A' | 'B'; playerId: string | null; ownGoal: boolean }
  | { type: 'REMOVE_GOAL'; id: string }
  | { type: 'PAUSE_CLOCK' }
  | { type: 'RESUME_CLOCK' }
  | { type: 'RESET_CLOCK' }
  | { type: 'ADJUST_CLOCK'; deltaSeconds: number }
  | { type: 'RESET_MATCH' }
  | { type: 'FULL_RESET' }
  | { type: 'CLEAR_LOCAL' }
  | { type: 'HYDRATE'; payload: import('../lib/storage').PersistedRachaState }

export const emptyState: State = {
  players: [],
  playersPerTeam: 5,
  matchDurationMinutes: DEFAULT_MATCH_MINUTES,
  teams: [],
  match: null,
  queue: [],
  phase: 'setup',
  history: [],
  lastMessage: null,
  clock: null,
  entrySeq: 0,
  openFieldSide: null,
  loans: [],
  swapOutIds: [],
  goals: [],
  scorers: [],
}

function clockRemaining(clock: MatchClock | null): number {
  if (!clock) return 0
  if (clock.status === 'paused') return Math.max(0, clock.remainingSeconds)
  return Math.max(0, Math.ceil((clock.endAt - Date.now()) / 1000))
}

function runningClock(seconds: number): MatchClock {
  return { status: 'running', endAt: Date.now() + seconds * 1000 }
}

function pausedClock(seconds: number): MatchClock {
  return { status: 'paused', remainingSeconds: Math.max(0, seconds) }
}

function createInitialState(): State {
  const saved = loadRachaState()
  if (!saved) return emptyState

  const restoredPlaying = saved.phase === 'playing' && saved.match
  const players = saved.players ?? []
  const rawMatch = saved.phase === 'setup' ? null : (saved.match ?? null)
  const match = rawMatch ? namedMatch(rawMatch, players) : null
  const queue = (saved.queue ?? []).map((team) => withCaptainName(team, players))
  const teams = (saved.teams ?? []).map((team) => withCaptainName(team, players))

  return {
    ...emptyState,
    ...saved,
    players,
    match,
    queue,
    teams: match ? syncTeams(match, queue, teams, players) : teams,
    // Wall-clock anchored: reopening the tab later shows the elapsed time.
    clock: restoredPlaying ? (saved.clock ?? null) : null,
    // Don't toast on the home screen — players show only inside a racha.
    lastMessage: null,
    openFieldSide: null,
    loans: saved.loans ?? [],
  }
}

function fieldPlayerIds(match: Match | null): Set<string> {
  if (!match) return new Set()
  return new Set([...match.sideA.playerIds, ...match.sideB.playerIds])
}

function syncTeams(
  match: Match,
  queue: Team[],
  previous: Team[],
  players: Player[],
): Team[] {
  const byId = new Map<string, Team>()
  for (const team of previous) byId.set(team.id, team)
  byId.set(match.sideA.id, match.sideA)
  byId.set(match.sideB.id, match.sideB)
  for (const team of queue) byId.set(team.id, team)

  const ordered: Team[] = [match.sideA, match.sideB, ...queue]
  const seen = new Set<string>()
  const next: Team[] = []
  for (const team of ordered) {
    if (seen.has(team.id)) continue
    seen.add(team.id)
    next.push(withCaptainName(byId.get(team.id) ?? team, players))
  }
  return next
}

function namedMatch(match: Match, players: Player[]): Match {
  return {
    sideA: withCaptainName(match.sideA, players),
    sideB: withCaptainName(match.sideB, players),
  }
}

function namesForIds(playerIds: string[], players: Player[]): string[] {
  const byId = new Map(players.map((player) => [player.id, player.name]))
  return playerIds
    .map((id) => byId.get(id))
    .filter((name): name is string => Boolean(name))
}

function pushHistory(
  state: State,
  history: RoundResolution['history'],
  nextName: string | null,
): HistoryEntry[] {
  const entry: HistoryEntry = {
    id: createId(),
    winnerName: history.winnerName,
    loserName: history.loserName,
    nextName,
    isDraw: history.isDraw,
    at: Date.now(),
  }

  if (history.drawSides) {
    entry.drawTeams = history.drawSides.map((side) => ({
      name: side.name,
      players: namesForIds(side.playerIds, state.players),
    }))
  } else if (history.winnerPlayerIds && history.loserPlayerIds) {
    entry.winnerTeam = {
      name: history.winnerName,
      players: namesForIds(history.winnerPlayerIds, state.players),
    }
    entry.loserTeam = {
      name: history.loserName,
      players: namesForIds(history.loserPlayerIds, state.players),
    }
  }

  return [entry, ...state.history].slice(0, 12)
}

function applyDoubleRotate(
  state: State,
  resolution: Extract<RoundResolution, { kind: 'double-rotate' }>,
): State {
  if (!state.match) return state

  const result = resolveDrawTeams(
    state.queue,
    resolution.frontDeparting,
    resolution.endDeparting,
    state.playersPerTeam,
    state.players,
  )

  if (!result.ok) {
    const queue = result.queue.map((team) => withCaptainName(team, state.players))
    return {
      ...state,
      match: null,
      phase: 'setup',
      queue,
      teams: queue,
      clock: null,
      history: pushHistory(state, resolution.history, null),
      lastMessage: resolution.emptyMessage,
      openFieldSide: null,
      loans: [],
    }
  }

  const entryBase = state.entrySeq + 1
  const sideA = withCaptainName(enterField(result.sideA, entryBase), state.players)
  const sideB = withCaptainName(enterField(result.sideB, entryBase + 1), state.players)
  const match: Match = { sideA, sideB }
  const queue = result.queue.map((team) => withCaptainName(team, state.players))

  return {
    ...state,
    match,
    queue,
    teams: syncTeams(match, queue, state.teams, state.players),
    entrySeq: entryBase + 1,
    // Next match waits paused until the organizer releases the clock.
    clock: pausedClock(state.matchDurationMinutes * 60),
    history: pushHistory(state, resolution.history, `${sideA.name} / ${sideB.name}`),
    lastMessage: resolution.message(sideA.name, sideB.name),
  }
}

function applyRotation(state: State, resolution: RoundResolution): State {
  if (!state.match) return state

  if (resolution.kind === 'double-rotate') {
    return applyDoubleRotate(state, resolution)
  }

  // 3rd-win with nobody waiting: winner is "next", so they come right back in.
  if (state.queue.length === 0 && resolution.departingPlacement === 'front') {
    const entrySeq = state.entrySeq + 1
    const incoming = withCaptainName(enterField(resolution.departing, entrySeq), state.players)
    const match: Match = namedMatch(
      { sideA: resolution.staying, sideB: incoming },
      state.players,
    )
    return {
      ...state,
      match,
      queue: [],
      teams: syncTeams(match, [], state.teams, state.players),
      entrySeq,
      clock: pausedClock(state.matchDurationMinutes * 60),
      history: pushHistory(state, resolution.history, incoming.name),
      lastMessage: resolution.message(incoming.name),
    }
  }

  const promoted = takeNextChallenger(
    state.queue,
    resolution.departing,
    state.playersPerTeam,
    state.teams.length,
    resolution.departingPlacement,
    state.players,
  )

  if (!promoted.next) {
    const other =
      state.match.sideA.id === resolution.staying.id
        ? state.match.sideB
        : state.match.sideA
    const match = namedMatch(
      {
        sideA: resolution.staying,
        sideB: {
          ...other,
          consecutiveWins: 0,
          stintGames: other.stintGames + 1,
        },
      },
      state.players,
    )
    return {
      ...state,
      match,
      teams: syncTeams(match, state.queue, state.teams, state.players),
      clock: pausedClock(state.matchDurationMinutes * 60),
      history: pushHistory(state, resolution.history, null),
      lastMessage: resolution.emptyMessage,
    }
  }

  const entrySeq = state.entrySeq + 1
  const incoming = withCaptainName(enterField(promoted.next, entrySeq), state.players)
  const match = namedMatch(
    { sideA: resolution.staying, sideB: incoming },
    state.players,
  )
  const queue = promoted.queue.map((team) => withCaptainName(team, state.players))

  return {
    ...state,
    match,
    queue,
    teams: syncTeams(match, queue, state.teams, state.players),
    entrySeq,
    clock: pausedClock(state.matchDurationMinutes * 60),
    history: pushHistory(state, resolution.history, incoming.name),
    lastMessage: resolution.message(incoming.name),
  }
}

/** Goals that go with this result, or null when the result is saved without a score. */
function goalsForResult(
  state: State,
  kind: 'A' | 'B' | 'draw',
  provided: ResultGoals,
): MatchGoal[] | null {
  if (!state.match || provided === null) return null
  if (provided === undefined) {
    if (state.goals.length === 0) return null
    return scoreMatchesResult(kind, state.goals) ? state.goals : null
  }
  const goals = sanitizeGoalsForMatch(normalizeGoals(provided), state.match)
  return scoreMatchesResult(kind, goals) ? goals : null
}

/** Clear the live goals and, when a score was recorded, stamp it on the new history entry. */
function finishWithGoals(
  before: State,
  after: State,
  goals: MatchGoal[] | null,
  order: ['A', 'B'] | ['B', 'A'],
): State {
  const cleared: State = { ...after, goals: [] }
  if (!goals || after.history === before.history || after.history.length === 0) return cleared
  const [first, second] = order
  const { a, b } = scoreOf(goals)
  const count = (side: 'A' | 'B') => (side === 'A' ? a : b)
  const [entry, ...rest] = after.history
  return {
    ...cleared,
    history: [
      {
        ...entry,
        score: [count(first), count(second)],
        scorers: [
          scorerLabels(goals, first, before.players),
          scorerLabels(goals, second, before.players),
        ],
      },
      ...rest,
    ],
    scorers: addToTally(before.scorers, goals, before.players),
  }
}

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'ADD_GOAL': {
      if (!state.match || state.phase !== 'playing') return state
      if (state.goals.length >= MAX_GOALS_PER_MATCH) return state
      const elapsed = state.matchDurationMinutes * 60 - clockRemaining(state.clock)
      const goal: MatchGoal = {
        id: createId(),
        side: action.side,
        playerId: action.ownGoal ? null : action.playerId,
        elapsedSeconds: Math.max(0, elapsed),
      }
      if (action.ownGoal) goal.ownGoal = true
      const [valid] = sanitizeGoalsForMatch([goal], state.match)
      if (!valid) return state
      return { ...state, goals: [...state.goals, valid] }
    }

    case 'REMOVE_GOAL': {
      if (state.phase !== 'playing') return state
      const goals = state.goals.filter((goal) => goal.id !== action.id)
      return goals.length === state.goals.length ? state : { ...state, goals }
    }

    case 'ADD_PLAYER': {
      const name = action.name.trim()
      if (!name) return state
      if (state.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
        return { ...state, lastMessage: 'Esse nome já está na lista.' }
      }

      const player: Player = { id: createId(), name }
      const players = [...state.players, player]

      if (state.phase === 'setup' || !state.match) {
        return {
          ...state,
          players,
          lastMessage: null,
        }
      }

      const assigned = assignToQueue(
        state.queue,
        state.teams,
        player.id,
        state.playersPerTeam,
        players,
      )

      return {
        ...state,
        players,
        queue: assigned.queue,
        teams: assigned.teams,
        lastMessage: assigned.created
          ? `${name} abriu o ${assigned.targetName} na fila.`
          : `${name} entrou no ${assigned.targetName} (próximos da fila).`,
      }
    }

    case 'REMOVE_PLAYER': {
      const onField = fieldPlayerIds(state.match)
      if (onField.has(action.id)) {
        return {
          ...state,
          lastMessage:
            'Quem está em campo: pause o cronômetro e use × pra tirar da lista.',
        }
      }

      if (state.phase === 'setup' || !state.match) {
        return {
          ...state,
          players: state.players.filter((p) => p.id !== action.id),
          teams: [],
          match: null,
          queue: [],
          phase: 'setup',
          clock: null,
          entrySeq: 0,
          lastMessage: null,
        }
      }

      const players = state.players.filter((p) => p.id !== action.id)
      const strip = (team: Team): Team =>
        withCaptainName(
          {
            ...team,
            playerIds: team.playerIds.filter((id) => id !== action.id),
          },
          players,
        )

      const queue = state.queue.map(strip).filter((team) => team.playerIds.length > 0)
      const teams = state.teams
        .map(strip)
        .filter(
          (team) =>
            team.playerIds.length > 0 ||
            team.id === state.match?.sideA.id ||
            team.id === state.match?.sideB.id,
        )

      return {
        ...state,
        players,
        queue,
        teams,
        lastMessage: 'Jogador removido da fila.',
      }
    }

    case 'REORDER_PLAYERS': {
      // Arrival order only matters before the draw.
      if (state.phase !== 'setup') {
        return {
          ...state,
          lastMessage: 'A ordem da lista só pode ser alterada antes do sorteio.',
        }
      }
      const { fromIndex, toIndex } = action
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= state.players.length ||
        toIndex >= state.players.length
      ) {
        return state
      }
      const players = [...state.players]
      const [moved] = players.splice(fromIndex, 1)
      players.splice(toIndex, 0, moved)
      return { ...state, players, lastMessage: null }
    }

    case 'REORDER_QUEUE_PLAYERS': {
      if (state.phase === 'setup' || !state.match) {
        return {
          ...state,
          lastMessage: 'A fila de fora só existe depois do sorteio.',
        }
      }
      const rebuilt = reorderQueuePlayerIds(
        state.queue,
        action.fromIndex,
        action.toIndex,
        state.playersPerTeam,
        state.players,
      )
      if (!rebuilt) return state
      const queue = rebuilt.map((team) => withCaptainName(team, state.players))
      const movedName =
        state.players.find(
          (player) =>
            player.id ===
            state.queue.flatMap((team) => team.playerIds)[action.fromIndex],
        )?.name ?? 'Jogador'
      return {
        ...state,
        queue,
        teams: syncTeams(state.match, queue, state.teams, state.players),
        lastMessage:
          action.toIndex === 0
            ? `${movedName} é o próximo de fora.`
            : `${movedName} mudou de lugar na fila de fora.`,
      }
    }

    case 'REMOVE_FIELD_PLAYER': {
      if (state.phase !== 'playing' || !state.match) {
        return {
          ...state,
          lastMessage: 'Só dá pra tirar de campo durante o jogo (cronômetro pausado).',
        }
      }
      const result = removeFieldPlayerFromMatch(
        {
          players: state.players,
          match: state.match,
          queue: state.queue,
          teams: state.teams,
          playersPerTeam: state.playersPerTeam,
          loans: state.loans,
        },
        action.id,
        action.destination,
      )
      if (!result.ok) {
        return { ...state, lastMessage: result.reason }
      }
      const match = namedMatch(result.match, result.players)
      const queue = result.queue.map((team) => withCaptainName(team, result.players))
      const wasLoan = state.loans.some((loan) => loan.playerId === action.id)
      const swapOutIds = state.swapOutIds.filter((id) => id !== action.id)
      if (action.destination === 'queue' && !wasLoan) swapOutIds.push(action.id)
      return {
        ...state,
        players: result.players,
        match,
        queue,
        teams: syncTeams(match, queue, result.teams, result.players),
        loans: result.loans,
        swapOutIds,
        openFieldSide: result.side,
        lastMessage:
          result.destination === 'leave'
            ? `${result.outName} saiu do racha. Escolhe quem de fora entra.`
            : `${result.outName} foi pra fila de fora. Escolhe quem entra no lugar.`,
      }
    }

    case 'ENTER_FIELD_SLOT': {
      if (state.phase !== 'playing' || !state.match) {
        return {
          ...state,
          lastMessage: 'Só dá pra entrar em campo durante o jogo (cronômetro pausado).',
        }
      }
      const result = enterFieldSlot(
        {
          players: state.players,
          match: state.match,
          queue: state.queue,
          playersPerTeam: state.playersPerTeam,
          loans: state.loans,
          swapOutIds: state.swapOutIds,
        },
        action.id,
        action.mode,
        state.openFieldSide ?? undefined,
      )
      if (!result.ok) {
        return { ...state, lastMessage: result.reason }
      }
      const match = namedMatch(result.match, result.players)
      const queue = result.queue.map((team) => withCaptainName(team, result.players))
      const stillOpen =
        match.sideA.playerIds.length < state.playersPerTeam ||
        match.sideB.playerIds.length < state.playersPerTeam
      return {
        ...state,
        players: result.players,
        match,
        queue,
        teams: syncTeams(match, queue, result.teams, result.players),
        loans: result.loans,
        swapOutIds: state.swapOutIds.filter(
          (id) => id !== result.swappedOutId && id !== action.id,
        ),
        openFieldSide: stillOpen ? state.openFieldSide : null,
        lastMessage:
          result.mode === 'loan'
            ? `${result.inName} entrou só neste jogo no ${result.teamName} (continua no time de fora).`
            : `${result.inName} entrou no ${result.teamName} e saiu do time de fora.`,
      }
    }

    case 'SET_PLAYERS_PER_TEAM': {
      if (state.phase !== 'setup') return state
      const value = Math.min(11, Math.max(1, action.value))
      return {
        ...state,
        playersPerTeam: value,
        teams: [],
        match: null,
        queue: [],
        phase: 'setup',
        clock: null,
        entrySeq: 0,
        lastMessage: null,
      }
    }

    case 'SET_MATCH_DURATION': {
      const minutes = Math.min(
        MAX_MATCH_MINUTES,
        Math.max(MIN_MATCH_MINUTES, Math.round(action.minutes)),
      )
      if (minutes === state.matchDurationMinutes) return state
      // Paused at the previous full time (match not started) follows the new
      // duration; a running clock keeps its live remaining time.
      const clock =
        state.clock?.status === 'paused' &&
        state.clock.remainingSeconds === state.matchDurationMinutes * 60
          ? pausedClock(minutes * 60)
          : state.clock
      return {
        ...state,
        matchDurationMinutes: minutes,
        clock,
        lastMessage:
          state.phase === 'playing'
            ? `Próximas partidas: ${minutes} min.`
            : `Tempo da partida: ${minutes} min.`,
      }
    }

    case 'DRAW_TEAMS': {
      // Only at the start (setup / before whistle). Never mid-match.
      if (state.phase === 'playing') {
        return {
          ...state,
          lastMessage: 'Montar times só acontece no começo do racha.',
        }
      }
      const needed = state.playersPerTeam * 2
      if (!canDrawTeams(state.players.length, state.playersPerTeam)) {
        return {
          ...state,
          lastMessage: `Precisa dos primeiros ${needed} da lista para montar 2 times de ${state.playersPerTeam}.`,
        }
      }
      const mode: TeamFormMode =
        action.mode === 'alternate'
          ? 'alternate'
          : action.mode === 'arrival'
            ? 'arrival'
            : 'random'
      const formed = formTeams(state.players, state.playersPerTeam, mode)
      const sideA = withCaptainName(enterField(formed[0], 1), state.players)
      const sideB = withCaptainName(enterField(formed[1], 2), state.players)
      const queue = formed.slice(2).map((team) => withCaptainName(team, state.players))
      const match = { sideA, sideB }
      const waiting = state.players.length - needed
      const how =
        mode === 'alternate'
          ? `Ordem alternada entre os primeiros ${needed}`
          : mode === 'arrival'
            ? `Ordem de chegada entre os primeiros ${needed}`
            : `Sorteio entre os primeiros ${needed}`
      return {
        ...state,
        teams: syncTeams(match, queue, formed, state.players),
        match,
        queue,
        phase: 'ready',
        clock: null,
        entrySeq: 2,
        openFieldSide: null,
        loans: [],
        swapOutIds: [],
        goals: [],
        lastMessage:
          waiting > 0
            ? `${how}. ${waiting} já na fila por ordem de chegada.`
            : `${how} da lista.`,
      }
    }

    case 'START_MATCH': {
      if (!state.match) return state
      return {
        ...state,
        phase: 'playing',
        clock: runningClock(state.matchDurationMinutes * 60),
        openFieldSide: null,
        loans: [],
        swapOutIds: [],
        goals: [],
        lastMessage:
          'Jogo rolando! No empate os dois saem e você escolhe quem é o próximo na fila.',
      }
    }

    case 'PAUSE_CLOCK': {
      if (state.phase !== 'playing' || state.clock?.status !== 'running') return state
      return { ...state, clock: pausedClock(clockRemaining(state.clock)) }
    }

    case 'RESUME_CLOCK': {
      if (state.phase !== 'playing' || !state.clock) return state
      if (state.clock.status === 'running') return state
      const remaining = clockRemaining(state.clock)
      // Expired clock restarts from the full duration.
      const seconds = remaining > 0 ? remaining : state.matchDurationMinutes * 60
      return { ...state, clock: runningClock(seconds) }
    }

    case 'RESET_CLOCK': {
      if (state.phase !== 'playing') return state
      return { ...state, clock: runningClock(state.matchDurationMinutes * 60) }
    }

    case 'ADJUST_CLOCK': {
      if (state.phase !== 'playing' || !state.clock) return state
      const next = Math.max(0, clockRemaining(state.clock) + action.deltaSeconds)
      if (state.clock.status === 'running' && next > 0) {
        return { ...state, clock: runningClock(next) }
      }
      return { ...state, clock: pausedClock(next) }
    }

    case 'DECLARE_WINNER': {
      if (!state.match || state.phase !== 'playing') return state
      // Snapshot who was actually on the field (including loans) for history.
      const fieldWinner =
        action.side === 'A' ? state.match.sideA : state.match.sideB
      const fieldLoser =
        action.side === 'A' ? state.match.sideB : state.match.sideA
      const cleaned = returnFieldLoans(
        state.match,
        state.queue,
        state.loans,
        state.players,
      )
      const match = namedMatch(cleaned.match, state.players)
      const queue = cleaned.queue.map((team) => withCaptainName(team, state.players))
      const base: State = {
        ...state,
        match,
        queue,
        loans: cleaned.loans,
        teams: syncTeams(match, queue, state.teams, state.players),
      }
      const winner = action.side === 'A' ? base.match!.sideA : base.match!.sideB
      const loser = action.side === 'A' ? base.match!.sideB : base.match!.sideA
      const resolution = resolveWin(winner, loser)
      resolution.history.winnerPlayerIds = [...fieldWinner.playerIds]
      resolution.history.loserPlayerIds = [...fieldLoser.playerIds]
      const goals = goalsForResult(state, action.side, action.goals)
      return finishWithGoals(
        state,
        {
          ...applyRotation(base, resolution),
          openFieldSide: null,
          loans: [],
          swapOutIds: [],
        },
        goals,
        action.side === 'A' ? ['A', 'B'] : ['B', 'A'],
      )
    }

    case 'DECLARE_DRAW': {
      if (!state.match || state.phase !== 'playing') return state
      const fieldSideA = state.match.sideA
      const fieldSideB = state.match.sideB
      const cleaned = returnFieldLoans(
        state.match,
        state.queue,
        state.loans,
        state.players,
      )
      const match = namedMatch(cleaned.match, state.players)
      const queue = cleaned.queue.map((team) => withCaptainName(team, state.players))
      const base: State = {
        ...state,
        match,
        queue,
        loans: cleaned.loans,
        teams: syncTeams(match, queue, state.teams, state.players),
      }
      const resolution = resolveDraw(base.match!.sideA, base.match!.sideB, action.nextFirst)
      resolution.history.drawSides = [
        { name: fieldSideA.name, playerIds: [...fieldSideA.playerIds] },
        { name: fieldSideB.name, playerIds: [...fieldSideB.playerIds] },
      ]
      const goals = goalsForResult(state, 'draw', action.goals)
      return finishWithGoals(
        state,
        {
          ...applyRotation(base, resolution),
          openFieldSide: null,
          loans: [],
          swapOutIds: [],
        },
        goals,
        ['A', 'B'],
      )
    }

    case 'RESET_MATCH': {
      return {
        ...state,
        teams: [],
        match: null,
        queue: [],
        phase: 'setup',
        clock: null,
        entrySeq: 0,
        openFieldSide: null,
        loans: [],
        swapOutIds: [],
        goals: [],
        lastMessage: 'Times limpos. Pode sortear de novo.',
      }
    }

    case 'FULL_RESET': {
      clearRachaState()
      return {
        ...emptyState,
        playersPerTeam: state.playersPerTeam,
        matchDurationMinutes: state.matchDurationMinutes,
        lastMessage: 'Tudo zerado. Nomes e times limpos.',
      }
    }

    case 'CLEAR_LOCAL': {
      clearRachaState()
      return emptyState
    }

    case 'HYDRATE': {
      const payload = action.payload
      const playing = payload.phase === 'playing' && payload.match
      const players = payload.players ?? []
      const prevCount = state.players.length
      const matchChanged =
        (state.match?.sideA.id ?? '') !== (payload.match?.sideA.id ?? '') ||
        (state.match?.sideB.id ?? '') !== (payload.match?.sideB.id ?? '') ||
        (state.match?.sideA.playerIds.join(',') ?? '') !==
          (payload.match?.sideA.playerIds.join(',') ?? '') ||
        (state.match?.sideB.playerIds.join(',') ?? '') !==
          (payload.match?.sideB.playerIds.join(',') ?? '')
      let lastMessage: string | null = state.lastMessage
      if (players.length > 0 && players.length !== prevCount) {
        lastMessage = `${players.length} jogador${players.length === 1 ? '' : 'es'} neste racha.`
      } else if (matchChanged && playing) {
        lastMessage = state.lastMessage
      }
      const rawMatch = payload.match ?? null
      const rawQueue = payload.queue ?? []
      const match = rawMatch ? namedMatch(rawMatch, players) : null
      const queue = rawQueue.map((team) => withCaptainName(team, players))
      const teams = (payload.teams ?? []).map((team) => withCaptainName(team, players))
      return {
        ...emptyState,
        players,
        playersPerTeam: payload.playersPerTeam ?? 5,
        matchDurationMinutes: payload.matchDurationMinutes ?? DEFAULT_MATCH_MINUTES,
        teams: match ? syncTeams(match, queue, teams, players) : teams,
        match,
        queue,
        phase: payload.phase ?? 'setup',
        history: payload.history ?? [],
        entrySeq: payload.entrySeq ?? 0,
        loans: payload.loans ?? [],
        openFieldSide: null,
        swapOutIds: playing
          ? state.swapOutIds.filter((id) => queue.some((team) => team.playerIds.includes(id)))
          : [],
        // The synced clock is wall-clock anchored, so viewers see the same
        // remaining time as the organizer.
        clock: playing ? (payload.clock ?? null) : null,
        goals: playing ? normalizeGoals(payload.goals) : [],
        scorers: normalizeTally(payload.scorers),
        lastMessage,
      }
    }

    default:
      return state
  }
}

export function useRacha() {
  const [state, dispatch] = useReducer(reducer, undefined, createInitialState)

  useEffect(() => {
    saveRachaState({
      players: state.players,
      playersPerTeam: state.playersPerTeam,
      matchDurationMinutes: state.matchDurationMinutes,
      teams: state.teams,
      match: state.match,
      queue: state.queue,
      phase: state.phase,
      history: state.history,
      entrySeq: state.entrySeq,
      loans: state.loans,
      clock: state.clock,
      goals: state.goals,
      scorers: state.scorers,
    })
  }, [
    state.players,
    state.playersPerTeam,
    state.matchDurationMinutes,
    state.teams,
    state.match,
    state.queue,
    state.phase,
    state.history,
    state.entrySeq,
    state.loans,
    state.clock,
    state.goals,
    state.scorers,
  ])

  const addPlayer = useCallback((name: string) => {
    dispatch({ type: 'ADD_PLAYER', name })
  }, [])

  const removePlayer = useCallback((id: string) => {
    dispatch({ type: 'REMOVE_PLAYER', id })
  }, [])

  const reorderPlayers = useCallback((fromIndex: number, toIndex: number) => {
    dispatch({ type: 'REORDER_PLAYERS', fromIndex, toIndex })
  }, [])

  const reorderQueuePlayers = useCallback((fromIndex: number, toIndex: number) => {
    dispatch({ type: 'REORDER_QUEUE_PLAYERS', fromIndex, toIndex })
  }, [])

  const removeFieldPlayer = useCallback(
    (id: string, destination: FieldExitDestination) => {
      dispatch({ type: 'REMOVE_FIELD_PLAYER', id, destination })
    },
    [],
  )

  const enterFieldSlotPlayer = useCallback((id: string, mode: FieldEnterMode) => {
    dispatch({ type: 'ENTER_FIELD_SLOT', id, mode })
  }, [])

  const setPlayersPerTeam = useCallback((value: number) => {
    dispatch({ type: 'SET_PLAYERS_PER_TEAM', value })
  }, [])

  const setMatchDuration = useCallback((minutes: number) => {
    dispatch({ type: 'SET_MATCH_DURATION', minutes })
  }, [])

  const drawTeams = useCallback((mode: TeamFormMode = 'random') => {
    dispatch({ type: 'DRAW_TEAMS', mode })
  }, [])

  const startMatch = useCallback(() => {
    dispatch({ type: 'START_MATCH' })
  }, [])

  const declareWinner = useCallback((side: 'A' | 'B', goals?: ResultGoals) => {
    dispatch({ type: 'DECLARE_WINNER', side, goals })
  }, [])

  const declareDraw = useCallback((nextFirst: 'A' | 'B', goals?: ResultGoals) => {
    dispatch({ type: 'DECLARE_DRAW', nextFirst, goals })
  }, [])

  const addGoal = useCallback((side: 'A' | 'B', playerId: string | null, ownGoal = false) => {
    dispatch({ type: 'ADD_GOAL', side, playerId, ownGoal })
  }, [])

  const removeGoal = useCallback((id: string) => {
    dispatch({ type: 'REMOVE_GOAL', id })
  }, [])

  const pauseClock = useCallback(() => {
    dispatch({ type: 'PAUSE_CLOCK' })
  }, [])

  const resumeClock = useCallback(() => {
    dispatch({ type: 'RESUME_CLOCK' })
  }, [])

  const resetClock = useCallback(() => {
    dispatch({ type: 'RESET_CLOCK' })
  }, [])

  const adjustClock = useCallback((deltaSeconds: number) => {
    dispatch({ type: 'ADJUST_CLOCK', deltaSeconds })
  }, [])

  const resetMatch = useCallback(() => {
    dispatch({ type: 'RESET_MATCH' })
  }, [])

  const fullReset = useCallback(() => {
    dispatch({ type: 'FULL_RESET' })
  }, [])

  const hydrate = useCallback((payload: import('../lib/storage').PersistedRachaState) => {
    dispatch({ type: 'HYDRATE', payload })
  }, [])

  /** Forget this device's copy of the racha (leaving it or switching accounts). */
  const clearLocal = useCallback(() => {
    dispatch({ type: 'CLEAR_LOCAL' })
  }, [])

  const snapshot = useMemo(
    () => ({
      players: state.players,
      playersPerTeam: state.playersPerTeam,
      matchDurationMinutes: state.matchDurationMinutes,
      teams: state.teams,
      match: state.match,
      queue: state.queue,
      phase: state.phase,
      history: state.history,
      entrySeq: state.entrySeq,
      loans: state.loans,
      clock: state.clock,
      goals: state.goals,
      scorers: state.scorers,
    }),
    [
      state.players,
      state.playersPerTeam,
      state.matchDurationMinutes,
      state.teams,
      state.match,
      state.queue,
      state.phase,
      state.history,
      state.entrySeq,
      state.loans,
      state.clock,
      state.goals,
      state.scorers,
    ],
  )

  return {
    ...state,
    snapshot,
    addPlayer,
    removePlayer,
    reorderPlayers,
    reorderQueuePlayers,
    removeFieldPlayer,
    enterFieldSlot: enterFieldSlotPlayer,
    setPlayersPerTeam,
    setMatchDuration,
    drawTeams,
    startMatch,
    declareWinner,
    declareDraw,
    addGoal,
    removeGoal,
    pauseClock,
    resumeClock,
    resetClock,
    adjustClock,
    resetMatch,
    fullReset,
    hydrate,
    clearLocal,
    canDraw: canDrawTeams(state.players.length, state.playersPerTeam),
    drawn: state.phase === 'ready' || state.phase === 'playing',
  }
}
