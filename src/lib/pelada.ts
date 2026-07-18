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

export function queueTeam(id: string, name: string, playerIds: string[]): Team {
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

/**
 * Initial draw at the start of the racha:
 * - only the first (playersPerTeam * 2) names on the list enter the raffle
 *   (e.g. times of 5 → first 10; times of 6 → first 12)
 * - those are shuffled into Time A and Time B
 * - everyone after that goes to the queue in arrival order (no raffle)
 */
export function formTeams(players: Player[], playersPerTeam: number): Team[] {
  if (playersPerTeam < 1) {
    throw new Error('Jogadores por time deve ser pelo menos 1.')
  }

  const fieldSize = playersPerTeam * 2
  const fieldPool = players.slice(0, fieldSize)
  const waiting = players.slice(fieldSize)

  if (fieldPool.length < fieldSize) {
    throw new Error(`Precisa de pelo menos ${fieldSize} jogadores para o sorteio inicial.`)
  }

  const shuffled = shuffle(fieldPool)
  const teams: Team[] = [
    queueTeam(
      createId(),
      teamLabel(0),
      shuffled.slice(0, playersPerTeam).map((player) => player.id),
    ),
    queueTeam(
      createId(),
      teamLabel(1),
      shuffled.slice(playersPerTeam, fieldSize).map((player) => player.id),
    ),
  ]

  for (let i = 0; i < waiting.length; i += playersPerTeam) {
    const chunk = waiting.slice(i, i + playersPerTeam)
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

/** Pull the next challenger from the queue without placing a departing team. */
export function pullChallenger(
  queue: Team[],
  playersPerTeam: number,
  teamCount: number,
  filler?: Team,
): { next: Team | null; queue: Team[]; usedFiller: boolean } {
  if (queue.length === 0) {
    if (filler && filler.playerIds.length > 0) {
      return { next: filler, queue: [], usedFiller: true }
    }
    return { next: null, queue: [], usedFiller: false }
  }

  if (isCompleteTeam(queue[0], playersPerTeam)) {
    const [next, ...rest] = queue
    return { next, queue: rest, usedFiller: false }
  }

  const firstCompleteIdx = queue.findIndex((team) => isCompleteTeam(team, playersPerTeam))
  const outsideEnd = firstCompleteIdx === -1 ? queue.length : firstCompleteIdx
  const outsideTeams = queue.slice(0, outsideEnd)
  const afterOutside = queue.slice(outsideEnd)
  const outsidePlayers = outsideTeams.flatMap((team) => team.playerIds)

  let pool = [...outsidePlayers]
  let usedFiller = false
  let remainingAfter = afterOutside

  if (afterOutside.length > 0) {
    const [nextTeam, ...rest] = afterOutside
    pool = [...pool, ...nextTeam.playerIds]
    remainingAfter = rest
  } else if (filler) {
    pool = [...pool, ...filler.playerIds]
    usedFiller = true
  }

  if (pool.length === 0) {
    return { next: null, queue: [...queue], usedFiller: false }
  }

  const nextIds = pool.slice(0, playersPerTeam)
  const leftoverIds = pool.slice(playersPerTeam)
  const next = queueTeam(
    createId(),
    outsideTeams[0]?.name ?? teamLabel(teamCount),
    nextIds,
  )
  const leftoverTeams = chunkPlayers(leftoverIds, playersPerTeam, teamCount + 1)

  return {
    next,
    queue: [...leftoverTeams, ...remainingAfter],
    usedFiller,
  }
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
  const pulled = pullChallenger(queue, playersPerTeam, teamCount, departing)
  if (!pulled.next) {
    return {
      next: null,
      queue: placeDeparting([...queue], departing, departingPlacement),
      usedDeparting: false,
    }
  }

  return {
    next: pulled.next,
    queue: pulled.usedFiller
      ? pulled.queue
      : placeDeparting(pulled.queue, departing, departingPlacement),
    usedDeparting: pulled.usedFiller,
  }
}

/** Who played less this stint (preference on draws). */
export function whoPlayedLess(sideA: Team, sideB: Team): Team {
  if (sideA.stintGames !== sideB.stintGames) {
    return sideA.stintGames < sideB.stintGames ? sideA : sideB
  }
  if (sideA.fieldEnteredAt !== sideB.fieldEnteredAt) {
    return sideA.fieldEnteredAt > sideB.fieldEnteredAt ? sideA : sideB
  }
  return sideB
}

export function pickDrawLeaving(
  sideA: Team,
  sideB: Team,
): {
  lessPlayed: Team
  other: Team
  bothLeave: boolean
} {
  const lessPlayed = whoPlayedLess(sideA, sideB)
  const other = lessPlayed.id === sideA.id ? sideB : sideA
  // Won before, then drew → that team goes to the end; both leave the field.
  const bothLeave = other.consecutiveWins >= 1
  return { lessPlayed, other, bothLeave }
}

export type RoundResolution =
  | {
      kind: 'rotate'
      staying: Team
      departing: Team
      departingPlacement: DepartingPlacement
      message: (nextName: string) => string
      emptyMessage: string
      history: { winnerName: string; loserName: string; isDraw?: boolean }
    }
  | {
      kind: 'double-rotate'
      frontDeparting: Team
      endDeparting: Team
      message: (nextA: string, nextB: string) => string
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
  const { lessPlayed, other, bothLeave } = pickDrawLeaving(sideA, sideB)

  const lessAfter = toQueue({
    ...lessPlayed,
    consecutiveWins: 0,
    stintGames: lessPlayed.stintGames + 1,
  })
  const otherAfterLive: Team = {
    ...other,
    consecutiveWins: 0,
    stintGames: other.stintGames + 1,
  }

  const history = {
    winnerName: 'Empate',
    loserName: `${sideA.name} / ${sideB.name}`,
    isDraw: true as const,
  }

  if (bothLeave) {
    const endDeparting = toQueue(otherAfterLive)
    return {
      kind: 'double-rotate',
      frontDeparting: lessAfter,
      endDeparting,
      history,
      emptyMessage: `Empate! ${lessPlayed.name} seria o próximo e ${other.name} iria pro fim, mas faltam times na fila.`,
      message: (nextA, nextB) =>
        `Empate! ${lessPlayed.name} (jogou menos) é o próximo na fila · ${other.name} (já tinha ganhado) foi pro fim · ${nextA} e ${nextB} subiram.`,
    }
  }

  return {
    kind: 'rotate',
    staying: otherAfterLive,
    departing: lessAfter,
    departingPlacement: 'front',
    history,
    emptyMessage: `Empate! ${lessPlayed.name} jogou menos e seria o próximo, mas não há time na fila.`,
    message: (nextName) =>
      `Empate! ${lessPlayed.name} jogou menos e é o próximo na fila · ${other.name} ficou · ${nextName} subiu.`,
  }
}

export const DEFAULT_MATCH_MINUTES = 7
export const MIN_MATCH_MINUTES = 1
export const MAX_MATCH_MINUTES = 30
export const MAX_CONSECUTIVE_WINS = 3
