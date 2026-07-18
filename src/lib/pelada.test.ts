import assert from 'node:assert/strict'
import {
  assignToQueue,
  canDrawTeams,
  enterField,
  formatClock,
  formTeams,
  nextTeamName,
  pickDrawLeaving,
  queueTeam,
  resolveDraw,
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
assert.equal(takeNextChallenger(completeQueue, departing, 5, 3, 'front').queue[0]?.id, 'dep')

const veteran = enterField(queueTeam('v', 'Veterano', ['1', '2', '3', '4', '5']), 1)
veteran.consecutiveWins = 1
veteran.stintGames = 1
const newcomer = enterField(queueTeam('n', 'Recem', ['6', '7', '8', '9', '10']), 2)

assert.equal(whoPlayedLess(veteran, newcomer).id, 'n')

const drawPick = pickDrawLeaving(veteran, newcomer)
assert.equal(drawPick.lessPlayed.id, 'n')
assert.equal(drawPick.other.id, 'v')
assert.equal(drawPick.bothLeave, true)

const drawRes = resolveDraw(veteran, newcomer)
assert.equal(drawRes.kind, 'double-rotate')
if (drawRes.kind === 'double-rotate') {
  assert.equal(drawRes.frontDeparting.id, 'n')
  assert.equal(drawRes.endDeparting.id, 'v')
}

// First game for both (no prior win): only who played less leaves to the front
const freshA = enterField(queueTeam('fa', 'A', ['1', '2', '3', '4', '5']), 1)
const freshB = enterField(queueTeam('fb', 'B', ['6', '7', '8', '9', '10']), 2)
const firstDraw = resolveDraw(freshA, freshB)
assert.equal(firstDraw.kind, 'rotate')
if (firstDraw.kind === 'rotate') {
  assert.equal(firstDraw.departingPlacement, 'front')
  assert.equal(firstDraw.departing.id, 'fb')
  assert.equal(firstDraw.staying.id, 'fa')
}

const win3 = resolveWin({ ...veteran, consecutiveWins: 2, stintGames: 2 }, newcomer)
assert.equal(win3.kind, 'rotate')
if (win3.kind === 'rotate') {
  assert.equal(win3.departingPlacement, 'front')
  assert.equal(win3.departing.id, 'v')
}

assert.equal(toQueue(veteran).fieldEnteredAt, 0)

console.log('pelada.test.ts: ok')
