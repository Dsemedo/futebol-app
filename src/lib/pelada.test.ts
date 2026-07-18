import assert from 'node:assert/strict'
import {
  assignToQueue,
  canDrawTeams,
  formatClock,
  formTeams,
  nextTeamName,
  shuffle,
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
  { id: 'a', name: 'Time A', playerIds: ['1', '2', '3', '4', '5'] },
  { id: 'b', name: 'Time B', playerIds: ['6', '7', '8', '9', '10'] },
  { id: 'c', name: 'Time C', playerIds: ['11', '12'] },
]
const queue = [baseTeams[2]]

const fill = assignToQueue(queue, baseTeams, '13', 5)
assert.equal(fill.created, false)
assert.equal(fill.targetName, 'Time C')
assert.equal(fill.queue[0].playerIds.length, 3)

const filledC: Team = { ...fill.queue[0] }
const allFilled = fill.teams
const openNew = assignToQueue([], allFilled, '99', 5)
assert.equal(openNew.created, true)
assert.equal(openNew.targetName, nextTeamName(allFilled))
assert.equal(openNew.queue.length, 1)
assert.deepEqual(openNew.queue[0].playerIds, ['99'])

// Fill next team first, then the one after
let q: Team[] = [
  { id: 'n1', name: 'Time C', playerIds: ['c1', 'c2'] },
  { id: 'n2', name: 'Time D', playerIds: ['d1'] },
]
let all: Team[] = [...q]
for (const id of ['x1', 'x2', 'x3', 'x4', 'y1']) {
  const result = assignToQueue(q, all, id, 5)
  q = result.queue
  all = result.teams
}
assert.equal(q[0].playerIds.length, 5)
assert.equal(q[1].playerIds.length, 3)
assert.ok(q[0].playerIds.includes('x3'))
assert.ok(q[1].playerIds.includes('y1'))
assert.ok(!q[0].playerIds.includes('y1'))

// unused var guard
assert.equal(filledC.name, 'Time C')

console.log('pelada.test.ts: ok')
