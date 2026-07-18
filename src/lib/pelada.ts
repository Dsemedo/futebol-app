import type { DepartingPlacement, Player, Team } from '../types'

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

export function queueTeam(
  id: string,
  name: string,
  playerIds: string[],
): Team {
  return {
    id,
    name,
    playerIds,
    consecutiveWins: 0,
    stintGames: 0,
    fieldEnteredAt: 0,
  }
}

export function enterField(team: Team, fieldEnteredAt: number): Team {
  return {
    ...team,
    consecutiveWins: 0,
    stintGames: 0,
    fieldEnteredAt,
  }
}

export function toQueue(team: Team): Team {
  return {
    ...team,
    consecutiveWins: 0,
    stintGames: 0,
    fieldEnteredAt: 0,
  }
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
    teams.push(
      queueTeam(
        createId(),
        teamLabel(teams.length),
        chunk.map((player) => player.id),
      ),
    )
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

  const newTeam = queueTeam(createId(), nextTeamName(allTeams), [playerId])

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

export function isCompleteTeam(team: Team, playersPerTeam: number): boolean {
  return team.playerIds.length >= playersPerTeam
}

function chunkPlayers(playerIds: string[], playersPerTeam: number, nameOffset: number): Team[] {
  const teams: Team[] = []
  for (let i = 0; i < playerIds.length; i += playersPerTeam) {
    teams.push(
      queueTeam(
        createId(),
        teamLabel(nameOffset + teams.length),
        playerIds.slice(i, i + playersPerTeam),
      ),
    )
  }
  return teams
}

function placeDeparting(
  rest: Team[],
  departing: Team,
  placement: DepartingPlacement,
): Team[] {
  return placement === 'front' ? [departing, ...rest] : [...rest, departing]
}

/**
 * Pick who comes onto the field next.
 * - Complete team at the front of the queue → that team goes up.
 * - Otherwise: outside (incomplete) players + the next team in line
 *   (or the departing team if nobody else is waiting) form the challenger.
 */
export function takeNextChallenger(
  queue: Team[],
  departing: Team,
  playersPerTeam: number,
  teamCount: number,
  departingPlacement: DepartingPlacement = 'end',
): { next: Team | null; queue: Team[]; usedDeparting: boolean } {
  if (queue.length === 0) {
    return { next: null, queue: [], usedDeparting: false }
  }

  if (isCompleteTeam(queue[0], playersPerTeam)) {
    const [next, ...rest] = queue
    return {
      next,
      queue: placeDeparting(rest, departing, departingPlacement),
      usedDeparting: false,
    }
  }

  const firstCompleteIdx = queue.findIndex((team) => isCompleteTeam(team, playersPerTeam))
  const outsideEnd = firstCompleteIdx === -1 ? queue.length : firstCompleteIdx
  const outsideTeams = queue.slice(0, outsideEnd)
  const afterOutside = queue.slice(outsideEnd)
  const outsidePlayers = outsideTeams.flatMap((team) => team.playerIds)

  let pool = [...outsidePlayers]
  let usedDeparting = false
  let remainingAfter = afterOutside

  if (afterOutside.length > 0) {
    const [nextTeam, ...rest] = afterOutside
    pool = [...pool, ...nextTeam.playerIds]
    remainingAfter = rest
  } else {
    pool = [...pool, ...departing.playerIds]
    usedDeparting = true
  }

  if (pool.length === 0) {
    return {
      next: null,
      queue: placeDeparting([...queue], departing, departingPlacement),
      usedDeparting: false,
    }
  }

  const nextIds = pool.slice(0, playersPerTeam)
  const leftoverIds = pool.slice(playersPerTeam)
  const next = queueTeam(
    createId(),
    outsideTeams[0]?.name ?? teamLabel(teamCount),
    nextIds,
  )

  const leftoverTeams = chunkPlayers(leftoverIds, playersPerTeam, teamCount + 1)
  const rest = [...leftoverTeams, ...remainingAfter]

  return {
    next,
    queue: usedDeparting ? rest : placeDeparting(rest, departing, departingPlacement),
    usedDeparting,
  }
}

/**
 * On a draw, the team that played less this stint leaves.
 * If equal, the one that came in more recently leaves.
 * A team on its "third game" (2 wins already) always leaves to the end.
 */
export function pickDrawLeaving(
  sideA: Team,
  sideB: Team,
): { leaving: Team; staying: Team; reason: 'third-game' | 'played-less' | 'came-in-later' } {
  const aThird = sideA.consecutiveWins >= 2
  const bThird = sideB.consecutiveWins >= 2

  if (aThird && !bThird) {
    return { leaving: sideA, staying: sideB, reason: 'third-game' }
  }
  if (bThird && !aThird) {
    return { leaving: sideB, staying: sideA, reason: 'third-game' }
  }

  if (sideA.stintGames !== sideB.stintGames) {
    if (sideA.stintGames < sideB.stintGames) {
      return { leaving: sideA, staying: sideB, reason: 'played-less' }
    }
    return { leaving: sideB, staying: sideA, reason: 'played-less' }
  }

  if (sideA.fieldEnteredAt !== sideB.fieldEnteredAt) {
    if (sideA.fieldEnteredAt > sideB.fieldEnteredAt) {
      return { leaving: sideA, staying: sideB, reason: 'came-in-later' }
    }
    return { leaving: sideB, staying: sideA, reason: 'came-in-later' }
  }

  // Fallback: challenger side (B) leaves.
  return { leaving: sideB, staying: sideA, reason: 'came-in-later' }
}

export type RoundResolution = {
  kind: 'rotate'
  staying: Team
  departing: Team
  departingPlacement: DepartingPlacement
  message: (nextName: string) => string
  emptyMessage: string
  history: { winnerName: string; loserName: string; isDraw?: boolean }
}

export function resolveWin(winner: Team, loser: Team): RoundResolution {
  const winnerAfter: Team = {
    ...winner,
    consecutiveWins: winner.consecutiveWins + 1,
    stintGames: winner.stintGames + 1,
  }
  const loserAfter: Team = {
    ...loser,
    consecutiveWins: 0,
    stintGames: loser.stintGames + 1,
  }

  if (winnerAfter.consecutiveWins >= 3) {
    return {
      kind: 'rotate',
      staying: { ...loserAfter, consecutiveWins: 0 },
      departing: toQueue(winnerAfter),
      departingPlacement: 'front',
      history: { winnerName: winner.name, loserName: loser.name },
      emptyMessage: `${winner.name} fez 3 seguidas e sairia pra ser o próximo, mas não há time na fila.`,
      message: (nextName) =>
        `${winner.name} ganhou a 3ª seguida e saiu — fica como próximo na fila. ${loser.name} ficou · ${nextName} subiu.`,
    }
  }

  return {
    kind: 'rotate',
    staying: winnerAfter,
    departing: toQueue(loserAfter),
    departingPlacement: 'end',
    history: { winnerName: winner.name, loserName: loser.name },
    emptyMessage: `${winner.name} venceu! Sem próximo na fila — adiciona jogadores ou sorteia de novo.`,
    message: (nextName) =>
      `${winner.name} ficou (${winnerAfter.consecutiveWins}ª seguida)! ${loser.name} saiu · ${nextName} subiu.`,
  }
}

export function resolveDraw(sideA: Team, sideB: Team): RoundResolution {
  const pick = pickDrawLeaving(sideA, sideB)
  const staying: Team = {
    ...pick.staying,
    consecutiveWins: 0,
    stintGames: pick.staying.stintGames + 1,
  }
  const leavingLive: Team = {
    ...pick.leaving,
    consecutiveWins: 0,
    stintGames: pick.leaving.stintGames + 1,
  }
  const departing = toQueue(leavingLive)

  // Third game draw/loss path ends at the back of the queue.
  const departingPlacement: DepartingPlacement = 'end'

  const why =
    pick.reason === 'third-game'
      ? `${pick.leaving.name} estava no 3º jogo e saiu pro fim da fila`
      : pick.reason === 'played-less'
        ? `${pick.leaving.name} jogou menos e saiu`
        : `${pick.leaving.name} tinha acabado de subir e saiu`

  return {
    kind: 'rotate',
    staying,
    departing,
    departingPlacement,
    history: {
      winnerName: 'Empate',
      loserName: `${sideA.name} / ${sideB.name}`,
      isDraw: true,
    },
    emptyMessage: `Empate! ${why}, mas não há time na fila.`,
    message: (nextName) =>
      `Empate! ${why}. ${pick.staying.name} ficou · ${nextName} subiu.`,
  }
}

export const DEFAULT_MATCH_MINUTES = 7
export const MIN_MATCH_MINUTES = 1
export const MAX_MATCH_MINUTES = 30
export const MAX_CONSECUTIVE_WINS = 3
