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
} from './pelada'
import type { Player, Team } from '../types'

const players: Player[] = Array.from({ length: 12 }, (_, i) => ({
  id: `p${i}`,
  name: `Jogador ${i + 1}`,
}))

assert.equal(canDrawTeams(9, 5), false)
assert.equal(canDrawTeams(10, 5), true)

const teams = formTeams(players, 5)
assert.equal(teams.length, 3)
assert.equal(teams[0].playerIds.length, 5)
assert.equal(teams[1].playerIds.length, 5)
assert.equal(teams[2].playerIds.length, 2)

const ids = teams.flatMap((team) => team.playerIds).sort()
assert.deepEqual(ids, players.map((p) => p.id).sort())

const sample = [1, 2, 3, 4, 5, 6, 7, 8]
assert.equal(shuffle(sample).length, sample.length)
assert.deepEqual([...shuffle(sample)].sort(), [...sample].sort())

assert.equal(formatClock(7 * 60), '07:00')
assert.equal(formatClock(65), '01:05')
assert.equal(formatClock(0), '00:00')

const baseTeams: Team[] = [
  queueTeam('a', 'Time A', ['1', '2', '3', '4', '5']),
  queueTeam('b', 'Time B', ['6', '7', '8', '9', '10']),
  queueTeam('c', 'Time C', ['11', '12']),
]
const queue = [baseTeams[2]]

const fill = assignToQueue(queue, baseTeams, '13', 5)
assert.equal(fill.created, false)
assert.equal(fill.targetName, 'Time C')
assert.equal(fill.queue[0].playerIds.length, 3)

const allFilled = fill.teams
const openNew = assignToQueue([], allFilled, '99', 5)
assert.equal(openNew.created, true)
assert.equal(openNew.targetName, nextTeamName(allFilled))
assert.equal(openNew.queue.length, 1)
assert.deepEqual(openNew.queue[0].playerIds, ['99'])

let q: Team[] = [
  queueTeam('n1', 'Time C', ['c1', 'c2']),
  queueTeam('n2', 'Time D', ['d1']),
]
let all: Team[] = [...q]
for (const id of ['x1', 'x2', 'x3', 'x4', 'y1']) {
  const result = assignToQueue(q, all, id, 5)
  q = result.queue
  all = result.teams
}
assert.equal(q[0].playerIds.length, 5)
assert.equal(q[1].playerIds.length, 3)

const departing = queueTeam('dep', 'Time A', ['a1', 'a2', 'a3', 'a4', 'a5'])
const completeQueue = [queueTeam('c1', 'Time C', ['c1', 'c2', 'c3', 'c4', 'c5'])]
const normal = takeNextChallenger(completeQueue, departing, 5, 3, 'end')
assert.equal(normal.next?.id, 'c1')
assert.equal(normal.queue.at(-1)?.id, 'dep')

const frontPlace = takeNextChallenger(completeQueue, departing, 5, 3, 'front')
assert.equal(frontPlace.queue[0]?.id, 'dep')

const mixedQueue = [
  queueTeam('out', 'Time C', ['o1', 'o2']),
  queueTeam('nxt', 'Time D', ['d1', 'd2', 'd3', 'd4', 'd5']),
]
const merged = takeNextChallenger(mixedQueue, departing, 5, 4, 'end')
assert.ok(merged.next)
assert.deepEqual(merged.next?.playerIds, ['o1', 'o2', 'd1', 'd2', 'd3'])

// Draw: team that just came in (played less) leaves
const veteran = enterField(queueTeam('v', 'Veterano', ['1', '2', '3', '4', '5']), 1)
veteran.consecutiveWins = 1
veteran.stintGames = 1
const newcomer = enterField(queueTeam('n', 'Recem', ['6', '7', '8', '9', '10']), 2)
const drawPick = pickDrawLeaving(veteran, newcomer)
assert.equal(drawPick.leaving.id, 'n')
assert.equal(drawPick.staying.id, 'v')
assert.equal(drawPick.reason, 'played-less')

// Draw on third game: streaking team leaves to end even if they played more
const onThird = { ...veteran, consecutiveWins: 2, stintGames: 2 }
const thirdDraw = pickDrawLeaving(onThird, newcomer)
assert.equal(thirdDraw.leaving.id, 'v')
assert.equal(thirdDraw.reason, 'third-game')

const win1 = resolveWin(veteran, newcomer)
assert.equal(win1.departingPlacement, 'end')
assert.equal(win1.staying.consecutiveWins, 2)

const win3 = resolveWin({ ...veteran, consecutiveWins: 2, stintGames: 2 }, newcomer)
assert.equal(win3.departingPlacement, 'front')
assert.equal(win3.departing.id, 'v')
assert.equal(win3.staying.id, 'n')

const drawRes = resolveDraw(veteran, newcomer)
assert.equal(drawRes.departingPlacement, 'end')
assert.equal(drawRes.departing.id, 'n')

assert.equal(toQueue(win3.staying).fieldEnteredAt, 0)

console.log('pelada.test.ts: ok')
