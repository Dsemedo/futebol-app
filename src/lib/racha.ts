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

/** Team label from the first player on the roster, e.g. "Time Luis". */
export function teamNameFromCaptain(
  players: Player[],
  playerIds: string[],
): string {
  const firstId = playerIds[0]
  if (!firstId) return 'Time'
  const captain = players.find((player) => player.id === firstId)
  return captain?.name?.trim() ? `Time ${captain.name.trim()}` : 'Time'
}

export function withCaptainName(team: Team, players: Player[]): Team {
  return {
    ...team,
    name: teamNameFromCaptain(players, team.playerIds),
  }
}

/** @deprecated Prefer teamNameFromCaptain — letter labels collide after rotations. */
export function teamLabel(index: number): string {
  return `Time ${index + 1}`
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

export function queueTeamFromPlayers(
  id: string,
  players: Player[],
  playerIds: string[],
): Team {
  return queueTeam(id, teamNameFromCaptain(players, playerIds), playerIds)
}

export function enterField(team: Team, fieldEnteredAt: number): Team {
  return {
    ...team,
    consecutiveWins: 0,
    stintGames: 0,
    fieldEnteredAt,
  }
}

/** Match number in the current field stint (1st, 2nd, 3rd…). */
export function currentStintMatchNumber(team: Pick<Team, 'stintGames'>): number {
  return Math.max(1, team.stintGames + 1)
}

export function toQueue(team: Team): Team {
  return {
    ...team,
    consecutiveWins: 0,
    stintGames: 0,
    fieldEnteredAt: 0,
  }
}

/** How the two field teams are filled from the first (playersPerTeam * 2) names. */
export type TeamFormMode = 'random' | 'alternate' | 'arrival'

/**
 * Initial draw at the start of the racha:
 * - only the first (playersPerTeam * 2) names on the list enter the field pool
 *   (e.g. times of 5 → first 10; times of 6 → first 12)
 * - `random`: shuffle those into two field teams
 * - `alternate`: 1º→time A, 2º→time B, 3º→A, 4º→B… until each side is full
 * - `arrival`: first N → time A, next N → time B (list order / ordem de chegada)
 * - everyone after that goes to the queue in arrival order
 */
export function formTeams(
  players: Player[],
  playersPerTeam: number,
  mode: TeamFormMode = 'random',
): Team[] {
  if (playersPerTeam < 1) {
    throw new Error('Jogadores por time deve ser pelo menos 1.')
  }

  const fieldSize = playersPerTeam * 2
  const fieldPool = players.slice(0, fieldSize)
  const waiting = players.slice(fieldSize)

  if (fieldPool.length < fieldSize) {
    throw new Error(`Precisa de pelo menos ${fieldSize} jogadores para o sorteio inicial.`)
  }

  let sideAIds: string[]
  let sideBIds: string[]

  if (mode === 'alternate') {
    sideAIds = []
    sideBIds = []
    for (let i = 0; i < fieldPool.length; i += 1) {
      if (i % 2 === 0) sideAIds.push(fieldPool[i].id)
      else sideBIds.push(fieldPool[i].id)
    }
  } else if (mode === 'arrival') {
    sideAIds = fieldPool.slice(0, playersPerTeam).map((player) => player.id)
    sideBIds = fieldPool.slice(playersPerTeam, fieldSize).map((player) => player.id)
  } else {
    const shuffled = shuffle(fieldPool)
    sideAIds = shuffled.slice(0, playersPerTeam).map((player) => player.id)
    sideBIds = shuffled.slice(playersPerTeam, fieldSize).map((player) => player.id)
  }

  const teams: Team[] = [
    queueTeamFromPlayers(createId(), players, sideAIds),
    queueTeamFromPlayers(createId(), players, sideBIds),
  ]

  for (let i = 0; i < waiting.length; i += playersPerTeam) {
    const chunk = waiting.slice(i, i + playersPerTeam)
    if (chunk.length === 0) break
    teams.push(
      queueTeamFromPlayers(
        createId(),
        players,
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

/** Put a late joiner into the first incomplete queue team, or open a new one. */
export function assignToQueue(
  queue: Team[],
  allTeams: Team[],
  playerId: string,
  playersPerTeam: number,
  players: Player[] = [],
): { queue: Team[]; teams: Team[]; targetName: string; created: boolean } {
  const nextQueue = queue.map((team) => ({ ...team, playerIds: [...team.playerIds] }))
  const openIndex = nextQueue.findIndex((team) => team.playerIds.length < playersPerTeam)

  if (openIndex >= 0) {
    nextQueue[openIndex].playerIds.push(playerId)
    const target = withCaptainName(nextQueue[openIndex], players)
    nextQueue[openIndex] = target
    return {
      queue: nextQueue,
      teams: allTeams.map((team) => (team.id === target.id ? target : team)),
      targetName: target.name,
      created: false,
    }
  }

  const newTeam = queueTeamFromPlayers(createId(), players, [playerId])

  return {
    queue: [...nextQueue, newTeam],
    teams: [...allTeams, newTeam],
    targetName: newTeam.name,
    created: true,
  }
}

/** @deprecated Use teamNameFromCaptain / withCaptainName. */
export function nextTeamName(existingTeams: Team[]): string {
  return teamLabel(existingTeams.length)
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

/**
 * Within a remaining queue (after a challenger was pulled), complete teams
 * wait ahead of incomplete scraps left by packing. Do NOT use this on a queue
 * that already includes a team that just left the field — that would jump the
 * departing side ahead of people who were already waiting outside.
 */
export function prioritizeCompleteTeams(
  queue: Team[],
  playersPerTeam: number,
): Team[] {
  const complete: Team[] = []
  const incomplete: Team[] = []
  for (const team of queue) {
    if (isCompleteTeam(team, playersPerTeam)) complete.push(team)
    else incomplete.push(team)
  }
  return [...complete, ...incomplete]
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
  players: Player[] = [],
): Team[] {
  if (queue.length === 0) return [withCaptainName(incoming, players)]

  if (isCompleteTeam(queue[0], playersPerTeam)) {
    return [withCaptainName(incoming, players), ...queue]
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
  const merged = queueTeamFromPlayers(createId(), players, mergedIds)

  const leftover =
    leftoverIds.length > 0
      ? [queueTeamFromPlayers(createId(), players, leftoverIds)]
      : []

  return prioritizeCompleteTeams([merged, ...leftover, ...rest], playersPerTeam)
}

function chunkPlayerIdsToTeams(
  playerIds: string[],
  playersPerTeam: number,
  players: Player[],
): Team[] {
  const teams: Team[] = []
  for (let i = 0; i < playerIds.length; i += playersPerTeam) {
    const ids = playerIds.slice(i, i + playersPerTeam)
    teams.push(queueTeamFromPlayers(createId(), players, ids))
  }
  return teams
}

/** Flat order of everyone waiting outside (queue teams, left to right). */
export function flattenQueuePlayerIds(queue: Team[]): string[] {
  return queue.flatMap((team) => team.playerIds)
}

/**
 * Rebuild the waiting queue from an explicit player order. Used when the
 * organizer reshuffles who is "próximo" among people outside the match.
 */
export function rebuildQueueFromPlayerIds(
  playerIds: string[],
  playersPerTeam: number,
  players: Player[] = [],
): Team[] {
  if (playerIds.length === 0) return []
  return chunkPlayerIdsToTeams(playerIds, playersPerTeam, players)
}

export function reorderQueuePlayerIds(
  queue: Team[],
  fromIndex: number,
  toIndex: number,
  playersPerTeam: number,
  players: Player[] = [],
): Team[] | null {
  const flat = flattenQueuePlayerIds(queue)
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= flat.length ||
    toIndex >= flat.length
  ) {
    return null
  }
  const next = [...flat]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved)
  return rebuildQueueFromPlayerIds(next, playersPerTeam, players)
}

/**
 * Empate rotation:
 * - Leading complete teams in the queue enter as-is.
 * - Incomplete outside players stay first, then players from the team chosen
 *   as "próximo", then players from the other team — packed into teams of
 *   `playersPerTeam` in that order.
 * - The first two complete teams become the new match; the rest stay in queue.
 * - Teams that were already waiting behind the incomplete gap (`remainder`)
 *   stay ahead of leftovers packed from the sides that just left.
 */
export function resolveDrawTeams(
  queue: Team[],
  firstUp: Team,
  secondUp: Team,
  playersPerTeam: number,
  players: Player[] = [],
):
  | { ok: true; sideA: Team; sideB: Team; queue: Team[] }
  | { ok: false; queue: Team[] } {
  let index = 0
  const leadingComplete: Team[] = []
  while (index < queue.length && isCompleteTeam(queue[index], playersPerTeam)) {
    leadingComplete.push(withCaptainName(queue[index], players))
    index += 1
  }

  const incompleteRun: Team[] = []
  while (index < queue.length && !isCompleteTeam(queue[index], playersPerTeam)) {
    incompleteRun.push(queue[index])
    index += 1
  }
  const remainder = queue.slice(index).map((team) => withCaptainName(team, players))

  const stream = [
    ...incompleteRun.flatMap((team) => team.playerIds),
    ...firstUp.playerIds,
    ...secondUp.playerIds,
  ]

  const formed = chunkPlayerIdsToTeams(stream, playersPerTeam, players)

  const field: Team[] = []
  const unusedFromPack: Team[] = []

  for (const team of [...leadingComplete, ...formed]) {
    if (field.length < 2 && isCompleteTeam(team, playersPerTeam)) {
      field.push(team)
    } else {
      unusedFromPack.push(team)
    }
  }

  // Already-waiting teams first; then leftovers from the sides that just left.
  // Do not prioritize completes over incompletes across that boundary — a full
  // departing side must not jump ahead of people who were already outside.
  const waiting = [...remainder, ...unusedFromPack]

  if (field.length < 2) {
    return { ok: false, queue: [...field, ...waiting] }
  }

  return {
    ok: true,
    sideA: field[0],
    sideB: field[1],
    queue: waiting,
  }
}

/** Rebuild queue cards so every team except a possible last scrap is complete. */
export function packQueueTeams(
  queue: Team[],
  playersPerTeam: number,
  players: Player[] = [],
): Team[] {
  return rebuildQueueFromPlayerIds(flattenQueuePlayerIds(queue), playersPerTeam, players)
}

function takePackedChallenger(
  waitingIds: string[],
  extraIds: string[],
  playersPerTeam: number,
  players: Player[],
): { next: Team | null; queue: Team[]; usedExtra: boolean } {
  if (waitingIds.length >= playersPerTeam) {
    const next = queueTeamFromPlayers(
      createId(),
      players,
      waitingIds.slice(0, playersPerTeam),
    )
    const rest = [...waitingIds.slice(playersPerTeam), ...extraIds]
    return {
      next,
      queue: rebuildQueueFromPlayerIds(rest, playersPerTeam, players),
      usedExtra: false,
    }
  }

  const pool = [...waitingIds, ...extraIds]
  if (pool.length >= playersPerTeam) {
    const next = queueTeamFromPlayers(createId(), players, pool.slice(0, playersPerTeam))
    return {
      next,
      queue: rebuildQueueFromPlayerIds(pool.slice(playersPerTeam), playersPerTeam, players),
      usedExtra: true,
    }
  }

  return {
    next: null,
    queue: rebuildQueueFromPlayerIds(pool, playersPerTeam, players),
    usedExtra: false,
  }
}

/** Pull the next challenger from the queue without placing a departing team. */
export function pullChallenger(
  queue: Team[],
  playersPerTeam: number,
  _teamCount: number,
  filler?: Team,
  players: Player[] = [],
): { next: Team | null; queue: Team[]; usedFiller: boolean } {
  const extra = filler ? [...filler.playerIds] : []
  const pulled = takePackedChallenger(
    flattenQueuePlayerIds(queue),
    extra,
    playersPerTeam,
    players,
  )
  return { next: pulled.next, queue: pulled.queue, usedFiller: pulled.usedExtra }
}

/**
 * Pick who comes onto the field next.
 * Incomplete groups at the front absorb players from the teams behind them
 * until they are complete. "Próximo" is never a short side while there are
 * still enough people waiting to fill a full team.
 */
export function takeNextChallenger(
  queue: Team[],
  departing: Team,
  playersPerTeam: number,
  _teamCount: number,
  departingPlacement: DepartingPlacement = 'end',
  players: Player[] = [],
): { next: Team | null; queue: Team[]; usedDeparting: boolean } {
  const namedDeparting = withCaptainName(departing, players)

  if (departingPlacement === 'front') {
    const withFront = placeTeamAtFront(queue, namedDeparting, playersPerTeam, players)
    const pulled = takePackedChallenger(
      flattenQueuePlayerIds(withFront),
      [],
      playersPerTeam,
      players,
    )
    return {
      next: pulled.next,
      queue: pulled.queue,
      usedDeparting: true,
    }
  }

  const pulled = takePackedChallenger(
    flattenQueuePlayerIds(queue),
    namedDeparting.playerIds,
    playersPerTeam,
    players,
  )
  return {
    next: pulled.next,
    queue: pulled.queue,
    usedDeparting: pulled.usedExtra,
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

export type ResolutionHistory = {
  winnerName: string
  loserName: string
  isDraw?: boolean
  winnerPlayerIds?: string[]
  loserPlayerIds?: string[]
  drawSides?: { name: string; playerIds: string[] }[]
}

export type RotateResolution = {
  kind: 'rotate'
  staying: Team
  departing: Team
  departingPlacement: DepartingPlacement
  message: (nextName: string) => string
  emptyMessage: string
  history: ResolutionHistory
}

export type DoubleRotateResolution = {
  kind: 'double-rotate'
  frontDeparting: Team
  endDeparting: Team
  message: (nextA: string, nextB: string) => string
  emptyMessage: string
  history: ResolutionHistory
}

export type RoundResolution = RotateResolution | DoubleRotateResolution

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

  // Winner always stays; stintGames tracks consecutive matches on the field.
  return {
    kind: 'rotate',
    staying: winnerAfter,
    departing: toQueue(loserAfter),
    departingPlacement: 'end',
    history: {
      winnerName: winner.name,
      loserName: loser.name,
      winnerPlayerIds: [...winner.playerIds],
      loserPlayerIds: [...loser.playerIds],
    },
    emptyMessage: `${winner.name} venceu! Sem próximo na fila — adicione jogadores ou sorteie de novo.`,
    message: (nextName) =>
      `${winner.name} ficou (${currentStintMatchNumber(winnerAfter)}ª partida)! ${loser.name} saiu · ${nextName} subiu.`,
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
): DoubleRotateResolution {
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
    drawSides: [
      { name: sideA.name, playerIds: [...sideA.playerIds] },
      { name: sideB.name, playerIds: [...sideB.playerIds] },
    ],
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
  players: Player[] = [],
): { match: Match; queue: Team[]; loans: FieldLoan[] } {
  if (loans.length === 0) return { match, queue, loans }

  const loanIds = new Set(loans.map((loan) => loan.playerId))
  const strip = (ids: string[]) => ids.filter((id) => !loanIds.has(id))
  const nextMatch: Match = {
    sideA: withCaptainName(
      { ...match.sideA, playerIds: strip(match.sideA.playerIds) },
      players,
    ),
    sideB: withCaptainName(
      { ...match.sideB, playerIds: strip(match.sideB.playerIds) },
      players,
    ),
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
      nextQueue.push(
        queueTeamFromPlayers(loan.homeTeamId, players, [loan.playerId]),
      )
    }
  }

  return {
    match: nextMatch,
    queue: nextQueue.map((team) => withCaptainName(team, players)),
    loans: [],
  }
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
    const namedMatch = {
      sideA: withCaptainName(match.sideA, players),
      sideB: withCaptainName(match.sideB, players),
    }
    const queue = input.queue
      .map((team) =>
        withCaptainName(
          {
            ...team,
            playerIds: team.playerIds.filter((id) => id !== outId),
          },
          players,
        ),
      )
      .filter((team) => team.playerIds.length > 0)
    const teams = [namedMatch.sideA, namedMatch.sideB, ...queue]
    return {
      ok: true,
      players,
      match: namedMatch,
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
    const namedMatch = {
      sideA: withCaptainName(match.sideA, input.players),
      sideB: withCaptainName(match.sideB, input.players),
    }
    const queue = input.queue.map((team) => withCaptainName(team, input.players))
    const teams = [namedMatch.sideA, namedMatch.sideB, ...queue]
    return {
      ok: true,
      players: input.players,
      match: namedMatch,
      queue,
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
    input.players,
  )
  const namedMatch = {
    sideA: withCaptainName(match.sideA, input.players),
    sideB: withCaptainName(match.sideB, input.players),
  }
  const queue = assigned.queue.map((team) => withCaptainName(team, input.players))
  const teams = [namedMatch.sideA, namedMatch.sideB, ...queue]

  return {
    ok: true,
    players: input.players,
    match: namedMatch,
    queue,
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
 * Take `inId` out of its outside team without leaving that team short:
 * - someone who just came off the field (`swapOutIds`, oldest first) takes the slot;
 * - otherwise later players move up in order, so earlier teams stay complete.
 * A team that was already incomplete just shrinks. Team ids are preserved.
 */
function refillAfterTransfer(
  queue: Team[],
  inId: string,
  swapOutIds: string[],
  playersPerTeam: number,
): { queue: Team[]; swappedOutId: string | null } {
  const teams = queue.map((team) => ({ ...team, playerIds: [...team.playerIds] }))
  const homeIdx = teams.findIndex((team) => team.playerIds.includes(inId))
  if (homeIdx < 0) return { queue: teams, swappedOutId: null }

  const home = teams[homeIdx]
  const wasComplete = home.playerIds.length >= playersPerTeam
  const slot = home.playerIds.indexOf(inId)
  home.playerIds.splice(slot, 1)

  const swappedOutId =
    swapOutIds.find((id) => id !== inId && teams.some((team) => team.playerIds.includes(id))) ??
    null

  if (swappedOutId) {
    if (!home.playerIds.includes(swappedOutId)) {
      for (const team of teams) {
        team.playerIds = team.playerIds.filter((id) => id !== swappedOutId)
      }
      home.playerIds.splice(slot, 0, swappedOutId)
    }
  } else if (wasComplete) {
    const tail = teams.slice(homeIdx)
    const ids = tail.flatMap((team) => team.playerIds)
    tail.forEach((team, index) => {
      team.playerIds = ids.slice(index * playersPerTeam, (index + 1) * playersPerTeam)
    })
  }

  return { queue: teams.filter((team) => team.playerIds.length > 0), swappedOutId }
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
    /** Players who came off the field to the queue during this stop, oldest first. */
    swapOutIds?: string[]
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
      swappedOutId: string | null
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
      reason: 'Não tem vaga em campo. Remova primeiro quem se machucou ou saiu.',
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
  let swappedOutId: string | null = null

  if (mode === 'transfer') {
    const refilled = refillAfterTransfer(
      input.queue,
      inId,
      input.swapOutIds ?? [],
      input.playersPerTeam,
    )
    queue = refilled.queue
    swappedOutId = refilled.swappedOutId
    loans = input.loans.map((loan) => ({
      ...loan,
      homeTeamId:
        queue.find((team) => team.playerIds.includes(loan.playerId))?.id ?? loan.homeTeamId,
    }))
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

  const namedMatch = {
    sideA: withCaptainName(match.sideA, input.players),
    sideB: withCaptainName(match.sideB, input.players),
  }
  const namedQueue = queue.map((team) => withCaptainName(team, input.players))
  const teams = [namedMatch.sideA, namedMatch.sideB, ...namedQueue]
  const teamName =
    side === 'A' ? namedMatch.sideA.name : namedMatch.sideB.name

  return {
    ok: true,
    players: input.players,
    match: namedMatch,
    queue: namedQueue,
    teams,
    loans,
    inName: inPlayer.name,
    teamName,
    mode,
    swappedOutId,
  }
}

export const DEFAULT_MATCH_MINUTES = 7
export const MIN_MATCH_MINUTES = 1
export const MAX_MATCH_MINUTES = 30
export const MAX_CONSECUTIVE_WINS = 3
