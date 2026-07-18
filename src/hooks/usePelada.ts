import { useReducer, useCallback } from 'react'
import type { HistoryEntry, Match, PeladaPhase, Player, Team } from '../types'
import { canDrawTeams, createId, formTeams } from '../lib/pelada'

type State = {
  players: Player[]
  playersPerTeam: number
  teams: Team[]
  match: Match | null
  queue: Team[]
  phase: PeladaPhase
  history: HistoryEntry[]
  lastMessage: string | null
}

type Action =
  | { type: 'ADD_PLAYER'; name: string }
  | { type: 'REMOVE_PLAYER'; id: string }
  | { type: 'SET_PLAYERS_PER_TEAM'; value: number }
  | { type: 'DRAW_TEAMS' }
  | { type: 'START_MATCH' }
  | { type: 'DECLARE_WINNER'; side: 'A' | 'B' }
  | { type: 'RESET_MATCH' }
  | { type: 'FULL_RESET' }

const initialState: State = {
  players: [],
  playersPerTeam: 5,
  teams: [],
  match: null,
  queue: [],
  phase: 'setup',
  history: [],
  lastMessage: null,
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'ADD_PLAYER': {
      const name = action.name.trim()
      if (!name) return state
      if (state.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
        return { ...state, lastMessage: 'Esse nome já está na lista.' }
      }
      return {
        ...state,
        players: [...state.players, { id: createId(), name }],
        lastMessage: null,
        phase: state.phase === 'playing' ? state.phase : 'setup',
        teams: state.phase === 'playing' ? state.teams : [],
        match: state.phase === 'playing' ? state.match : null,
        queue: state.phase === 'playing' ? state.queue : [],
      }
    }

    case 'REMOVE_PLAYER': {
      if (state.phase === 'playing') {
        return { ...state, lastMessage: 'Não dá pra remover jogador no meio do jogo.' }
      }
      return {
        ...state,
        players: state.players.filter((p) => p.id !== action.id),
        teams: [],
        match: null,
        queue: [],
        phase: 'setup',
        lastMessage: null,
      }
    }

    case 'SET_PLAYERS_PER_TEAM': {
      if (state.phase === 'playing') return state
      const value = Math.min(11, Math.max(1, action.value))
      return {
        ...state,
        playersPerTeam: value,
        teams: [],
        match: null,
        queue: [],
        phase: 'setup',
        lastMessage: null,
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
        lastMessage: `${teams.length} times sorteados. Pronto pra começar!`,
      }
    }

    case 'START_MATCH': {
      if (!state.match) return state
      return {
        ...state,
        phase: 'playing',
        lastMessage: 'Jogo rolando! Quem ganhar fica; o próximo sobe.',
      }
    }

    case 'DECLARE_WINNER': {
      if (!state.match || state.phase !== 'playing') return state

      const winner = action.side === 'A' ? state.match.sideA : state.match.sideB
      const loser = action.side === 'A' ? state.match.sideB : state.match.sideA
      const [next, ...rest] = state.queue

      if (!next) {
        return {
          ...state,
          history: [
            {
              id: createId(),
              winnerName: winner.name,
              loserName: loser.name,
              nextName: null,
              at: Date.now(),
            },
            ...state.history,
          ].slice(0, 12),
          lastMessage: `${winner.name} venceu! Não há próximo time na fila — sorteie de novo ou adicione jogadores.`,
        }
      }

      const newMatch: Match = {
        sideA: winner,
        sideB: next,
      }

      return {
        ...state,
        match: newMatch,
        queue: [...rest, loser],
        history: [
          {
            id: createId(),
            winnerName: winner.name,
            loserName: loser.name,
            nextName: next.name,
            at: Date.now(),
          },
          ...state.history,
        ].slice(0, 12),
        lastMessage: `${winner.name} ficou! ${loser.name} saiu · ${next.name} subiu.`,
      }
    }

    case 'RESET_MATCH': {
      return {
        ...state,
        teams: [],
        match: null,
        queue: [],
        phase: 'setup',
        lastMessage: 'Times limpos. Pode sortear de novo.',
      }
    }

    case 'FULL_RESET': {
      return { ...initialState, playersPerTeam: state.playersPerTeam }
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

  const drawTeams = useCallback(() => {
    dispatch({ type: 'DRAW_TEAMS' })
  }, [])

  const startMatch = useCallback(() => {
    dispatch({ type: 'START_MATCH' })
  }, [])

  const declareWinner = useCallback((side: 'A' | 'B') => {
    dispatch({ type: 'DECLARE_WINNER', side })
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
    drawTeams,
    startMatch,
    declareWinner,
    resetMatch,
    fullReset,
    canDraw: canDrawTeams(state.players.length, state.playersPerTeam),
  }
}
