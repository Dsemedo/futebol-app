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

export type PeladaPhase = 'setup' | 'ready' | 'playing'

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
}

export type DepartingPlacement = 'end' | 'front'

/** Temporary sub: on the field now, but still belongs to a queue team. */
export type FieldLoan = {
  playerId: string
  homeTeamId: string
}

export type FieldExitDestination = 'queue' | 'leave'
export type FieldEnterMode = 'transfer' | 'loan'

/**
 * Match clock anchored to wall-clock time so it keeps "running" even if the
 * tab is closed: while running we store the end timestamp, not a countdown.
 */
export type MatchClock =
  | { status: 'running'; endAt: number }
  | { status: 'paused'; remainingSeconds: number }
