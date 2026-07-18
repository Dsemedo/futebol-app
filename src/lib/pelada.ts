import type { Player, Team } from '../types'

export function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function shuffle<T>(items: T[]): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

const TEAM_LABELS = [
  'Time A',
  'Time B',
  'Time C',
  'Time D',
  'Time E',
  'Time F',
  'Time G',
  'Time H',
  'Time I',
  'Time J',
  'Time K',
  'Time L',
]

export function formTeams(players: Player[], playersPerTeam: number): Team[] {
  if (playersPerTeam < 1) {
    throw new Error('Jogadores por time deve ser pelo menos 1.')
  }

  const shuffled = shuffle(players)
  const teams: Team[] = []

  for (let i = 0; i < shuffled.length; i += playersPerTeam) {
    const chunk = shuffled.slice(i, i + playersPerTeam)
    if (chunk.length === 0) break
    teams.push({
      id: createId(),
      name: TEAM_LABELS[teams.length] ?? `Time ${teams.length + 1}`,
      playerIds: chunk.map((player) => player.id),
    })
  }

  return teams
}

export function playerNames(players: Player[], playerIds: string[]): string[] {
  const byId = new Map(players.map((player) => [player.id, player.name]))
  return playerIds.map((id) => byId.get(id) ?? '?')
}

export function canDrawTeams(playerCount: number, playersPerTeam: number): boolean {
  return playerCount >= playersPerTeam * 2
}
