import { useReducer, useCallback, useEffect, useMemo } from 'react'
import type {
  FieldLoan,
  HistoryEntry,
  Match,
  MatchClock,
  MatchGoal,
  MatchSwap,
  MonthlyTally,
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
  resolveDraw,
  resolveDrawTeams,
  resolveWin,
  returnFieldLoans,
  takeNextChallenger,
  reorderQueuePlayerIds,
  withCaptainName,
  type RoundResolution,
  type TeamFormMode,
  currentStintMatchNumber,
  fieldSideLabel,
} from '../lib/racha'
import { clearRachaState, loadRachaState, saveRachaState } from '../lib/storage'
import {
  fillFieldSlot,
  leaveFromField,
  normalizeMatchSwaps,
  revertMatchSwaps,
  swapPlayers,
} from '../lib/lineup'
import {
  MAX_GOALS_PER_MATCH,
  addToMonthlyTally,
  addToTally,
  monthKeyOf,
  normalizeGoals,
  normalizeMonthlyTally,
  normalizeTally,
  sanitizeGoalsForMatch,
  scoreMatchesResult,
  scoreOf,
  scorerLabels,
  type ResultGoals,
} from '../lib/goals'
import { addNameToRoster, normalizeRoster, normalizeTextKey, validatePlayerAddition } from '../lib/roster'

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
  loans: FieldLoan[]
  /** "Só nesta partida" swaps, undone when the result is marked. */
  matchSwaps: MatchSwap[]
  /** Goals of the match on the field (cleared when the result is marked). */
  goals: MatchGoal[]
  /** Night top scorers (cleared by "Zerar racha"). */
  scorers: ScorerTally[]
  /** Monthly top scorers keyed by "YYYY-MM" (preserved across "Zerar racha"). */
  monthlyScorers: MonthlyTally
  /** Saved player names across weeks (preserved across "Zerar racha"). */
  roster: string[]
  /** Snapshot before the last swap or match result, while "Desfazer" is on screen. Local only. */
  undo: UndoState | null
}

type UndoState = Pick<
  State,
  | 'players'
  | 'match'
  | 'queue'
  | 'teams'
  | 'phase'
  | 'history'
  | 'clock'
  | 'entrySeq'
  | 'loans'
  | 'matchSwaps'
  | 'goals'
  | 'scorers'
  | 'monthlyScorers'
> & { undoLabel: string }

export type SwapScope = 'all' | 'match'

type Action =
  | { type: 'ADD_PLAYER'; name: string; fromRoster?: boolean }
  | { type: 'REMOVE_PLAYER'; id: string }
  | { type: 'REMOVE_FROM_ROSTER'; name: string }
  | { type: 'REORDER_PLAYERS'; fromIndex: number; toIndex: number }
  | { type: 'REORDER_QUEUE_PLAYERS'; fromIndex: number; toIndex: number }
  | { type: 'SWAP_PLAYERS'; outId: string; inId: string; scope: SwapScope }
  | { type: 'LEAVE_FROM_FIELD'; outId: string; replacementId: string | null }
  | { type: 'FILL_FIELD_SLOT'; side: 'A' | 'B'; inId: string }
  | { type: 'UNDO_LINEUP' }
  | { type: 'SET_PLAYERS_PER_TEAM'; value: number }
  | { type: 'SET_MATCH_DURATION'; minutes: number }
  | { type: 'DRAW_TEAMS'; mode: TeamFormMode }
  | { type: 'START_MATCH' }
  | { type: 'DECLARE_WINNER'; side: 'A' | 'B'; goals?: ResultGoals }
  | { type: 'DECLARE_DRAW'; nextFirst: 'A' | 'B'; goals?: ResultGoals }
  | {
      type: 'ADD_GOAL'
      side: 'A'
      playerId: string | null
      ownGoal: boolean
      assistPlayerId?: string | null
    }
  | {
      type: 'ADD_GOAL'
      side: 'B'
      playerId: string | null
      ownGoal: boolean
      assistPlayerId?: string | null
    }
  | {
      type: 'UPDATE_GOAL'
      id: string
      playerId: string | null
      ownGoal: boolean
      assistPlayerId?: string | null
    }
  | { type: 'REMOVE_GOAL'; id: string }
  | { type: 'PAUSE_CLOCK' }
  | { type: 'RESUME_CLOCK' }
  | { type: 'RESET_CLOCK' }
  | { type: 'ADJUST_CLOCK'; deltaSeconds: number }
  | { type: 'RESET_MATCH' }
  | { type: 'FULL_RESET' }
  | { type: 'RESET_MONTHLY_RANKING'; monthKey?: string }
  | { type: 'CLEAR_LOCAL' }
  | { type: 'DISMISS_MESSAGE' }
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
  loans: [],
  matchSwaps: [],
  goals: [],
  scorers: [],
  monthlyScorers: {},
  roster: [],
  undo: null,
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

  let roster = normalizeRoster(saved.roster)
  for (const p of players) {
    roster = addNameToRoster(roster, p.name)
  }

  return {
    ...emptyState,
    ...saved,
    players,
    roster,
    match,
    queue,
    teams: match ? syncTeams(match, queue, teams, players) : teams,
    // Wall-clock anchored: reopening the tab later shows the elapsed time.
    clock: restoredPlaying ? (saved.clock ?? null) : null,
    // Don't toast on the home screen — players show only inside a racha.
    lastMessage: null,
    loans: saved.loans ?? [],
    matchSwaps: restoredPlaying ? normalizeMatchSwaps(saved.matchSwaps) : [],
    undo: null,
  }
}

function undoSnapshot(state: State, undoLabel: string): UndoState {
  // Freeze a running clock to remaining seconds so undoing restores the remaining match time cleanly.
  const clock =
    state.clock?.status === 'running'
      ? pausedClock(clockRemaining(state.clock))
      : state.clock
  return {
    players: state.players,
    match: state.match,
    queue: state.queue,
    teams: state.teams,
    phase: state.phase,
    history: state.history,
    clock,
    entrySeq: state.entrySeq,
    loans: state.loans,
    matchSwaps: state.matchSwaps,
    goals: state.goals,
    scorers: state.scorers,
    monthlyScorers: state.monthlyScorers,
    undoLabel,
  }
}

/** Lineup changes only need an active match (swapping while running is allowed). */
function lineupBlocked(state: State): string | null {
  if ((state.phase !== 'playing' && state.phase !== 'ready') || !state.match) {
    return 'Só dá pra trocar com a partida montada.'
  }
  return null
}

/** Legacy loans go home and "só nesta partida" swaps are undone before the rotation. */
function lineupBeforeRotation(state: State): State {
  if (!state.match) return state
  const cleaned = returnFieldLoans(state.match, state.queue, state.loans, state.players)
  const reverted = revertMatchSwaps(
    { match: cleaned.match, queue: cleaned.queue, players: state.players },
    state.matchSwaps,
  )
  const match = namedMatch(reverted.match, state.players)
  const queue = reverted.queue.map((team) => withCaptainName(team, state.players))
  return {
    ...state,
    match,
    queue,
    loans: cleaned.loans,
    matchSwaps: [],
    teams: syncTeams(match, queue, state.teams, state.players),
  }
}

function sideName(match: Match, side: 'A' | 'B'): string {
  return side === 'A' ? match.sideA.name : match.sideB.name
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
      loans: [],
      matchSwaps: [],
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
    monthlyScorers: addToMonthlyTally(before.monthlyScorers, goals, before.players),
  }
}

/** Any other change after a swap makes its "Desfazer" stale, so it goes away. */
export function reducer(state: State, action: Action): State {
  const next = reduce(state, action)
  if (next.undo && next.undo === state.undo && action.type !== 'HYDRATE') {
    return { ...next, undo: null }
  }
  return next
}

function reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'ADD_GOAL': {
      if (!state.match || state.phase !== 'playing') return state
      if (state.goals.length >= MAX_GOALS_PER_MATCH) return state
      const elapsed = state.matchDurationMinutes * 60 - clockRemaining(state.clock)
      const goal: MatchGoal = {
        id: createId(),
        side: action.side,
        playerId: action.playerId,
        elapsedSeconds: Math.max(0, elapsed),
      }
      if (action.ownGoal) goal.ownGoal = true
      else if (action.assistPlayerId) goal.assistPlayerId = action.assistPlayerId
      const [valid] = sanitizeGoalsForMatch([goal], state.match)
      if (!valid) return state
      return { ...state, goals: [...state.goals, valid] }
    }

    case 'UPDATE_GOAL': {
      if (!state.match || state.phase !== 'playing') return state
      const current = state.goals.find((goal) => goal.id === action.id)
      if (!current) return state
      const next: MatchGoal = { ...current, playerId: action.playerId }
      delete next.ownGoal
      delete next.assistPlayerId
      if (action.ownGoal) next.ownGoal = true
      else if (action.assistPlayerId) next.assistPlayerId = action.assistPlayerId
      const [valid] = sanitizeGoalsForMatch([next], state.match)
      if (!valid) return state
      return {
        ...state,
        goals: state.goals.map((goal) => (goal.id === action.id ? valid : goal)),
      }
    }

    case 'REMOVE_GOAL': {
      if (state.phase !== 'playing') return state
      const goals = state.goals.filter((goal) => goal.id !== action.id)
      return goals.length === state.goals.length ? state : { ...state, goals }
    }

    case 'ADD_PLAYER': {
      const validation = validatePlayerAddition(action.name, {
        players: state.players,
        roster: state.roster,
        monthlyScorers: state.monthlyScorers,
        nightScorers: state.scorers,
      }, action.fromRoster)
      if (validation.ok === false) {
        return { ...state, lastMessage: validation.error }
      }

      const finalName = validation.formatted
      const player: Player = { id: createId(), name: finalName }
      const players = [...state.players, player]
      const roster = addNameToRoster(state.roster, finalName)

      if (state.phase === 'setup' || !state.match) {
        return {
          ...state,
          players,
          roster,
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
        roster,
        queue: assigned.queue,
        teams: assigned.teams,
        lastMessage: assigned.created
          ? `${finalName} abriu o ${assigned.targetName} na fila.`
          : `${finalName} entrou no ${assigned.targetName} (próximos da fila).`,
      }
    }

    case 'REMOVE_FROM_ROSTER': {
      const targetKey = normalizeTextKey(action.name)
      if (!targetKey) return state
      return {
        ...state,
        roster: state.roster.filter((item) => normalizeTextKey(item) !== targetKey),
      }
    }

    case 'REMOVE_PLAYER': {
      const onField = fieldPlayerIds(state.match)
      if (onField.has(action.id)) {
        return {
          ...state,
          lastMessage:
            'Quem está em campo: toque no jogador na escalação pra trocar ou tirar do racha.',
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
        matchSwaps: state.matchSwaps.filter(
          (swap) => swap.outId !== action.id && swap.inId !== action.id,
        ),
        lastMessage: null,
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

    case 'SWAP_PLAYERS': {
      const blocked = lineupBlocked(state)
      if (blocked) return { ...state, lastMessage: blocked }
      const result = swapPlayers(
        { match: state.match!, queue: state.queue, players: state.players },
        action.outId,
        action.inId,
      )
      if (!result.ok) return { ...state, lastMessage: result.reason }
      const touched = new Set([action.outId, action.inId])
      const forMatch = action.scope === 'match'
      const where =
        'side' in result.outTo
          ? null
          : result.outTo.queuePosition === 0
            ? 'pro próximo time'
            : `pro ${result.outTo.queuePosition + 1}º time de fora`
      const lastMessage = !where
        ? `${result.outName} e ${result.inName} trocaram de time${forMatch ? ' só nesta partida' : ''}`
        : forMatch
          ? `${result.inName} entrou só nesta partida · ${result.outName} volta depois`
          : `${result.inName} entrou no ${sideName(result.match, result.inSide)} · ${result.outName} foi ${where}`
      return {
        ...state,
        match: result.match,
        queue: result.queue,
        teams: syncTeams(result.match, result.queue, state.teams, state.players),
        loans: state.loans.filter((loan) => !touched.has(loan.playerId)),
        matchSwaps: forMatch ? [...state.matchSwaps, result.swap] : state.matchSwaps,
        undo: undoSnapshot(state, 'Troca desfeita'),
        lastMessage,
      }
    }

    case 'LEAVE_FROM_FIELD': {
      const blocked = lineupBlocked(state)
      if (blocked) return { ...state, lastMessage: blocked }
      const result = leaveFromField(
        {
          match: state.match!,
          queue: state.queue,
          players: state.players,
          playersPerTeam: state.playersPerTeam,
        },
        action.outId,
        action.replacementId,
      )
      if (!result.ok) return { ...state, lastMessage: result.reason }
      const touched = new Set([action.outId, action.replacementId ?? ''])
      const teamName = sideName(result.match, result.side)
      const left = (result.side === 'A' ? result.match.sideA : result.match.sideB).playerIds.length
      return {
        ...state,
        players: result.players,
        match: result.match,
        queue: result.queue,
        teams: syncTeams(result.match, result.queue, state.teams, result.players),
        loans: state.loans.filter((loan) => !touched.has(loan.playerId)),
        matchSwaps: state.matchSwaps.filter(
          (swap) => !touched.has(swap.outId) && !touched.has(swap.inId),
        ),
        undo: undoSnapshot(state, 'Saída desfeita'),
        lastMessage: result.replacementName
          ? `${result.outName} saiu do racha · ${result.replacementName} entrou no ${teamName}`
          : `${result.outName} saiu do racha · ${teamName} joga com ${left}`,
      }
    }

    case 'FILL_FIELD_SLOT': {
      const blocked = lineupBlocked(state)
      if (blocked) return { ...state, lastMessage: blocked }
      const result = fillFieldSlot(
        {
          match: state.match!,
          queue: state.queue,
          players: state.players,
          playersPerTeam: state.playersPerTeam,
        },
        action.side,
        action.inId,
      )
      if (!result.ok) return { ...state, lastMessage: result.reason }
      return {
        ...state,
        match: result.match,
        queue: result.queue,
        teams: syncTeams(result.match, result.queue, state.teams, state.players),
        loans: state.loans.filter((loan) => loan.playerId !== action.inId),
        matchSwaps: state.matchSwaps.filter(
          (swap) => swap.outId !== action.inId && swap.inId !== action.inId,
        ),
        undo: undoSnapshot(state, 'Troca desfeita'),
        lastMessage: `${result.inName} entrou no ${result.teamName}`,
      }
    }

    case 'UNDO_LINEUP': {
      if (!state.undo) return state
      const { undoLabel, ...restored } = state.undo
      return { ...state, ...restored, undo: null, lastMessage: undoLabel }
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
        loans: [],
        matchSwaps: [],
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
        loans: [],
        matchSwaps: [],
        goals: [],
        lastMessage: null,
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
      const base = lineupBeforeRotation(state)
      const winner = action.side === 'A' ? base.match!.sideA : base.match!.sideB
      const loser = action.side === 'A' ? base.match!.sideB : base.match!.sideA
      const resolution = resolveWin(winner, loser)
      resolution.history.winnerPlayerIds = [...fieldWinner.playerIds]
      resolution.history.loserPlayerIds = [...fieldLoser.playerIds]
      const goals = goalsForResult(state, action.side, action.goals)
      const finished = finishWithGoals(
        state,
        {
          ...applyRotation(base, resolution),
          loans: [],
          matchSwaps: [],
        },
        goals,
        action.side === 'A' ? ['A', 'B'] : ['B', 'A'],
      )
      // On the field teams are always "Time A" (stays) and "Time B" (challenger).
      const challengerCame =
        finished.match &&
        finished.match.sideA.id === winner.id &&
        finished.match.sideB.id !== loser.id
      const message = challengerCame
        ? `${fieldSideLabel(action.side)} ganhou e segue em campo como Time A (${currentStintMatchNumber(finished.match!.sideA)}ª partida). O próximo time entrou como Time B.`
        : finished.lastMessage
            ?.replace(winner.name, fieldSideLabel(action.side))
            .replace(loser.name, fieldSideLabel(action.side === 'A' ? 'B' : 'A'))
      return {
        ...finished,
        lastMessage: message ?? finished.lastMessage,
        undo: undoSnapshot(state, 'Resultado desfeito'),
      }
    }

    case 'DECLARE_DRAW': {
      if (!state.match || state.phase !== 'playing') return state
      const fieldSideA = state.match.sideA
      const fieldSideB = state.match.sideB
      const base = lineupBeforeRotation(state)
      const baseA = base.match!.sideA
      const baseB = base.match!.sideB
      const resolution = resolveDraw(baseA, baseB, action.nextFirst)
      resolution.history.drawSides = [
        { name: fieldSideA.name, playerIds: [...fieldSideA.playerIds] },
        { name: fieldSideB.name, playerIds: [...fieldSideB.playerIds] },
      ]
      const goals = goalsForResult(state, 'draw', action.goals)
      const finished = finishWithGoals(
        state,
        {
          ...applyRotation(base, resolution),
          loans: [],
          matchSwaps: [],
        },
        goals,
        ['A', 'B'],
      )
      const message = finished.lastMessage
        ?.replace(baseA.name, fieldSideLabel('A'))
        .replace(baseB.name, fieldSideLabel('B'))
      return {
        ...finished,
        lastMessage: message ?? finished.lastMessage,
        undo: undoSnapshot(state, 'Resultado desfeito'),
      }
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
        loans: [],
        matchSwaps: [],
        goals: [],
        lastMessage: null,
      }
    }

    case 'FULL_RESET': {
      clearRachaState()
      return {
        ...emptyState,
        playersPerTeam: state.playersPerTeam,
        matchDurationMinutes: state.matchDurationMinutes,
        monthlyScorers: state.monthlyScorers,
        roster: state.roster,
        lastMessage: 'Noite zerada. Elenco e ranking mensal mantidos.',
      }
    }

    case 'RESET_MONTHLY_RANKING': {
      const key = action.monthKey ?? monthKeyOf()
      const next = { ...state.monthlyScorers }
      delete next[key]
      return {
        ...state,
        monthlyScorers: next,
        lastMessage: 'Ranking mensal zerado.',
      }
    }

    case 'CLEAR_LOCAL': {
      clearRachaState()
      return emptyState
    }

    case 'DISMISS_MESSAGE': {
      return state.lastMessage === null && state.undo === null
        ? state
        : { ...state, lastMessage: null, undo: null }
    }

    case 'HYDRATE': {
      const payload = action.payload
      const playing = payload.phase === 'playing' && payload.match
      const players = payload.players ?? []
      const rawMatch = payload.match ?? null
      const rawQueue = payload.queue ?? []
      const match = rawMatch ? namedMatch(rawMatch, players) : null
      const queue = rawQueue.map((team) => withCaptainName(team, players))
      const teams = (payload.teams ?? []).map((team) => withCaptainName(team, players))
      let roster = normalizeRoster(payload.roster)
      for (const p of players) {
        roster = addNameToRoster(roster, p.name)
      }
      return {
        ...emptyState,
        players,
        roster,
        playersPerTeam: payload.playersPerTeam ?? 5,
        matchDurationMinutes: payload.matchDurationMinutes ?? DEFAULT_MATCH_MINUTES,
        teams: match ? syncTeams(match, queue, teams, players) : teams,
        match,
        queue,
        phase: payload.phase ?? 'setup',
        history: payload.history ?? [],
        entrySeq: payload.entrySeq ?? 0,
        loans: payload.loans ?? [],
        matchSwaps: playing ? normalizeMatchSwaps(payload.matchSwaps) : [],
        undo: state.undo,
        // The synced clock is wall-clock anchored, so viewers see the same
        // remaining time as the organizer.
        clock: playing ? (payload.clock ?? null) : null,
        goals: playing ? normalizeGoals(payload.goals) : [],
        scorers: normalizeTally(payload.scorers),
        monthlyScorers: normalizeMonthlyTally(payload.monthlyScorers),
        lastMessage: state.lastMessage,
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
      matchSwaps: state.matchSwaps,
      clock: state.clock,
      goals: state.goals,
      scorers: state.scorers,
      monthlyScorers: state.monthlyScorers,
      roster: state.roster,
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
    state.matchSwaps,
    state.clock,
    state.goals,
    state.scorers,
    state.monthlyScorers,
    state.roster,
  ])

  const addPlayer = useCallback((name: string, fromRoster = false) => {
    dispatch({ type: 'ADD_PLAYER', name, fromRoster })
  }, [])

  const removePlayer = useCallback((id: string) => {
    dispatch({ type: 'REMOVE_PLAYER', id })
  }, [])

  const removeFromRoster = useCallback((name: string) => {
    dispatch({ type: 'REMOVE_FROM_ROSTER', name })
  }, [])

  const reorderPlayers = useCallback((fromIndex: number, toIndex: number) => {
    dispatch({ type: 'REORDER_PLAYERS', fromIndex, toIndex })
  }, [])

  const reorderQueuePlayers = useCallback((fromIndex: number, toIndex: number) => {
    dispatch({ type: 'REORDER_QUEUE_PLAYERS', fromIndex, toIndex })
  }, [])

  const swapPlayersOnField = useCallback((outId: string, inId: string, scope: SwapScope) => {
    dispatch({ type: 'SWAP_PLAYERS', outId, inId, scope })
  }, [])

  const leaveRachaFromField = useCallback((outId: string, replacementId: string | null) => {
    dispatch({ type: 'LEAVE_FROM_FIELD', outId, replacementId })
  }, [])

  const fillShortTeam = useCallback((side: 'A' | 'B', inId: string) => {
    dispatch({ type: 'FILL_FIELD_SLOT', side, inId })
  }, [])

  const undoLineup = useCallback(() => {
    dispatch({ type: 'UNDO_LINEUP' })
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

  const addGoal = useCallback(
    (
      side: 'A' | 'B',
      playerId: string | null,
      ownGoal = false,
      assistPlayerId?: string | null,
    ) => {
      dispatch({ type: 'ADD_GOAL', side, playerId, ownGoal, assistPlayerId })
    },
    [],
  )

  const updateGoal = useCallback(
    (
      id: string,
      playerId: string | null,
      ownGoal = false,
      assistPlayerId?: string | null,
    ) => {
      dispatch({ type: 'UPDATE_GOAL', id, playerId, ownGoal, assistPlayerId })
    },
    [],
  )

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

  const resetMonthlyRanking = useCallback((monthKey?: string) => {
    dispatch({ type: 'RESET_MONTHLY_RANKING', monthKey })
  }, [])

  const hydrate = useCallback((payload: import('../lib/storage').PersistedRachaState) => {
    dispatch({ type: 'HYDRATE', payload })
  }, [])

  /** Forget this device's copy of the racha (leaving it or switching accounts). */
  const clearLocal = useCallback(() => {
    dispatch({ type: 'CLEAR_LOCAL' })
  }, [])

  const dismissMessage = useCallback(() => {
    dispatch({ type: 'DISMISS_MESSAGE' })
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
      matchSwaps: state.matchSwaps,
      clock: state.clock,
      goals: state.goals,
      scorers: state.scorers,
      monthlyScorers: state.monthlyScorers,
      roster: state.roster,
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
      state.matchSwaps,
      state.clock,
      state.goals,
      state.scorers,
      state.monthlyScorers,
      state.roster,
    ],
  )

  return {
    ...state,
    snapshot,
    addPlayer,
    removePlayer,
    removeFromRoster,
    reorderPlayers,
    reorderQueuePlayers,
    swapPlayers: swapPlayersOnField,
    leaveFromField: leaveRachaFromField,
    fillFieldSlot: fillShortTeam,
    undoLineup,
    setPlayersPerTeam,
    setMatchDuration,
    drawTeams,
    startMatch,
    declareWinner,
    declareDraw,
    addGoal,
    updateGoal,
    removeGoal,
    pauseClock,
    resumeClock,
    resetClock,
    adjustClock,
    resetMatch,
    fullReset,
    resetMonthlyRanking,
    hydrate,
    clearLocal,
    dismissMessage,
    canDraw: canDrawTeams(state.players.length, state.playersPerTeam),
    drawn: state.phase === 'ready' || state.phase === 'playing',
  }
}
