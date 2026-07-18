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

export function teamLabel(index: number): string {
  return TEAM_LABELS[index] ?? `Time ${index + 1}`
}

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
      name: teamLabel(teams.length),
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

export function nextTeamName(existingTeams: Team[]): string {
  return teamLabel(existingTeams.length)
}

/** Put a late joiner into the first incomplete queue team, or open a new one. */
export function assignToQueue(
  queue: Team[],
  allTeams: Team[],
  playerId: string,
  playersPerTeam: number,
): { queue: Team[]; teams: Team[]; targetName: string; created: boolean } {
  const nextQueue = queue.map((team) => ({ ...team, playerIds: [...team.playerIds] }))
  const openIndex = nextQueue.findIndex((team) => team.playerIds.length < playersPerTeam)

  if (openIndex >= 0) {
    nextQueue[openIndex].playerIds.push(playerId)
    const target = nextQueue[openIndex]
    return {
      queue: nextQueue,
      teams: allTeams.map((team) =>
        team.id === target.id ? { ...team, playerIds: [...target.playerIds] } : team,
      ),
      targetName: target.name,
      created: false,
    }
  }

  const newTeam: Team = {
    id: createId(),
    name: nextTeamName(allTeams),
    playerIds: [playerId],
  }

  return {
    queue: [...nextQueue, newTeam],
    teams: [...allTeams, newTeam],
    targetName: newTeam.name,
    created: true,
  }
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export const DEFAULT_MATCH_MINUTES = 7
export const MIN_MATCH_MINUTES = 1
export const MAX_MATCH_MINUTES = 30
