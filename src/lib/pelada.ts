import type {
  DepartingPlacement,
  FieldEnterMode,
  FieldExitDestination,
  FieldLoan,
  Match,
  Player,
  Team,
} from '../types'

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

/**
 * Put a team first in the queue. If the current outside team(s) are incomplete,
 * fill them with players from `incoming` — outside players keep their order first,
 * then incoming players in their list order. Leftover incoming players stay next.
 */
export function placeTeamAtFront(
  queue: Team[],
  incoming: Team,
  playersPerTeam: number,
): Team[] {
  if (queue.length === 0) return [incoming]

  if (isCompleteTeam(queue[0], playersPerTeam)) {
    return [incoming, ...queue]
  }

  const firstCompleteIdx = queue.findIndex((team) => isCompleteTeam(team, playersPerTeam))
  const outsideEnd = firstCompleteIdx === -1 ? queue.length : firstCompleteIdx
  const outsideTeams = queue.slice(0, outsideEnd)
  const rest = queue.slice(outsideEnd)
  const outsidePlayers = outsideTeams.flatMap((team) => team.playerIds)

  const needed = Math.max(0, playersPerTeam - outsidePlayers.length)
  const taken = incoming.playerIds.slice(0, needed)
  const leftoverIds = incoming.playerIds.slice(needed)

  const mergedIds = [...outsidePlayers, ...taken]
  const merged = queueTeam(
    createId(),
    outsideTeams[0]?.name ?? incoming.name,
    mergedIds,
  )

  const leftover =
    leftoverIds.length > 0
      ? [queueTeam(createId(), incoming.name, leftoverIds)]
      : []

  return [merged, ...leftover, ...rest]
}

function chunkPlayerIdsToTeams(
  playerIds: string[],
  playersPerTeam: number,
  nameForIndex: (index: number) => string,
): Team[] {
  const teams: Team[] = []
  for (let i = 0; i < playerIds.length; i += playersPerTeam) {
    teams.push(
      queueTeam(
        createId(),
        nameForIndex(teams.length),
        playerIds.slice(i, i + playersPerTeam),
      ),
    )
  }
  return teams
}

/**
 * Empate rotation:
 * - Leading complete teams in the queue enter as-is.
 * - Incomplete outside players stay first, then players from the team chosen
 *   as "próximo", then players from the other team — packed into teams of
 *   `playersPerTeam` in that order.
 * - The first two complete teams become the new match; the rest stay in queue.
 */
export function resolveDrawTeams(
  queue: Team[],
  firstUp: Team,
  secondUp: Team,
  playersPerTeam: number,
):
  | { ok: true; sideA: Team; sideB: Team; queue: Team[] }
  | { ok: false; queue: Team[] } {
  let index = 0
  const leadingComplete: Team[] = []
  while (index < queue.length && isCompleteTeam(queue[index], playersPerTeam)) {
    leadingComplete.push(queue[index])
    index += 1
  }

  const incompleteRun: Team[] = []
  while (index < queue.length && !isCompleteTeam(queue[index], playersPerTeam)) {
    incompleteRun.push(queue[index])
    index += 1
  }
  const remainder = queue.slice(index)

  const stream = [
    ...incompleteRun.flatMap((team) => team.playerIds),
    ...firstUp.playerIds,
    ...secondUp.playerIds,
  ]

  const formed = chunkPlayerIdsToTeams(stream, playersPerTeam, (formedIndex) => {
    if (formedIndex === 0 && incompleteRun[0]) return incompleteRun[0].name
    if (formedIndex === 0) return firstUp.name
    return teamLabel(leadingComplete.length + formedIndex)
  })

  const sequence = [...leadingComplete, ...formed, ...remainder]
  const field: Team[] = []
  const waiting: Team[] = []

  for (const team of sequence) {
    if (field.length < 2 && isCompleteTeam(team, playersPerTeam)) {
      field.push(team)
    } else {
      waiting.push(team)
    }
  }

  if (field.length < 2) {
    return { ok: false, queue: sequence }
  }

  return {
    ok: true,
    sideA: field[0],
    sideB: field[1],
    queue: waiting,
  }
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
 * - If departing goes to the front and outside is incomplete, outside players
 *   stay first and fill from the departing team in list order.
 */
export function takeNextChallenger(
  queue: Team[],
  departing: Team,
  playersPerTeam: number,
  teamCount: number,
  departingPlacement: DepartingPlacement = 'end',
): { next: Team | null; queue: Team[]; usedDeparting: boolean } {
  if (departingPlacement === 'front') {
    const withFront = placeTeamAtFront(queue, departing, playersPerTeam)
    const pulled = pullChallenger(withFront, playersPerTeam, teamCount)
    if (!pulled.next) {
      return { next: null, queue: withFront, usedDeparting: true }
    }
    return { next: pulled.next, queue: pulled.queue, usedDeparting: true }
  }

  const pulled = pullChallenger(queue, playersPerTeam, teamCount, departing)
  if (!pulled.next) {
    return {
      next: null,
      queue: placeDeparting([...queue], departing, 'end'),
      usedDeparting: false,
    }
  }

  return {
    next: pulled.next,
    queue: pulled.usedFiller
      ? pulled.queue
      : placeDeparting(pulled.queue, departing, 'end'),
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

/**
 * Empate: both teams leave. `nextFirst` is chosen by the organizer —
 * that team goes to the front of the queue; the other goes to the end.
 */
export function resolveDraw(
  sideA: Team,
  sideB: Team,
  nextFirst: 'A' | 'B',
): RoundResolution {
  const front = nextFirst === 'A' ? sideA : sideB
  const end = nextFirst === 'A' ? sideB : sideA

  const frontDeparting = toQueue({
    ...front,
    consecutiveWins: 0,
    stintGames: front.stintGames + 1,
  })
  const endDeparting = toQueue({
    ...end,
    consecutiveWins: 0,
    stintGames: end.stintGames + 1,
  })

  const history = {
    winnerName: 'Empate',
    loserName: `${sideA.name} / ${sideB.name}`,
    isDraw: true as const,
  }

  return {
    kind: 'double-rotate',
    frontDeparting,
    endDeparting,
    history,
    emptyMessage: `Empate! Ordem: ${front.name} depois ${end.name}. Ainda faltam jogadores pra formar 2 times.`,
    message: (nextA, nextB) =>
      `Empate! Ordem ${front.name} → ${end.name}. Em campo: ${nextA} × ${nextB}.`,
  }
}

/** Strip temporary subs off the field; they stay on their home queue team. */
export function returnFieldLoans(
  match: Match,
  queue: Team[],
  loans: FieldLoan[],
): { match: Match; queue: Team[]; loans: FieldLoan[] } {
  if (loans.length === 0) return { match, queue, loans }

  const loanIds = new Set(loans.map((loan) => loan.playerId))
  const strip = (ids: string[]) => ids.filter((id) => !loanIds.has(id))
  const nextMatch: Match = {
    sideA: { ...match.sideA, playerIds: strip(match.sideA.playerIds) },
    sideB: { ...match.sideB, playerIds: strip(match.sideB.playerIds) },
  }

  const nextQueue = queue.map((team) => ({
    ...team,
    playerIds: [...team.playerIds],
  }))

  for (const loan of loans) {
    const home = nextQueue.find((team) => team.id === loan.homeTeamId)
    if (home) {
      if (!home.playerIds.includes(loan.playerId)) {
        home.playerIds.push(loan.playerId)
      }
    } else {
      nextQueue.push(queueTeam(loan.homeTeamId, teamLabel(nextQueue.length + 2), [loan.playerId]))
    }
  }

  return { match: nextMatch, queue: nextQueue, loans: [] }
}

/**
 * Remove someone from the field.
 * - queue: temporary — stays in today's list and goes to the outside queue
 * - leave: leaves the racha for the day
 */
export function removeFieldPlayer(
  input: {
    players: Player[]
    match: Match
    queue: Team[]
    teams: Team[]
    playersPerTeam: number
    loans: FieldLoan[]
  },
  outId: string,
  destination: FieldExitDestination,
):
  | {
      ok: true
      players: Player[]
      match: Match
      queue: Team[]
      teams: Team[]
      loans: FieldLoan[]
      outName: string
      side: 'A' | 'B'
      destination: FieldExitDestination
    }
  | { ok: false; reason: string } {
  const onA = input.match.sideA.playerIds.includes(outId)
  const onB = input.match.sideB.playerIds.includes(outId)
  if (!onA && !onB) {
    return { ok: false, reason: 'Esse jogador não está em campo.' }
  }

  const outPlayer = input.players.find((player) => player.id === outId)
  if (!outPlayer) {
    return { ok: false, reason: 'Jogador não encontrado.' }
  }

  const strip = (ids: string[]) => ids.filter((id) => id !== outId)
  const match: Match = {
    sideA: { ...input.match.sideA, playerIds: strip(input.match.sideA.playerIds) },
    sideB: { ...input.match.sideB, playerIds: strip(input.match.sideB.playerIds) },
  }
  const loans = input.loans.filter((loan) => loan.playerId !== outId)
  const wasLoan = input.loans.some((loan) => loan.playerId === outId)

  if (destination === 'leave') {
    const players = input.players.filter((player) => player.id !== outId)
    const queue = input.queue
      .map((team) => ({
        ...team,
        playerIds: team.playerIds.filter((id) => id !== outId),
      }))
      .filter((team) => team.playerIds.length > 0)
    const teams = [match.sideA, match.sideB, ...queue]
    return {
      ok: true,
      players,
      match,
      queue,
      teams,
      loans,
      outName: outPlayer.name,
      side: onA ? 'A' : 'B',
      destination,
    }
  }

  // Temporary: back to outside queue (loan already has a home team — don't double-add).
  if (wasLoan) {
    const teams = [match.sideA, match.sideB, ...input.queue]
    return {
      ok: true,
      players: input.players,
      match,
      queue: input.queue,
      teams,
      loans,
      outName: outPlayer.name,
      side: onA ? 'A' : 'B',
      destination,
    }
  }

  const assigned = assignToQueue(
    input.queue,
    [match.sideA, match.sideB, ...input.queue],
    outId,
    input.playersPerTeam,
  )
  const teams = [match.sideA, match.sideB, ...assigned.queue]

  return {
    ok: true,
    players: input.players,
    match,
    queue: assigned.queue,
    teams,
    loans,
    outName: outPlayer.name,
    side: onA ? 'A' : 'B',
    destination,
  }
}

function fieldVacancySide(
  match: Match,
  playersPerTeam: number,
  prefer?: 'A' | 'B',
): 'A' | 'B' | null {
  const aOpen = match.sideA.playerIds.length < playersPerTeam
  const bOpen = match.sideB.playerIds.length < playersPerTeam
  if (prefer === 'A' && aOpen) return 'A'
  if (prefer === 'B' && bOpen) return 'B'
  if (aOpen && bOpen) {
    return match.sideA.playerIds.length <= match.sideB.playerIds.length ? 'A' : 'B'
  }
  if (aOpen) return 'A'
  if (bOpen) return 'B'
  return null
}

export function hasFieldVacancy(match: Match, playersPerTeam: number): boolean {
  return fieldVacancySide(match, playersPerTeam) != null
}

/**
 * Bench/queue player enters an open field slot.
 * - transfer: leaves the outside team and joins the field team
 * - loan: plays this game only; stays on the outside team for the next one
 */
export function enterFieldSlot(
  input: {
    players: Player[]
    match: Match
    queue: Team[]
    playersPerTeam: number
    loans: FieldLoan[]
  },
  inId: string,
  mode: FieldEnterMode,
  preferSide?: 'A' | 'B',
):
  | {
      ok: true
      players: Player[]
      match: Match
      queue: Team[]
      teams: Team[]
      loans: FieldLoan[]
      inName: string
      teamName: string
      mode: FieldEnterMode
    }
  | { ok: false; reason: string } {
  const onField = new Set([
    ...input.match.sideA.playerIds,
    ...input.match.sideB.playerIds,
  ])
  if (onField.has(inId)) {
    return { ok: false, reason: 'Esse jogador já está em campo.' }
  }

  const inPlayer = input.players.find((player) => player.id === inId)
  if (!inPlayer) {
    return { ok: false, reason: 'Jogador não encontrado.' }
  }

  const side = fieldVacancySide(input.match, input.playersPerTeam, preferSide)
  if (!side) {
    return {
      ok: false,
      reason: 'Não tem vaga em campo. Remove alguém ferido/que saiu primeiro.',
    }
  }

  const homeTeam = input.queue.find((team) => team.playerIds.includes(inId))

  const match: Match = {
    sideA:
      side === 'A'
        ? {
            ...input.match.sideA,
            playerIds: [...input.match.sideA.playerIds, inId],
          }
        : input.match.sideA,
    sideB:
      side === 'B'
        ? {
            ...input.match.sideB,
            playerIds: [...input.match.sideB.playerIds, inId],
          }
        : input.match.sideB,
  }

  let queue = input.queue
  let loans = input.loans

  if (mode === 'transfer') {
    queue = input.queue
      .map((team) => ({
        ...team,
        playerIds: team.playerIds.filter((id) => id !== inId),
      }))
      .filter((team) => team.playerIds.length > 0)
  } else {
    if (!homeTeam) {
      return {
        ok: false,
        reason: 'Só dá pra “só este jogo” se a pessoa já estiver num time de fora.',
      }
    }
    loans = [
      ...input.loans.filter((loan) => loan.playerId !== inId),
      { playerId: inId, homeTeamId: homeTeam.id },
    ]
  }

  const teams = [match.sideA, match.sideB, ...queue]
  const teamName = side === 'A' ? match.sideA.name : match.sideB.name

  return {
    ok: true,
    players: input.players,
    match,
    queue,
    teams,
    loans,
    inName: inPlayer.name,
    teamName,
    mode,
  }
}

export const DEFAULT_MATCH_MINUTES = 7
export const MIN_MATCH_MINUTES = 1
export const MAX_MATCH_MINUTES = 30
export const MAX_CONSECUTIVE_WINS = 3
