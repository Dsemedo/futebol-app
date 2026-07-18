import { useReducer, useCallback } from 'react'
import type { HistoryEntry, Match, PeladaPhase, Player, Team } from '../types'
import {
  DEFAULT_MATCH_MINUTES,
  MAX_MATCH_MINUTES,
  MIN_MATCH_MINUTES,
  assignToQueue,
  canDrawTeams,
  createId,
  formTeams,
  takeNextChallenger,
} from '../lib/pelada'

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
  /** Bumps when a new timed round begins so the clock can reset. */
  roundId: string | null
}

type Action =
  | { type: 'ADD_PLAYER'; name: string }
  | { type: 'REMOVE_PLAYER'; id: string }
  | { type: 'SET_PLAYERS_PER_TEAM'; value: number }
  | { type: 'SET_MATCH_DURATION'; minutes: number }
  | { type: 'DRAW_TEAMS' }
  | { type: 'START_MATCH' }
  | { type: 'DECLARE_WINNER'; side: 'A' | 'B' }
  | { type: 'DECLARE_DRAW' }
  | { type: 'RESET_MATCH' }
  | { type: 'FULL_RESET' }

const initialState: State = {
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
}

function fieldPlayerIds(match: Match | null): Set<string> {
  if (!match) return new Set()
  return new Set([...match.sideA.playerIds, ...match.sideB.playerIds])
}

function syncTeams(match: Match, queue: Team[], previous: Team[]): Team[] {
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
    next.push(byId.get(team.id) ?? team)
  }
  return next
}

function advanceMatch(
  state: State,
  staying: Team,
  departing: Team,
  historyEntry: Omit<HistoryEntry, 'id' | 'at' | 'nextName'> & { nextName?: string | null },
  emptyMessage: string,
  successMessage: (nextName: string) => string,
): State {
  const promoted = takeNextChallenger(
    state.queue,
    departing,
    state.playersPerTeam,
    state.teams.length,
  )

  if (!promoted.next) {
    return {
      ...state,
      history: [
        {
          id: createId(),
          winnerName: historyEntry.winnerName,
          loserName: historyEntry.loserName,
          nextName: null,
          isDraw: historyEntry.isDraw,
          at: Date.now(),
        },
        ...state.history,
      ].slice(0, 12),
      roundId: null,
      lastMessage: emptyMessage,
    }
  }

  const match: Match = { sideA: staying, sideB: promoted.next }
  const queue = promoted.queue

  return {
    ...state,
    match,
    queue,
    teams: syncTeams(match, queue, state.teams),
    roundId: createId(),
    history: [
      {
        id: createId(),
        winnerName: historyEntry.winnerName,
        loserName: historyEntry.loserName,
        nextName: promoted.next.name,
        isDraw: historyEntry.isDraw,
        at: Date.now(),
      },
      ...state.history,
    ].slice(0, 12),
    lastMessage: successMessage(promoted.next.name),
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

      // Never touch roundId / phase / match clock when someone joins mid-game.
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
          lastMessage: 'Não dá pra remover quem já está em campo.',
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
          lastMessage: null,
        }
      }

      const players = state.players.filter((p) => p.id !== action.id)
      const strip = (team: Team): Team => ({
        ...team,
        playerIds: team.playerIds.filter((id) => id !== action.id),
      })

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
      if (!canDrawTeams(state.players.length, state.playersPerTeam)) {
        return {
          ...state,
          lastMessage: `Precisa de pelo menos ${state.playersPerTeam * 2} jogadores para formar 2 times.`,
        }
      }
      const teams = formTeams(state.players, state.playersPerTeam)
      const [sideA, sideB, ...queue] = teams
      return {
        ...state,
        teams,
        match: { sideA, sideB },
        queue,
        phase: 'ready',
        roundId: null,
        lastMessage: `${teams.length} times sorteados. Quem chegar depois entra na fila.`,
      }
    }

    case 'START_MATCH': {
      if (!state.match) return state
      return {
        ...state,
        phase: 'playing',
        roundId: createId(),
        lastMessage: 'Jogo rolando! Cronômetro ligado — quem ganhar fica.',
      }
    }

    case 'DECLARE_WINNER': {
      if (!state.match || state.phase !== 'playing') return state

      const winner = action.side === 'A' ? state.match.sideA : state.match.sideB
      const loser = action.side === 'A' ? state.match.sideB : state.match.sideA

      return advanceMatch(
        state,
        winner,
        loser,
        { winnerName: winner.name, loserName: loser.name },
        `${winner.name} venceu! Sem próximo na fila — adiciona jogadores ou sorteia de novo.`,
        (nextName) =>
          `${winner.name} ficou! ${loser.name} saiu · ${nextName} subiu. Cronômetro reiniciado.`,
      )
    }

    case 'DECLARE_DRAW': {
      if (!state.match || state.phase !== 'playing') return state

      // On a draw, Team A leaves first; Team B stays; next challenger comes up.
      const leaving = state.match.sideA
      const staying = state.match.sideB

      return advanceMatch(
        state,
        staying,
        leaving,
        {
          winnerName: 'Empate',
          loserName: `${leaving.name} / ${staying.name}`,
          isDraw: true,
        },
        `Empate! ${leaving.name} sairia primeiro, mas não há time completo/formado na fila.`,
        (nextName) =>
          `Empate! ${leaving.name} saiu primeiro · ${staying.name} ficou · ${nextName} subiu.`,
      )
    }

    case 'RESET_MATCH': {
      return {
        ...state,
        teams: [],
        match: null,
        queue: [],
        phase: 'setup',
        roundId: null,
        lastMessage: 'Times limpos. Pode sortear de novo.',
      }
    }

    case 'FULL_RESET': {
      return {
        ...initialState,
        playersPerTeam: state.playersPerTeam,
        matchDurationMinutes: state.matchDurationMinutes,
      }
    }

    default:
      return state
  }
}

export function usePelada() {
  const [state, dispatch] = useReducer(reducer, initialState)

  const addPlayer = useCallback((name: string) => {
    dispatch({ type: 'ADD_PLAYER', name })
  }, [])

  const removePlayer = useCallback((id: string) => {
    dispatch({ type: 'REMOVE_PLAYER', id })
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

  const declareDraw = useCallback(() => {
    dispatch({ type: 'DECLARE_DRAW' })
  }, [])

  const resetMatch = useCallback(() => {
    dispatch({ type: 'RESET_MATCH' })
  }, [])

  const fullReset = useCallback(() => {
    dispatch({ type: 'FULL_RESET' })
  }, [])

  return {
    ...state,
    addPlayer,
    removePlayer,
    setPlayersPerTeam,
    setMatchDuration,
    drawTeams,
    startMatch,
    declareWinner,
    declareDraw,
    resetMatch,
    fullReset,
    canDraw: canDrawTeams(state.players.length, state.playersPerTeam),
    drawn: state.phase === 'ready' || state.phase === 'playing',
  }
}
