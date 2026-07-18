import assert from 'node:assert/strict'
import { canDrawTeams, formTeams, shuffle } from './pelada'
import type { Player } from '../types'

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

console.log('pelada.test.ts: ok')
