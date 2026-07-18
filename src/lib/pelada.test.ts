import assert from 'node:assert/strict'
import {
  assignToQueue,
  canDrawTeams,
  enterField,
  formatClock,
  formTeams,
  nextTeamName,
  pickDrawLeaving,
  placeTeamAtFront,
  queueTeam,
  enterFieldSlot,
  hasFieldVacancy,
  removeFieldPlayer,
  resolveDraw,
  resolveDrawTeams,
  resolveWin,
  shuffle,
  takeNextChallenger,
  toQueue,
  whoPlayedLess,
} from './pelada'
import type { Player, Team } from '../types'

const players: Player[] = Array.from({ length: 12 }, (_, i) => ({
  id: `p${i}`,
  name: `Jogador ${i + 1}`,
}))

assert.equal(canDrawTeams(9, 5), false)
assert.equal(canDrawTeams(10, 5), true)

// Initial draw: only first 10 of 12 enter the raffle; last 2 wait in order.
const teams = formTeams(players, 5)
assert.equal(teams.length, 3)
assert.equal(teams[0].playerIds.length, 5)
assert.equal(teams[1].playerIds.length, 5)
assert.deepEqual(teams[2].playerIds, ['p10', 'p11'])
const fieldIds = new Set([...teams[0].playerIds, ...teams[1].playerIds])
assert.equal(fieldIds.size, 10)
for (const id of ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9']) {
  assert.ok(fieldIds.has(id))
}
assert.ok(!fieldIds.has('p10'))
assert.ok(!fieldIds.has('p11'))

const sixAside = formTeams(
  Array.from({ length: 14 }, (_, i) => ({ id: `s${i}`, name: `S${i}` })),
  6,
)
assert.equal(sixAside.length, 3)
assert.equal(sixAside[0].playerIds.length, 6)
assert.equal(sixAside[1].playerIds.length, 6)
assert.deepEqual(sixAside[2].playerIds, ['s12', 's13'])

assert.equal(formatClock(7 * 60), '07:00')
assert.equal(formatClock(0), '00:00')

const sample = [1, 2, 3, 4, 5]
assert.deepEqual([...shuffle(sample)].sort(), [...sample].sort())

const baseTeams: Team[] = [
  queueTeam('a', 'Time A', ['1', '2', '3', '4', '5']),
  queueTeam('b', 'Time B', ['6', '7', '8', '9', '10']),
  queueTeam('c', 'Time C', ['11', '12']),
]
const fill = assignToQueue([baseTeams[2]], baseTeams, '13', 5)
assert.equal(fill.queue[0].playerIds.length, 3)
assert.equal(assignToQueue([], fill.teams, '99', 5).targetName, nextTeamName(fill.teams))

const departing = queueTeam('dep', 'Time A', ['a1', 'a2', 'a3', 'a4', 'a5'])
const completeQueue = [queueTeam('c1', 'Time C', ['c1', 'c2', 'c3', 'c4', 'c5'])]
const frontPromoted = takeNextChallenger(completeQueue, departing, 5, 3, 'front')
assert.equal(frontPromoted.next?.id, 'dep')
assert.equal(frontPromoted.queue[0]?.id, 'c1')

const veteran = enterField(queueTeam('v', 'Veterano', ['1', '2', '3', '4', '5']), 1)
veteran.consecutiveWins = 1
veteran.stintGames = 1
const newcomer = enterField(queueTeam('n', 'Recem', ['6', '7', '8', '9', '10']), 2)

assert.equal(whoPlayedLess(veteran, newcomer).id, 'n')

const drawPick = pickDrawLeaving(veteran, newcomer)
assert.equal(drawPick.lessPlayed.id, 'n')
assert.equal(drawPick.other.id, 'v')
assert.equal(drawPick.bothLeave, true)

// Manual empate: organizer picks who is next in the queue.
const drawRes = resolveDraw(veteran, newcomer, 'A')
assert.equal(drawRes.kind, 'double-rotate')
if (drawRes.kind === 'double-rotate') {
  assert.equal(drawRes.frontDeparting.id, 'v')
  assert.equal(drawRes.endDeparting.id, 'n')
}

const drawResB = resolveDraw(veteran, newcomer, 'B')
assert.equal(drawResB.kind, 'double-rotate')
if (drawResB.kind === 'double-rotate') {
  assert.equal(drawResB.frontDeparting.id, 'n')
  assert.equal(drawResB.endDeparting.id, 'v')
}

const win3 = resolveWin({ ...veteran, consecutiveWins: 2, stintGames: 2 }, newcomer)
assert.equal(win3.kind, 'rotate')
if (win3.kind === 'rotate') {
  assert.equal(win3.departingPlacement, 'front')
  assert.equal(win3.departing.id, 'v')
}

assert.equal(toQueue(veteran).fieldEnteredAt, 0)

// placeTeamAtFront still used for 3-win front placement.
const incompleteOutside = queueTeam('out', 'Time C', ['c1', 'c2', 'c3'])
const fromField = queueTeam('a', 'Time A', ['a1', 'a2', 'a3', 'a4', 'a5'])
const mergedQueue = placeTeamAtFront([incompleteOutside], fromField, 5)
assert.deepEqual(mergedQueue[0].playerIds, ['c1', 'c2', 'c3', 'a1', 'a2'])
assert.deepEqual(mergedQueue[1].playerIds, ['a3', 'a4', 'a5'])

// Empate: complete outside + incomplete(2), times of 6.
// Chosen order A then B → field = complete C, then D(2)+A(4); queue = A(2)+B(4), B(2).
const teamC = queueTeam('c', 'Time C', ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'])
const teamD = queueTeam('d', 'Time D', ['d1', 'd2'])
const teamA = queueTeam('a', 'Time A', ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'])
const teamB = queueTeam('b', 'Time B', ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'])
const drawFull = resolveDrawTeams([teamC, teamD], teamA, teamB, 6)
assert.equal(drawFull.ok, true)
if (drawFull.ok) {
  assert.deepEqual(drawFull.sideA.playerIds, ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'])
  assert.deepEqual(drawFull.sideB.playerIds, ['d1', 'd2', 'a1', 'a2', 'a3', 'a4'])
  assert.equal(drawFull.queue.length, 2)
  assert.deepEqual(drawFull.queue[0].playerIds, ['a5', 'a6', 'b1', 'b2', 'b3', 'b4'])
  assert.deepEqual(drawFull.queue[1].playerIds, ['b5', 'b6'])
}

// Empate: only incomplete outside (2), times of 6.
// Field1 = D(2)+A(4); Field2 = A(2)+B(4); queue = B(2).
const drawOnlyIncomplete = resolveDrawTeams([teamD], teamA, teamB, 6)
assert.equal(drawOnlyIncomplete.ok, true)
if (drawOnlyIncomplete.ok) {
  assert.deepEqual(drawOnlyIncomplete.sideA.playerIds, [
    'd1',
    'd2',
    'a1',
    'a2',
    'a3',
    'a4',
  ])
  assert.deepEqual(drawOnlyIncomplete.sideB.playerIds, [
    'a5',
    'a6',
    'b1',
    'b2',
    'b3',
    'b4',
  ])
  assert.deepEqual(drawOnlyIncomplete.queue[0].playerIds, ['b5', 'b6'])
}

// Mid-game: remove from field (off the day's list), then bench enters the open slot.
const subPlayers = [
  { id: 'f1', name: 'Campo1' },
  { id: 'f2', name: 'Campo2' },
  { id: 'b1', name: 'Banco1' },
]
const subMatch = {
  sideA: queueTeam('ta', 'Time A', ['f1']),
  sideB: queueTeam('tb', 'Time B', ['f2']),
}
const subQueue = [queueTeam('tc', 'Time C', ['b1'])]
const removed = removeFieldPlayer(
  { players: subPlayers, match: subMatch, queue: subQueue },
  'f1',
)
assert.equal(removed.ok, true)
if (removed.ok) {
  assert.ok(!removed.players.some((p) => p.id === 'f1'))
  assert.deepEqual(removed.match.sideA.playerIds, [])
  assert.equal(hasFieldVacancy(removed.match, 1), true)
  const entered = enterFieldSlot(
    {
      players: removed.players,
      match: removed.match,
      queue: removed.queue,
      playersPerTeam: 1,
    },
    'b1',
    removed.side,
  )
  assert.equal(entered.ok, true)
  if (entered.ok) {
    assert.deepEqual(entered.match.sideA.playerIds, ['b1'])
    assert.equal(entered.queue.length, 0)
  }
}

console.log('pelada.test.ts: ok')
