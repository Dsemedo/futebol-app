import { useReducer, useCallback, useEffect } from 'react'
import type {
  FieldEnterMode,
  FieldExitDestination,
  FieldLoan,
  HistoryEntry,
  Match,
  PeladaPhase,
  Player,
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
  withCaptainName,
  type RoundResolution,
} from '../lib/pelada'
import { clearPeladaState, loadPeladaState, savePeladaState } from '../lib/storage'

type State = {
  players: Player[]
  playersPerTeam: number
  matchDurationMinutes: number
  teams: Team[]
  match: Match | null
  queue: Team[]
  phase: PeladaPhase
  history: HistoryEntry[]
  lastMessage: string | null
  roundId: string | null
  entrySeq: number
  /** Prefer filling this side after a mid-game removal. */
  openFieldSide: 'A' | 'B' | null
  loans: FieldLoan[]
}

type Action =
  | { type: 'ADD_PLAYER'; name: string }
  | { type: 'REMOVE_PLAYER'; id: string }
  | { type: 'REMOVE_FIELD_PLAYER'; id: string; destination: FieldExitDestination }
  | { type: 'ENTER_FIELD_SLOT'; id: string; mode: FieldEnterMode }
  | { type: 'SET_PLAYERS_PER_TEAM'; value: number }
  | { type: 'SET_MATCH_DURATION'; minutes: number }
  | { type: 'DRAW_TEAMS' }
  | { type: 'START_MATCH' }
  | { type: 'DECLARE_WINNER'; side: 'A' | 'B' }
  | { type: 'DECLARE_DRAW'; nextFirst: 'A' | 'B' }
  | { type: 'RESET_MATCH' }
  | { type: 'FULL_RESET' }
  | { type: 'HYDRATE'; payload: import('../lib/storage').PersistedPeladaState }

const emptyState: State = {
  players: [],
  playersPerTeam: 5,
  matchDurationMinutes: DEFAULT_MATCH_MINUTES,
  teams: [],
  match: null,
  queue: [],
  phase: 'setup',
  history: [],
  lastMessage: null,
  roundId: null,
  entrySeq: 0,
  openFieldSide: null,
  loans: [],
}

function createInitialState(): State {
  const saved = loadPeladaState()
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
    // Fresh clock round after reload; names/teams/queue stay.
    roundId: restoredPlaying ? createId() : null,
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

function pushHistory(
  state: State,
  history: RoundResolution['history'],
  nextName: string | null,
): HistoryEntry[] {
  return [
    {
      id: createId(),
      winnerName: history.winnerName,
      loserName: history.loserName,
      nextName,
      isDraw: history.isDraw,
      at: Date.now(),
    },
    ...state.history,
  ].slice(0, 12)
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
    return {
      ...state,
      queue: result.queue.map((team) => withCaptainName(team, state.players)),
      teams: syncTeams(state.match, result.queue, state.teams, state.players),
      roundId: null,
      history: pushHistory(state, resolution.history, null),
      lastMessage: resolution.emptyMessage,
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
    roundId: createId(),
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
      roundId: createId(),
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
      roundId: null,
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
    roundId: createId(),
    history: pushHistory(state, resolution.history, incoming.name),
    lastMessage: resolution.message(incoming.name),
  }
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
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
          roundId: null,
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
      return {
        ...state,
        players: result.players,
        match,
        queue,
        teams: syncTeams(match, queue, result.teams, result.players),
        loans: result.loans,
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
        roundId: null,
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
      return {
        ...state,
        matchDurationMinutes: minutes,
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
          lastMessage: 'O sorteio só acontece no começo do racha.',
        }
      }
      const needed = state.playersPerTeam * 2
      if (!canDrawTeams(state.players.length, state.playersPerTeam)) {
        return {
          ...state,
          lastMessage: `Precisa dos primeiros ${needed} da lista para sortear 2 times de ${state.playersPerTeam}.`,
        }
      }
      const formed = formTeams(state.players, state.playersPerTeam)
      const sideA = withCaptainName(enterField(formed[0], 1), state.players)
      const sideB = withCaptainName(enterField(formed[1], 2), state.players)
      const queue = formed.slice(2).map((team) => withCaptainName(team, state.players))
      const match = { sideA, sideB }
      const waiting = state.players.length - needed
      return {
        ...state,
        teams: syncTeams(match, queue, formed, state.players),
        match,
        queue,
        phase: 'ready',
        roundId: null,
        entrySeq: 2,
        openFieldSide: null,
        loans: [],
        lastMessage:
          waiting > 0
            ? `Sorteio entre os primeiros ${needed}. ${waiting} já na fila por ordem de chegada.`
            : `Sorteio entre os primeiros ${needed} da lista.`,
      }
    }

    case 'START_MATCH': {
      if (!state.match) return state
      return {
        ...state,
        phase: 'playing',
        roundId: createId(),
        openFieldSide: null,
        loans: [],
        lastMessage:
          'Jogo rolando! No empate, você escolhe qual time fica como próximo na fila.',
      }
    }

    case 'DECLARE_WINNER': {
      if (!state.match || state.phase !== 'playing') return state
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
      return { ...applyRotation(base, resolveWin(winner, loser)), openFieldSide: null, loans: [] }
    }

    case 'DECLARE_DRAW': {
      if (!state.match || state.phase !== 'playing') return state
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
      return {
        ...applyRotation(
          base,
          resolveDraw(base.match!.sideA, base.match!.sideB, action.nextFirst),
        ),
        openFieldSide: null,
        loans: [],
      }
    }

    case 'RESET_MATCH': {
      return {
        ...state,
        teams: [],
        match: null,
        queue: [],
        phase: 'setup',
        roundId: null,
        entrySeq: 0,
        openFieldSide: null,
        loans: [],
        lastMessage: 'Times limpos. Pode sortear de novo.',
      }
    }

    case 'FULL_RESET': {
      clearPeladaState()
      return {
        ...emptyState,
        playersPerTeam: state.playersPerTeam,
        matchDurationMinutes: state.matchDurationMinutes,
        lastMessage: 'Tudo zerado. Nomes e times limpos.',
      }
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
        roundId: playing
          ? matchChanged
            ? createId()
            : state.roundId || createId()
          : null,
        lastMessage,
      }
    }

    default:
      return state
  }
}

export function usePelada() {
  const [state, dispatch] = useReducer(reducer, undefined, createInitialState)

  useEffect(() => {
    savePeladaState({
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
  ])

  const addPlayer = useCallback((name: string) => {
    dispatch({ type: 'ADD_PLAYER', name })
  }, [])

  const removePlayer = useCallback((id: string) => {
    dispatch({ type: 'REMOVE_PLAYER', id })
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

  const drawTeams = useCallback(() => {
    dispatch({ type: 'DRAW_TEAMS' })
  }, [])

  const startMatch = useCallback(() => {
    dispatch({ type: 'START_MATCH' })
  }, [])

  const declareWinner = useCallback((side: 'A' | 'B') => {
    dispatch({ type: 'DECLARE_WINNER', side })
  }, [])

  const declareDraw = useCallback((nextFirst: 'A' | 'B') => {
    dispatch({ type: 'DECLARE_DRAW', nextFirst })
  }, [])

  const resetMatch = useCallback(() => {
    dispatch({ type: 'RESET_MATCH' })
  }, [])

  const fullReset = useCallback(() => {
    dispatch({ type: 'FULL_RESET' })
  }, [])

  const hydrate = useCallback((payload: import('../lib/storage').PersistedPeladaState) => {
    dispatch({ type: 'HYDRATE', payload })
  }, [])

  const snapshot = {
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
  }

  return {
    ...state,
    snapshot,
    addPlayer,
    removePlayer,
    removeFieldPlayer,
    enterFieldSlot: enterFieldSlotPlayer,
    setPlayersPerTeam,
    setMatchDuration,
    drawTeams,
    startMatch,
    declareWinner,
    declareDraw,
    resetMatch,
    fullReset,
    hydrate,
    canDraw: canDrawTeams(state.players.length, state.playersPerTeam),
    drawn: state.phase === 'ready' || state.phase === 'playing',
  }
}
