export type Player = {
  id: string
  name: string
}

export type Team = {
  id: string
  name: string
  playerIds: string[]
  /** Wins in the current stint on the field. */
  consecutiveWins: number
  /** Games finished in the current stint (wins/draws/losses). */
  stintGames: number
  /** Entry order on the field; higher means came in more recently. 0 = in queue. */
  fieldEnteredAt: number
}

export type Match = {
  sideA: Team
  sideB: Team
}

export type RachaPhase = 'setup' | 'ready' | 'playing'

export type HistoryTeamSnapshot = {
  name: string
  players: string[]
}

export type HistoryEntry = {
  id: string
  winnerName: string
  loserName: string
  nextName: string | null
  at: number
  isDraw?: boolean
  /** Winning side roster (wins only). */
  winnerTeam?: HistoryTeamSnapshot
  /** Losing side roster (wins only). */
  loserTeam?: HistoryTeamSnapshot
  /** Both sides that left the field on a draw. */
  drawTeams?: HistoryTeamSnapshot[]
  /**
   * Final score when it was recorded, ordered like the names above:
   * [winner, loser] on wins, [drawTeams[0], drawTeams[1]] on draws.
   */
  score?: [number, number]
  /** Scorer labels per side, same order as `score` (e.g. "Beto (2)", "Contra"). */
  scorers?: [string[], string[]]
}

/** One goal of the match on the field. `side` is the team credited with it. */
export type MatchGoal = {
  id: string
  side: 'A' | 'B'
  /** Null when the scorer is unknown or it was an own goal. */
  playerId: string | null
  /** Optional teammate who gave the assist (ignored on own goals). */
  assistPlayerId?: string | null
  ownGoal?: boolean
  /** Match time when it was scored (seconds since kickoff). */
  elapsedSeconds?: number
}

/** Goals and assists per player for the night (cleared by "Zerar racha"). */
export type ScorerTally = {
  playerId: string
  name: string
  goals: number
  assists?: number
}

/** Monthly accumulated rankings keyed by "YYYY-MM" (preserved across "Zerar racha"). */
export type MonthlyTally = Record<string, ScorerTally[]>

export type DepartingPlacement = 'end' | 'front'

/** Legacy temporary sub, still read from older saved rachas. */
export type FieldLoan = {
  playerId: string
  homeTeamId: string
}

/** Where a player stood before a "só nesta partida" swap. */
export type LineupSlot = { side: 'A' | 'B'; index: number } | { teamId: string; index: number }

/** A swap that is undone when the result of the current match is marked. */
export type MatchSwap = {
  outId: string
  inId: string
  outHome: LineupSlot
  inHome: LineupSlot
}

/**
 * Match clock anchored to wall-clock time so it keeps "running" even if the
 * tab is closed: while running we store the end timestamp, not a countdown.
 */
export type MatchClock =
  | { status: 'running'; endAt: number }
  | { status: 'paused'; remainingSeconds: number }
