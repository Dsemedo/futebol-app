import type { LineupSlot, Match, MatchSwap, Player, Team } from '../types'
import { withCaptainName } from './racha'

export type Lineup = { match: Match; queue: Team[] }

type Spot = { side: 'A' | 'B'; index: number } | { team: number; index: number }

type Failure = { ok: false; reason: string }

function locate(lineup: Lineup, id: string): Spot | null {
  const a = lineup.match.sideA.playerIds.indexOf(id)
  if (a >= 0) return { side: 'A', index: a }
  const b = lineup.match.sideB.playerIds.indexOf(id)
  if (b >= 0) return { side: 'B', index: b }
  for (let team = 0; team < lineup.queue.length; team += 1) {
    const index = lineup.queue[team].playerIds.indexOf(id)
    if (index >= 0) return { team, index }
  }
  return null
}

function cloneLineup(lineup: Lineup): Lineup {
  return {
    match: {
      sideA: { ...lineup.match.sideA, playerIds: [...lineup.match.sideA.playerIds] },
      sideB: { ...lineup.match.sideB, playerIds: [...lineup.match.sideB.playerIds] },
    },
    queue: lineup.queue.map((team) => ({ ...team, playerIds: [...team.playerIds] })),
  }
}

function idsAt(lineup: Lineup, spot: Spot): string[] {
  if ('side' in spot) return spot.side === 'A' ? lineup.match.sideA.playerIds : lineup.match.sideB.playerIds
  return lineup.queue[spot.team].playerIds
}

function slotOf(lineup: Lineup, spot: Spot): LineupSlot {
  return 'side' in spot
    ? { side: spot.side, index: spot.index }
    : { teamId: lineup.queue[spot.team].id, index: spot.index }
}

function named(lineup: Lineup, players: Player[]): Lineup {
  return {
    match: {
      sideA: withCaptainName(lineup.match.sideA, players),
      sideB: withCaptainName(lineup.match.sideB, players),
    },
    queue: lineup.queue
      .filter((team) => team.playerIds.length > 0)
      .map((team) => withCaptainName(team, players)),
  }
}

function nameOf(players: Player[], id: string): string {
  return players.find((player) => player.id === id)?.name ?? '?'
}

/**
 * Take `id` out of its queue team. When that team was complete, the players
 * behind it move up so the teams ahead stay complete. Team ids are kept.
 */
function pullFromQueue(queue: Team[], team: number, index: number, playersPerTeam: number): void {
  const wasComplete = queue[team].playerIds.length >= playersPerTeam
  queue[team].playerIds.splice(index, 1)
  if (!wasComplete) return
  const tail = queue.slice(team)
  const ids = tail.flatMap((item) => item.playerIds)
  tail.forEach((item, position) => {
    item.playerIds = ids.slice(position * playersPerTeam, (position + 1) * playersPerTeam)
  })
}

/**
 * Field player `outId` and `inId` (the other field team or anyone outside)
 * trade places. Each one joins the end of the other's team, so no team changes
 * size and the name of the team they join stays the same.
 */
export function swapPlayers(
  input: Lineup & { players: Player[] },
  outId: string,
  inId: string,
):
  | {
      ok: true
      match: Match
      queue: Team[]
      swap: MatchSwap
      outName: string
      inName: string
      /** Where `outId` went: a field side or the queue position (0 = next team). */
      outTo: { side: 'A' | 'B' } | { queuePosition: number }
      inSide: 'A' | 'B'
    }
  | Failure {
  const outSpot = locate(input, outId)
  const inSpot = locate(input, inId)
  if (!outSpot || !('side' in outSpot)) return { ok: false, reason: 'Esse jogador não está em campo.' }
  if (!inSpot) return { ok: false, reason: 'Jogador não encontrado.' }
  if ('side' in inSpot && inSpot.side === outSpot.side) {
    return { ok: false, reason: 'Os dois já estão no mesmo time.' }
  }

  const swap: MatchSwap = {
    outId,
    inId,
    outHome: slotOf(input, outSpot),
    inHome: slotOf(input, inSpot),
  }
  const next = cloneLineup(input)
  const outIds = idsAt(next, outSpot)
  const inIds = idsAt(next, inSpot)
  outIds.splice(outSpot.index, 1)
  inIds.splice(inSpot.index, 1)
  outIds.push(inId)
  inIds.push(outId)

  const result = named(next, input.players)
  return {
    ok: true,
    ...result,
    swap,
    outName: nameOf(input.players, outId),
    inName: nameOf(input.players, inId),
    outTo: 'side' in inSpot ? { side: inSpot.side } : { queuePosition: inSpot.team },
    inSide: outSpot.side,
  }
}

/** Put players from "só nesta partida" swaps back where they stood, newest first. */
export function revertMatchSwaps(
  input: Lineup & { players: Player[] },
  swaps: MatchSwap[],
): Lineup {
  if (swaps.length === 0) return { match: input.match, queue: input.queue }
  const next = cloneLineup(input)
  const homeIds = (slot: LineupSlot): string[] | null => {
    if ('side' in slot) return slot.side === 'A' ? next.match.sideA.playerIds : next.match.sideB.playerIds
    return next.queue.find((team) => team.id === slot.teamId)?.playerIds ?? null
  }
  const fieldSide = (slot: Spot | LineupSlot) => ('side' in slot ? slot.side : null)

  for (const swap of [...swaps].reverse()) {
    const outSpot = locate(next, swap.outId)
    const inSpot = locate(next, swap.inId)
    if (!outSpot || !inSpot) continue
    const outNow = idsAt(next, outSpot)
    const inNow = idsAt(next, inSpot)
    const outHome = homeIds(swap.outHome)
    const inHome = homeIds(swap.inHome)
    if (outNow === outHome && inNow === inHome) continue

    // A later permanent swap may have filled the old field slot. Exchange the
    // players' current slots in that case, keeping the permanent field lineup full.
    if (fieldSide(outSpot) !== fieldSide(swap.inHome) || fieldSide(inSpot) !== fieldSide(swap.outHome)) {
      if (outNow !== inNow) {
        outNow[outSpot.index] = swap.inId
        inNow[inSpot.index] = swap.outId
      }
      continue
    }

    const outBack = outHome ?? inNow
    const inBack = inHome ?? outNow
    outNow.splice(outNow.indexOf(swap.outId), 1)
    inNow.splice(inNow.indexOf(swap.inId), 1)
    const moves: [string[], string, number][] = [
      [outBack, swap.outId, swap.outHome.index],
      [inBack, swap.inId, swap.inHome.index],
    ]
    moves.sort((x, y) => x[2] - y[2])
    for (const [ids, id, index] of moves) ids.splice(Math.min(index, ids.length), 0, id)
  }

  return named(next, input.players)
}

/**
 * Field player leaves the racha for the day. `replacementId` (someone outside)
 * takes the spot; without one the team plays short.
 */
export function leaveFromField(
  input: Lineup & { players: Player[]; playersPerTeam: number },
  outId: string,
  replacementId: string | null,
):
  | {
      ok: true
      players: Player[]
      match: Match
      queue: Team[]
      outName: string
      replacementName: string | null
      side: 'A' | 'B'
    }
  | Failure {
  const outSpot = locate(input, outId)
  if (!outSpot || !('side' in outSpot)) return { ok: false, reason: 'Esse jogador não está em campo.' }
  const replacementSpot = replacementId ? locate(input, replacementId) : null
  if (replacementId && (!replacementSpot || 'side' in replacementSpot)) {
    return { ok: false, reason: 'Quem entra precisa estar de fora.' }
  }

  const next = cloneLineup(input)
  const fieldIds = idsAt(next, outSpot)
  fieldIds.splice(outSpot.index, 1)
  if (replacementId && replacementSpot && 'team' in replacementSpot) {
    pullFromQueue(next.queue, replacementSpot.team, replacementSpot.index, input.playersPerTeam)
    fieldIds.push(replacementId)
  }

  const players = input.players.filter((player) => player.id !== outId)
  return {
    ok: true,
    players,
    ...named(next, players),
    outName: nameOf(input.players, outId),
    replacementName: replacementId ? nameOf(input.players, replacementId) : null,
    side: outSpot.side,
  }
}

/** Someone outside completes a field team that is playing short. */
export function fillFieldSlot(
  input: Lineup & { players: Player[]; playersPerTeam: number },
  side: 'A' | 'B',
  inId: string,
):
  | { ok: true; match: Match; queue: Team[]; inName: string; teamName: string }
  | Failure {
  const target = side === 'A' ? input.match.sideA : input.match.sideB
  if (target.playerIds.length >= input.playersPerTeam) {
    return { ok: false, reason: 'Esse time já está completo.' }
  }
  const inSpot = locate(input, inId)
  if (!inSpot || 'side' in inSpot) return { ok: false, reason: 'Quem entra precisa estar de fora.' }

  const next = cloneLineup(input)
  pullFromQueue(next.queue, inSpot.team, inSpot.index, input.playersPerTeam)
  idsAt(next, { side, index: 0 }).push(inId)
  const result = named(next, input.players)
  return {
    ok: true,
    ...result,
    inName: nameOf(input.players, inId),
    teamName: side === 'A' ? result.match.sideA.name : result.match.sideB.name,
  }
}

function isSlot(value: unknown): value is LineupSlot {
  if (!value || typeof value !== 'object') return false
  const slot = value as Record<string, unknown>
  if (typeof slot.index !== 'number' || slot.index < 0) return false
  return slot.side === 'A' || slot.side === 'B' || typeof slot.teamId === 'string'
}

/** Untrusted (synced/stored) value → valid swaps only. */
export function normalizeMatchSwaps(value: unknown): MatchSwap[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is MatchSwap => {
      if (!item || typeof item !== 'object') return false
      const swap = item as Record<string, unknown>
      return (
        typeof swap.outId === 'string' &&
        typeof swap.inId === 'string' &&
        isSlot(swap.outHome) &&
        isSlot(swap.inHome)
      )
    })
    .slice(0, 40)
    .map((swap) => ({
      outId: swap.outId,
      inId: swap.inId,
      outHome: cleanSlot(swap.outHome),
      inHome: cleanSlot(swap.inHome),
    }))
}

function cleanSlot(slot: LineupSlot): LineupSlot {
  return 'side' in slot ? { side: slot.side, index: slot.index } : { teamId: slot.teamId, index: slot.index }
}
