/**
 * Scenario tests for match-night rules: win rotation, draw priority,
 * queue packing ("próximo" must fill from behind), and unlimited win streak.
 */
import assert from 'node:assert/strict'
import {
  currentStintMatchNumber,
  enterField,
  flattenQueuePlayerIds,
  formTeams,
  packQueueTeams,
  pickDrawLeaving,
  pullChallenger,
  queueTeam,
  rebuildQueueFromPlayerIds,
  resolveDraw,
  resolveDrawTeams,
  resolveWin,
  takeNextChallenger,
  toQueue,
  withCaptainName,
  type TeamFormMode,
} from './racha'
import type { Match, Player, Team } from '../types'

const ppt = 5

function ids(...list: string[]): string[] {
  return list
}

function team(id: string, playerIds: string[], extras?: Partial<Team>): Team {
  return {
    ...queueTeam(id, `Time ${id.toUpperCase()}`, playerIds),
    ...extras,
  }
}

function fieldTeam(id: string, playerIds: string[], enteredAt: number, wins = 0, stint = 0): Team {
  const base = enterField(team(id, playerIds), enteredAt)
  return { ...base, consecutiveWins: wins, stintGames: stint }
}

function playersFor(...playerIds: string[]): Player[] {
  return playerIds.map((id) => ({ id, name: id.toUpperCase() }))
}

function allIds(match: Match, queue: Team[]): string[] {
  return [
    ...match.sideA.playerIds,
    ...match.sideB.playerIds,
    ...flattenQueuePlayerIds(queue),
  ].sort()
}

function assertNoDupes(match: Match, queue: Team[], label: string) {
  const list = allIds(match, queue)
  assert.equal(list.length, new Set(list).size, `${label}: duplicate player on field/queue`)
}

function assertCompleteOrLastScrap(queue: Team[], size: number, label: string) {
  queue.forEach((card, index) => {
    if (index < queue.length - 1) {
      assert.equal(
        card.playerIds.length,
        size,
        `${label}: queue[${index}] should be complete (${size})`,
      )
    }
  })
}

/** Mirror of applyRotation for a normal win / draw resolution. */
function applyRound(
  match: Match,
  queue: Team[],
  resolution: ReturnType<typeof resolveWin>,
  size: number,
  roster: Player[],
): { match: Match | null; queue: Team[]; kind: string } {
  if (resolution.kind === 'double-rotate') {
    const result = resolveDrawTeams(
      queue,
      resolution.frontDeparting,
      resolution.endDeparting,
      size,
      roster,
    )
    if (!result.ok) {
      return { match: null, queue: result.queue, kind: 'double-rotate-empty' }
    }
    return {
      match: {
        sideA: enterField(result.sideA, 10),
        sideB: enterField(result.sideB, 11),
      },
      queue: result.queue,
      kind: 'double-rotate',
    }
  }

  const promoted = takeNextChallenger(
    queue,
    resolution.departing,
    size,
    0,
    resolution.departingPlacement,
    roster,
  )
  if (!promoted.next) {
    return { match, queue: promoted.queue, kind: 'rotate-stuck' }
  }
  return {
    match: {
      sideA: resolution.staying,
      sideB: enterField(promoted.next, 20),
    },
    queue: promoted.queue,
    kind: 'rotate',
  }
}

// ---------------------------------------------------------------------------
// 1) Normal win: winner stays, loser goes back, próximo sobe completo
// ---------------------------------------------------------------------------
{
  const sideA = fieldTeam('a', ids('a1', 'a2', 'a3', 'a4', 'a5'), 1, 0, 0)
  const sideB = fieldTeam('b', ids('b1', 'b2', 'b3', 'b4', 'b5'), 2, 0, 0)
  const queue = [
    team('c', ids('c1', 'c2', 'c3', 'c4', 'c5')),
    team('d', ids('d1', 'd2', 'd3', 'd4', 'd5')),
  ]
  const roster = playersFor(
    ...sideA.playerIds,
    ...sideB.playerIds,
    ...flattenQueuePlayerIds(queue),
  )
  const win = resolveWin(sideA, sideB)
  assert.equal(win.kind, 'rotate')
  const after = applyRound({ sideA, sideB }, queue, win, ppt, roster)
  assert.equal(after.kind, 'rotate')
  assert.ok(after.match)
  assert.equal(after.match!.sideA.id, 'a')
  assert.equal(after.match!.sideA.consecutiveWins, 1)
  assert.deepEqual(after.match!.sideB.playerIds, ids('c1', 'c2', 'c3', 'c4', 'c5'))
  assert.deepEqual(after.queue[0]?.playerIds, ids('d1', 'd2', 'd3', 'd4', 'd5'))
  // Loser B is packed at the end as a complete team.
  assert.deepEqual(after.queue[1]?.playerIds, ids('b1', 'b2', 'b3', 'b4', 'b5'))
  assertNoDupes(after.match!, after.queue, 'win1')
}

// ---------------------------------------------------------------------------
// 2) Win streak keeps climbing; winner never forced out on the 3rd+
// ---------------------------------------------------------------------------
{
  let sideA = fieldTeam('a', ids('a1', 'a2', 'a3', 'a4', 'a5'), 1, 0, 0)
  let sideB = fieldTeam('b', ids('b1', 'b2', 'b3', 'b4', 'b5'), 2, 0, 0)
  let queue = [
    team('c', ids('c1', 'c2', 'c3', 'c4', 'c5')),
    team('d', ids('d1', 'd2', 'd3', 'd4', 'd5')),
    team('e', ids('e1', 'e2', 'e3', 'e4', 'e5')),
  ]
  const roster = playersFor(
    ...sideA.playerIds,
    ...sideB.playerIds,
    ...flattenQueuePlayerIds(queue),
  )

  // Win 1: A stays, C up, B to end
  let round = applyRound({ sideA, sideB }, queue, resolveWin(sideA, sideB), ppt, roster)
  assert.equal(round.kind, 'rotate')
  sideA = round.match!.sideA
  sideB = round.match!.sideB
  queue = round.queue
  assert.equal(sideA.consecutiveWins, 1)
  assert.deepEqual(sideB.playerIds, ids('c1', 'c2', 'c3', 'c4', 'c5'))

  // Win 2: A stays, D up
  round = applyRound({ sideA, sideB }, queue, resolveWin(sideA, sideB), ppt, roster)
  sideA = round.match!.sideA
  sideB = round.match!.sideB
  queue = round.queue
  assert.equal(sideA.consecutiveWins, 2)
  assert.deepEqual(sideB.playerIds, ids('d1', 'd2', 'd3', 'd4', 'd5'))

  // Win 3+: A still stays; streak becomes 3; E comes up
  round = applyRound({ sideA, sideB }, queue, resolveWin(sideA, sideB), ppt, roster)
  assert.equal(round.kind, 'rotate')
  assert.ok(round.match)
  assert.equal(round.match!.sideA.id, 'a')
  assert.equal(round.match!.sideA.consecutiveWins, 3)
  assert.deepEqual(round.match!.sideB.playerIds, ids('e1', 'e2', 'e3', 'e4', 'e5'))
  assertNoDupes(round.match!, round.queue, 'win3-stay')

  // Win 4: streak keeps going
  sideA = round.match!.sideA
  sideB = round.match!.sideB
  queue = round.queue
  round = applyRound({ sideA, sideB }, queue, resolveWin(sideA, sideB), ppt, roster)
  assert.equal(round.kind, 'rotate')
  assert.equal(round.match!.sideA.consecutiveWins, 4)
}

// ---------------------------------------------------------------------------
// 3) Empate: organizer picks who has priority (A next vs B next)
// ---------------------------------------------------------------------------
{
  const sideA = fieldTeam('a', ids('a1', 'a2', 'a3', 'a4', 'a5'), 1, 1, 1)
  const sideB = fieldTeam('b', ids('b1', 'b2', 'b3', 'b4', 'b5'), 2, 0, 1)
  const queue: Team[] = []
  const roster = playersFor(...sideA.playerIds, ...sideB.playerIds)

  const drawA = resolveDraw(sideA, sideB, 'A')
  assert.equal(drawA.kind, 'double-rotate')
  assert.deepEqual(drawA.frontDeparting.playerIds, sideA.playerIds)
  assert.deepEqual(drawA.endDeparting.playerIds, sideB.playerIds)
  const afterA = applyRound({ sideA, sideB }, queue, drawA, ppt, roster)
  assert.ok(afterA.match)
  // No queue: first complete pack is A, second is B.
  assert.deepEqual(afterA.match!.sideA.playerIds, sideA.playerIds)
  assert.deepEqual(afterA.match!.sideB.playerIds, sideB.playerIds)

  const drawB = resolveDraw(sideA, sideB, 'B')
  const afterB = applyRound({ sideA, sideB }, queue, drawB, ppt, roster)
  assert.ok(afterB.match)
  assert.deepEqual(afterB.match!.sideA.playerIds, sideB.playerIds)
  assert.deepEqual(afterB.match!.sideB.playerIds, sideA.playerIds)
}

// ---------------------------------------------------------------------------
// 4) Empate with incomplete at the door + complete waiting behind
//     → waiting complete stays ahead of teams that just left
// ---------------------------------------------------------------------------
{
  const sideA = fieldTeam('a', ids('a1', 'a2', 'a3', 'a4', 'a5'), 1)
  const sideB = fieldTeam('b', ids('b1', 'b2', 'b3', 'b4', 'b5'), 2)
  const queue = [
    team('scrap', ids('s1', 's2')),
    team('wait', ids('w1', 'w2', 'w3', 'w4', 'w5')),
  ]
  const roster = playersFor(
    ...sideA.playerIds,
    ...sideB.playerIds,
    ...flattenQueuePlayerIds(queue),
  )
  const draw = resolveDraw(sideA, sideB, 'A')
  const after = applyRound({ sideA, sideB }, queue, draw, ppt, roster)
  assert.ok(after.match)
  // Stream: scrap + A + B → first field team is scrap+A[0..2]; second completes from A/B.
  // Leading complete "wait" was behind scrap, so it stays in queue ahead of leftovers.
  assert.equal(after.queue[0]?.id, 'wait')
  assert.equal(after.queue[0]?.playerIds.length, 5)
  assert.equal(after.match!.sideA.playerIds.length, 5)
  assert.equal(after.match!.sideB.playerIds.length, 5)
  assertNoDupes(after.match!, after.queue, 'draw-scrap-wait')
}

// ---------------------------------------------------------------------------
// 5) Empate: complete team already at door goes up immediately
// ---------------------------------------------------------------------------
{
  const sideA = fieldTeam('a', ids('a1', 'a2', 'a3', 'a4', 'a5'), 1)
  const sideB = fieldTeam('b', ids('b1', 'b2', 'b3', 'b4', 'b5'), 2)
  const queue = [
    team('c', ids('c1', 'c2', 'c3', 'c4', 'c5')),
    team('d', ids('d1', 'd2', 'd3', 'd4', 'd5')),
  ]
  const roster = playersFor(
    ...sideA.playerIds,
    ...sideB.playerIds,
    ...flattenQueuePlayerIds(queue),
  )
  const after = applyRound(
    { sideA, sideB },
    queue,
    resolveDraw(sideA, sideB, 'B'),
    ppt,
    roster,
  )
  assert.ok(after.match)
  assert.deepEqual(after.match!.sideA.playerIds, ids('c1', 'c2', 'c3', 'c4', 'c5'))
  assert.deepEqual(after.match!.sideB.playerIds, ids('d1', 'd2', 'd3', 'd4', 'd5'))
  // Departing sides (B then A) pack into the waiting queue.
  const qIds = flattenQueuePlayerIds(after.queue)
  assert.deepEqual(qIds.slice(0, 5), ids('b1', 'b2', 'b3', 'b4', 'b5'))
  assert.deepEqual(qIds.slice(5, 10), ids('a1', 'a2', 'a3', 'a4', 'a5'))
}

// ---------------------------------------------------------------------------
// 6) Win: incomplete próximo absorbs from the team behind (door bug)
// ---------------------------------------------------------------------------
{
  const departing = toQueue(fieldTeam('loser', ids('l1', 'l2', 'l3', 'l4', 'l5'), 1))
  const queue = [
    team('short', ids('s1', 's2', 's3')),
    team('full', ids('f1', 'f2', 'f3', 'f4', 'f5')),
  ]
  const promoted = takeNextChallenger(queue, departing, ppt, 0, 'end')
  assert.deepEqual(promoted.next?.playerIds, ids('s1', 's2', 's3', 'f1', 'f2'))
  assert.equal(promoted.next?.playerIds.length, ppt)
  assert.equal(promoted.queue[0]?.playerIds.length, ppt)
  // Rest of full + loser → last scrap may be short.
  assert.ok(promoted.queue.every((card, i, all) => (
    i === all.length - 1 || card.playerIds.length === ppt
  )))
}

// ---------------------------------------------------------------------------
// 7) Win: complete próximo does not steal from the team behind
// ---------------------------------------------------------------------------
{
  const departing = toQueue(fieldTeam('loser', ids('l1', 'l2', 'l3', 'l4', 'l5'), 1))
  const queue = [
    team('full', ids('f1', 'f2', 'f3', 'f4', 'f5')),
    team('late', ids('x1', 'x2')),
  ]
  const promoted = takeNextChallenger(queue, departing, ppt, 0, 'end')
  assert.deepEqual(promoted.next?.playerIds, ids('f1', 'f2', 'f3', 'f4', 'f5'))
  assert.deepEqual(promoted.queue[0]?.playerIds, ids('x1', 'x2', 'l1', 'l2', 'l3'))
  assert.deepEqual(promoted.queue[1]?.playerIds, ids('l4', 'l5'))
}

// ---------------------------------------------------------------------------
// 8) Not enough people outside: próximo stays null, loser merges into scrap
// ---------------------------------------------------------------------------
{
  const departing = toQueue(fieldTeam('loser', ids('l1', 'l2'), 1))
  const queue = [team('scrap', ids('s1', 's2'))]
  const promoted = takeNextChallenger(queue, departing, ppt, 0, 'end')
  assert.equal(promoted.next, null)
  assert.deepEqual(flattenQueuePlayerIds(promoted.queue).sort(), ['l1', 'l2', 's1', 's2'].sort())
}

// ---------------------------------------------------------------------------
// 9) pullChallenger / packQueueTeams keep order and complete cards
// ---------------------------------------------------------------------------
{
  const messy = [
    team('a', ids('a1', 'a2')),
    team('b', ids('b1', 'b2', 'b3', 'b4', 'b5')),
    team('c', ids('c1')),
  ]
  const packed = packQueueTeams(messy, ppt)
  assert.deepEqual(packed[0].playerIds, ids('a1', 'a2', 'b1', 'b2', 'b3'))
  assert.deepEqual(packed[1].playerIds, ids('b4', 'b5', 'c1'))

  const pulled = pullChallenger(messy, ppt, 0)
  assert.deepEqual(pulled.next?.playerIds, ids('a1', 'a2', 'b1', 'b2', 'b3'))
  assert.deepEqual(flattenQueuePlayerIds(pulled.queue), ids('b4', 'b5', 'c1'))
}

// ---------------------------------------------------------------------------
// 10) resolveDrawTeams fails when fewer than 2 complete sides can form
// ---------------------------------------------------------------------------
{
  const fail = resolveDrawTeams(
    [],
    team('a', ids('a1', 'a2')),
    team('b', ids('b1')),
    ppt,
  )
  assert.equal(fail.ok, false)
  if (!fail.ok) {
    assert.deepEqual(flattenQueuePlayerIds(fail.queue).sort(), ['a1', 'a2', 'b1'].sort())
  }
}

// ---------------------------------------------------------------------------
// 11) Alternating initial form + first win keeps queue arrival order
// ---------------------------------------------------------------------------
{
  const roster = Array.from({ length: 14 }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
  }))
  const formed = formTeams(roster, ppt, 'alternate')
  assert.deepEqual(formed[0].playerIds, ids('p0', 'p2', 'p4', 'p6', 'p8'))
  assert.deepEqual(formed[1].playerIds, ids('p1', 'p3', 'p5', 'p7', 'p9'))
  assert.deepEqual(formed[2].playerIds, ids('p10', 'p11', 'p12', 'p13'))

  const match = {
    sideA: enterField(formed[0], 1),
    sideB: enterField(formed[1], 2),
  }
  const queue = formed.slice(2)
  const after = applyRound(match, queue, resolveWin(match.sideA, match.sideB), ppt, roster)
  assert.ok(after.match)
  assert.deepEqual(after.match!.sideA.playerIds, formed[0].playerIds)
  // Incomplete queue (4) + loser (5) → próximo fills to 5 from loser
  assert.equal(after.match!.sideB.playerIds.length, ppt)
  assert.deepEqual(
    after.match!.sideB.playerIds,
    ids('p10', 'p11', 'p12', 'p13', 'p1'),
  )
  assertNoDupes(after.match!, after.queue, 'alternate-win')
}

// ---------------------------------------------------------------------------
// 12) pickDrawLeaving: prior winner + draw ⇒ both leave
// ---------------------------------------------------------------------------
{
  const vet = fieldTeam('v', ids('v1', 'v2', 'v3', 'v4', 'v5'), 1, 2, 2)
  const fresh = fieldTeam('n', ids('n1', 'n2', 'n3', 'n4', 'n5'), 2, 0, 0)
  const pick = pickDrawLeaving(vet, fresh)
  assert.equal(pick.bothLeave, true)
  assert.equal(pick.lessPlayed.id, 'n')

  const bothFresh = pickDrawLeaving(
    fieldTeam('a', ids('a1', 'a2', 'a3', 'a4', 'a5'), 1, 0, 0),
    fieldTeam('b', ids('b1', 'b2', 'b3', 'b4', 'b5'), 2, 0, 0),
  )
  assert.equal(bothFresh.bothLeave, false)
}

// ---------------------------------------------------------------------------
// 13) Long night: 4 wins + 1 draw, never duplicate / always 10 on field when possible
// ---------------------------------------------------------------------------
{
  const roster = Array.from({ length: 20 }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
  }))
  const formed = formTeams(roster, ppt, 'random')
  let match: Match | null = {
    sideA: enterField(formed[0], 1),
    sideB: enterField(formed[1], 2),
  }
  let queue = formed.slice(2)
  const total = roster.length

  const steps: Array<'A' | 'B' | 'drawA' | 'drawB'> = [
    'A',
    'A',
    'B',
    'drawA',
    'B',
    'drawB',
    'A',
  ]

  for (const [i, step] of steps.entries()) {
    assert.ok(match, `step ${i}: match should exist`)
    const resolution =
      step === 'drawA'
        ? resolveDraw(match!.sideA, match!.sideB, 'A')
        : step === 'drawB'
          ? resolveDraw(match!.sideA, match!.sideB, 'B')
          : resolveWin(
              step === 'A' ? match!.sideA : match!.sideB,
              step === 'A' ? match!.sideB : match!.sideA,
            )
    const after = applyRound(match!, queue, resolution, ppt, roster)
    if (after.match) {
      assert.equal(after.match.sideA.playerIds.length, ppt, `step ${i} sideA size`)
      assert.equal(after.match.sideB.playerIds.length, ppt, `step ${i} sideB size`)
      assertNoDupes(after.match, after.queue, `step ${i}`)
      assert.equal(allIds(after.match, after.queue).length, total, `step ${i} player count`)
      assertCompleteOrLastScrap(after.queue, ppt, `step ${i}`)
    }
    match = after.match
    queue = after.queue
  }
}

// ---------------------------------------------------------------------------
// 14) rebuildQueueFromPlayerIds preserves flat order
// ---------------------------------------------------------------------------
{
  const rebuilt = rebuildQueueFromPlayerIds(
    ids('a', 'b', 'c', 'd', 'e', 'f', 'g'),
    3,
    playersFor('a', 'b', 'c', 'd', 'e', 'f', 'g'),
  )
  assert.equal(rebuilt.length, 3)
  assert.deepEqual(rebuilt[0].playerIds, ids('a', 'b', 'c'))
  assert.deepEqual(rebuilt[1].playerIds, ids('d', 'e', 'f'))
  assert.deepEqual(rebuilt[2].playerIds, ids('g'))
}

// ---------------------------------------------------------------------------
// 15) withCaptainName / toQueue hygiene after rotations
// ---------------------------------------------------------------------------
{
  const t = fieldTeam('cap', ids('z9', 'z1'), 3, 2, 2)
  const named = withCaptainName(t, [{ id: 'z9', name: 'Zeca' }, { id: 'z1', name: 'Ana' }])
  assert.equal(named.name, 'Time Zeca')
  const queued = toQueue(named)
  assert.equal(queued.consecutiveWins, 0)
  assert.equal(queued.stintGames, 0)
  assert.equal(queued.fieldEnteredAt, 0)
}

// ---------------------------------------------------------------------------
// 16) All three form modes partition the roster with no dupes / no missing
// ---------------------------------------------------------------------------
{
  const roster = Array.from({ length: 16 }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
  }))
  const modes: TeamFormMode[] = ['random', 'alternate', 'arrival']
  for (const mode of modes) {
    const formed = formTeams(roster, ppt, mode)
    assert.equal(formed[0].playerIds.length, ppt, `${mode} sideA size`)
    assert.equal(formed[1].playerIds.length, ppt, `${mode} sideB size`)
    const flat = formed.flatMap((team) => team.playerIds).sort()
    assert.deepEqual(
      flat,
      roster.map((p) => p.id).sort(),
      `${mode} must keep every player exactly once`,
    )
    assert.equal(new Set(flat).size, flat.length, `${mode} no dupes`)
  }

  const byArrival = formTeams(roster, ppt, 'arrival')
  assert.deepEqual(byArrival[0].playerIds, ids('p0', 'p1', 'p2', 'p3', 'p4'))
  assert.deepEqual(byArrival[1].playerIds, ids('p5', 'p6', 'p7', 'p8', 'p9'))
  assert.deepEqual(byArrival[2].playerIds, ids('p10', 'p11', 'p12', 'p13', 'p14'))
  assert.deepEqual(byArrival[3].playerIds, ids('p15'))
}

// ---------------------------------------------------------------------------
// 17) Arrival form → win → draw keeps invariants and stint match numbers
// ---------------------------------------------------------------------------
{
  const roster = Array.from({ length: 15 }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
  }))
  const formed = formTeams(roster, ppt, 'arrival')
  let match: Match = {
    sideA: enterField(formed[0], 1),
    sideB: enterField(formed[1], 2),
  }
  let queue = formed.slice(2)

  // First match: UI hides "1ª partida" (stintGames 0 → display only from 2nd)
  assert.equal(currentStintMatchNumber(match.sideA), 1)
  assert.equal(match.sideA.stintGames, 0)

  let after = applyRound(match, queue, resolveWin(match.sideA, match.sideB), ppt, roster)
  assert.equal(after.kind, 'rotate')
  assert.ok(after.match)
  assert.equal(after.match!.sideA.stintGames, 1)
  assert.equal(currentStintMatchNumber(after.match!.sideA), 2)
  assert.deepEqual(after.match!.sideA.playerIds, formed[0].playerIds)
  assert.deepEqual(after.match!.sideB.playerIds, formed[2].playerIds)
  assertNoDupes(after.match!, after.queue, 'arrival-win1')
  assert.equal(allIds(after.match!, after.queue).length, roster.length)

  match = after.match!
  queue = after.queue

  // Second win: still staying, now 3ª partida on the field
  after = applyRound(match, queue, resolveWin(match.sideA, match.sideB), ppt, roster)
  assert.ok(after.match)
  assert.equal(after.match!.sideA.consecutiveWins, 2)
  assert.equal(after.match!.sideA.stintGames, 2)
  assert.equal(currentStintMatchNumber(after.match!.sideA), 3)

  match = after.match!
  queue = after.queue

  // Draw with B as next: both leave; winner streak resets on departing sides
  after = applyRound(match, queue, resolveDraw(match.sideA, match.sideB, 'B'), ppt, roster)
  assert.ok(after.match)
  assert.equal(after.match!.sideA.consecutiveWins, 0)
  assert.equal(after.match!.sideB.consecutiveWins, 0)
  assert.equal(after.match!.sideA.stintGames, 0)
  assert.equal(after.match!.sideB.stintGames, 0)
  assert.equal(after.match!.sideA.playerIds.length, ppt)
  assert.equal(after.match!.sideB.playerIds.length, ppt)
  assertNoDupes(after.match!, after.queue, 'arrival-draw')
  assert.equal(allIds(after.match!, after.queue).length, roster.length)
}

// ---------------------------------------------------------------------------
// 18) 6-a-side: arrival + short próximo packing + long win streak stay
// ---------------------------------------------------------------------------
{
  const size = 6
  const roster = Array.from({ length: 20 }, (_, i) => ({
    id: `s${i}`,
    name: `S${i}`,
  }))
  const formed = formTeams(roster, size, 'arrival')
  assert.deepEqual(formed[0].playerIds, ids('s0', 's1', 's2', 's3', 's4', 's5'))
  assert.deepEqual(formed[1].playerIds, ids('s6', 's7', 's8', 's9', 's10', 's11'))

  let match: Match = {
    sideA: enterField(formed[0], 1),
    sideB: enterField(formed[1], 2),
  }
  let queue = [
    team('short', ids('s12', 's13', 's14')),
    team('full', ids('s15', 's16', 's17', 's18', 's19', 's19b')),
  ]
  const nightRoster = playersFor(
    ...match.sideA.playerIds,
    ...match.sideB.playerIds,
    ...flattenQueuePlayerIds(queue),
  )

  // Win: short door absorbs from full behind
  let after = applyRound(match, queue, resolveWin(match.sideA, match.sideB), size, nightRoster)
  assert.equal(after.kind, 'rotate')
  assert.ok(after.match)
  assert.equal(after.match!.sideA.id, match.sideA.id)
  assert.equal(after.match!.sideB.playerIds.length, size)
  assert.deepEqual(
    after.match!.sideB.playerIds,
    ids('s12', 's13', 's14', 's15', 's16', 's17'),
  )
  assertNoDupes(after.match!, after.queue, '6aside-pack')

  // Keep winning past 3 — still rotate, never double-rotate
  for (let n = 2; n <= 5; n += 1) {
    match = after.match!
    queue = after.queue
    const beforeId = match.sideA.id
    after = applyRound(match, queue, resolveWin(match.sideA, match.sideB), size, nightRoster)
    assert.equal(after.kind, 'rotate', `win #${n} must stay on field`)
    assert.ok(after.match)
    assert.equal(after.match!.sideA.id, beforeId)
    assert.equal(after.match!.sideA.consecutiveWins, n)
    assert.equal(after.match!.sideA.stintGames, n)
    assert.equal(currentStintMatchNumber(after.match!.sideA), n + 1)
    assertNoDupes(after.match!, after.queue, `6aside-win-${n}`)
  }
}

// ---------------------------------------------------------------------------
// 19) Empate A-next vs B-next swaps who feeds the pack first
// ---------------------------------------------------------------------------
{
  const sideA = fieldTeam('a', ids('a1', 'a2', 'a3', 'a4', 'a5'), 1, 3, 3)
  const sideB = fieldTeam('b', ids('b1', 'b2', 'b3', 'b4', 'b5'), 2, 0, 1)
  const queue = [team('scrap', ids('s1', 's2'))]
  const roster = playersFor(
    ...sideA.playerIds,
    ...sideB.playerIds,
    ...flattenQueuePlayerIds(queue),
  )

  const aFirst = resolveDrawTeams(
    queue,
    resolveDraw(sideA, sideB, 'A').frontDeparting,
    resolveDraw(sideA, sideB, 'A').endDeparting,
    ppt,
    roster,
  )
  const bFirst = resolveDrawTeams(
    queue,
    resolveDraw(sideA, sideB, 'B').frontDeparting,
    resolveDraw(sideA, sideB, 'B').endDeparting,
    ppt,
    roster,
  )
  assert.equal(aFirst.ok, true)
  assert.equal(bFirst.ok, true)
  if (aFirst.ok && bFirst.ok) {
    // scrap + priority side fill sideA
    assert.deepEqual(aFirst.sideA.playerIds, ids('s1', 's2', 'a1', 'a2', 'a3'))
    assert.deepEqual(bFirst.sideA.playerIds, ids('s1', 's2', 'b1', 'b2', 'b3'))
    assert.notDeepEqual(aFirst.sideA.playerIds, bFirst.sideA.playerIds)
  }
}

// ---------------------------------------------------------------------------
// 20) Loser after win is never still on the field
// ---------------------------------------------------------------------------
{
  const sideA = fieldTeam('a', ids('a1', 'a2', 'a3', 'a4', 'a5'), 1)
  const sideB = fieldTeam('b', ids('b1', 'b2', 'b3', 'b4', 'b5'), 2)
  const queue = [team('c', ids('c1', 'c2', 'c3', 'c4', 'c5'))]
  const roster = playersFor(
    ...sideA.playerIds,
    ...sideB.playerIds,
    ...flattenQueuePlayerIds(queue),
  )
  const after = applyRound({ sideA, sideB }, queue, resolveWin(sideA, sideB), ppt, roster)
  assert.ok(after.match)
  for (const id of sideB.playerIds) {
    assert.equal(
      after.match!.sideA.playerIds.includes(id) || after.match!.sideB.playerIds.includes(id),
      false,
      `${id} loser must leave the field`,
    )
    assert.ok(
      flattenQueuePlayerIds(after.queue).includes(id),
      `${id} loser must be in the queue`,
    )
  }
}

// ---------------------------------------------------------------------------
// 21) Side B wins: B becomes staying sideA with stint/wins incremented
// ---------------------------------------------------------------------------
{
  const sideA = fieldTeam('a', ids('a1', 'a2', 'a3', 'a4', 'a5'), 1, 2, 2)
  const sideB = fieldTeam('b', ids('b1', 'b2', 'b3', 'b4', 'b5'), 2, 0, 0)
  const queue = [team('c', ids('c1', 'c2', 'c3', 'c4', 'c5'))]
  const roster = playersFor(
    ...sideA.playerIds,
    ...sideB.playerIds,
    ...flattenQueuePlayerIds(queue),
  )
  const after = applyRound({ sideA, sideB }, queue, resolveWin(sideB, sideA), ppt, roster)
  assert.equal(after.kind, 'rotate')
  assert.ok(after.match)
  assert.equal(after.match!.sideA.id, 'b')
  assert.equal(after.match!.sideA.consecutiveWins, 1)
  assert.equal(after.match!.sideA.stintGames, 1)
  assert.equal(currentStintMatchNumber(after.match!.sideA), 2)
  assert.deepEqual(after.match!.sideB.playerIds, ids('c1', 'c2', 'c3', 'c4', 'c5'))
  for (const id of sideA.playerIds) {
    assert.ok(flattenQueuePlayerIds(after.queue).includes(id), `${id} loser A in queue`)
  }
  assertNoDupes(after.match!, after.queue, 'b-wins')
}

// ---------------------------------------------------------------------------
// 22) Empty queue + win: loser is the only pack → comes right back up
// ---------------------------------------------------------------------------
{
  const sideA = fieldTeam('a', ids('a1', 'a2', 'a3', 'a4', 'a5'), 1, 1, 1)
  const sideB = fieldTeam('b', ids('b1', 'b2', 'b3', 'b4', 'b5'), 2)
  const queue: Team[] = []
  const roster = playersFor(...sideA.playerIds, ...sideB.playerIds)
  const after = applyRound({ sideA, sideB }, queue, resolveWin(sideA, sideB), ppt, roster)
  assert.equal(after.kind, 'rotate')
  assert.ok(after.match)
  assert.equal(after.match!.sideA.id, 'a')
  assert.equal(after.match!.sideA.consecutiveWins, 2)
  assert.deepEqual(after.match!.sideB.playerIds, ids('b1', 'b2', 'b3', 'b4', 'b5'))
  assert.equal(after.queue.length, 0)
  assertNoDupes(after.match!, after.queue, 'empty-queue-win')
}

// ---------------------------------------------------------------------------
// 23) currentStintMatchNumber: 1ª partida is stintGames 0; UI shows from 2ª
// ---------------------------------------------------------------------------
{
  assert.equal(currentStintMatchNumber({ stintGames: 0 }), 1)
  assert.equal(currentStintMatchNumber({ stintGames: 1 }), 2)
  assert.equal(currentStintMatchNumber({ stintGames: 2 }), 3)
  assert.equal(currentStintMatchNumber({ stintGames: 9 }), 10)
}

console.log('racha.scenarios.test.ts: ok')
