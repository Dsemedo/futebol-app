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
import { DEFAULT_MATCH_MINUTES } from './racha'
import { normalizeGoals, normalizeMonthlyTally, normalizeTally } from './goals'
import { normalizeMatchSwaps } from './lineup'
import { normalizeRoster } from './roster'

const STORAGE_KEY = 'meu-racha-state-v1'
const LEGACY_STORAGE_KEY = 'pelada-state-v1'

export type PersistedRachaState = {
  players: Player[]
  playersPerTeam: number
  matchDurationMinutes: number
  teams: Team[]
  match: Match | null
  queue: Team[]
  phase: RachaPhase
  history: HistoryEntry[]
  entrySeq: number
  loans?: FieldLoan[]
  /** "Só nesta partida" swaps of the match on the field. */
  matchSwaps?: MatchSwap[]
  clock?: MatchClock | null
  /** Goals of the match on the field right now. */
  goals?: MatchGoal[]
  /** Night top scorers. */
  scorers?: ScorerTally[]
  /** Monthly rankings keyed by "YYYY-MM". */
  monthlyScorers?: MonthlyTally
  /** Saved player names across weeks for 1-tap autocomplete. */
  roster?: string[]
}

function normalizeClock(value: unknown): MatchClock | null {
  if (!value || typeof value !== 'object') return null
  const clock = value as MatchClock
  if (clock.status === 'running' && typeof clock.endAt === 'number') {
    return { status: 'running', endAt: clock.endAt }
  }
  if (clock.status === 'paused' && typeof clock.remainingSeconds === 'number') {
    return { status: 'paused', remainingSeconds: Math.max(0, clock.remainingSeconds) }
  }
  return null
}

function isTeam(value: unknown): value is Team {
  if (!value || typeof value !== 'object') return false
  const team = value as Team
  return (
    typeof team.id === 'string' &&
    typeof team.name === 'string' &&
    Array.isArray(team.playerIds) &&
    typeof team.consecutiveWins === 'number' &&
    typeof team.stintGames === 'number' &&
    typeof team.fieldEnteredAt === 'number'
  )
}

function isPlayer(value: unknown): value is Player {
  if (!value || typeof value !== 'object') return false
  const player = value as Player
  return typeof player.id === 'string' && typeof player.name === 'string'
}

function normalizeTeam(team: Team): Team {
  return {
    id: team.id,
    name: team.name,
    playerIds: team.playerIds.filter((id) => typeof id === 'string'),
    consecutiveWins: team.consecutiveWins ?? 0,
    stintGames: team.stintGames ?? 0,
    fieldEnteredAt: team.fieldEnteredAt ?? 0,
  }
}

function readStoredRaw(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY)
  } catch {
    return null
  }
}

export function loadRachaState(): PersistedRachaState | null {
  try {
    const raw = readStoredRaw()
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PersistedRachaState>
    if (!Array.isArray(parsed.players) || !parsed.players.every(isPlayer)) {
      return null
    }

    const phase =
      parsed.phase === 'setup' || parsed.phase === 'ready' || parsed.phase === 'playing'
        ? parsed.phase
        : 'setup'

    const match =
      parsed.match &&
      isTeam(parsed.match.sideA) &&
      isTeam(parsed.match.sideB)
        ? {
            sideA: normalizeTeam(parsed.match.sideA),
            sideB: normalizeTeam(parsed.match.sideB),
          }
        : null

    return {
      players: parsed.players,
      playersPerTeam:
        typeof parsed.playersPerTeam === 'number' && parsed.playersPerTeam >= 1
          ? parsed.playersPerTeam
          : 5,
      matchDurationMinutes:
        typeof parsed.matchDurationMinutes === 'number'
          ? parsed.matchDurationMinutes
          : DEFAULT_MATCH_MINUTES,
      teams: Array.isArray(parsed.teams)
        ? parsed.teams.filter(isTeam).map(normalizeTeam)
        : [],
      match: phase === 'setup' ? null : match,
      queue: Array.isArray(parsed.queue)
        ? parsed.queue.filter(isTeam).map(normalizeTeam)
        : [],
      phase: match || phase === 'setup' ? phase : 'setup',
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 12) : [],
      entrySeq: typeof parsed.entrySeq === 'number' ? parsed.entrySeq : 0,
      loans: Array.isArray(parsed.loans)
        ? parsed.loans.filter(
            (loan): loan is FieldLoan =>
              Boolean(
                loan &&
                  typeof loan === 'object' &&
                  typeof (loan as FieldLoan).playerId === 'string' &&
                  typeof (loan as FieldLoan).homeTeamId === 'string',
              ),
          )
        : [],
      matchSwaps: normalizeMatchSwaps(parsed.matchSwaps),
      clock: normalizeClock(parsed.clock),
      goals: match && phase === 'playing' ? normalizeGoals(parsed.goals) : [],
      scorers: normalizeTally(parsed.scorers),
      monthlyScorers: normalizeMonthlyTally(parsed.monthlyScorers),
      roster: normalizeRoster(parsed.roster),
    }
  } catch {
    return null
  }
}

export function saveRachaState(state: PersistedRachaState): void {
  try {
    const payload: PersistedRachaState = {
      players: state.players,
      playersPerTeam: state.playersPerTeam,
      matchDurationMinutes: state.matchDurationMinutes,
      teams: state.teams,
      match: state.match,
      queue: state.queue,
      phase: state.phase,
      history: state.history,
      entrySeq: state.entrySeq,
      loans: state.loans ?? [],
      matchSwaps: state.matchSwaps ?? [],
      clock: state.clock ?? null,
      goals: state.goals ?? [],
      scorers: state.scorers ?? [],
      monthlyScorers: state.monthlyScorers ?? {},
      roster: state.roster ?? [],
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
    localStorage.removeItem(LEGACY_STORAGE_KEY)
  } catch {
    // Ignore quota / private mode failures.
  }
}

export function clearRachaState(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
    localStorage.removeItem(LEGACY_STORAGE_KEY)
  } catch {
    // Ignore.
  }
}
