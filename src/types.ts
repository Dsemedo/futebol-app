export type Player = {
  id: string
  name: string
}

export type Team = {
  id: string
  name: string
  playerIds: string[]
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
