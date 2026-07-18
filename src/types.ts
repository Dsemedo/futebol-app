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

export type HistoryEntry = {
  id: string
  winnerName: string
  loserName: string
  nextName: string | null
  at: number
  isDraw?: boolean
}

export type DepartingPlacement = 'end' | 'front'

/** Temporary sub: on the field now, but still belongs to a queue team. */
export type FieldLoan = {
  playerId: string
  homeTeamId: string
}

export type FieldExitDestination = 'queue' | 'leave'
export type FieldEnterMode = 'transfer' | 'loan'
