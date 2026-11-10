import assert from 'node:assert/strict'
import {
  fillFieldSlot,
  leaveFromField,
  normalizeMatchSwaps,
  revertMatchSwaps,
  swapPlayers,
  type Lineup,
} from './lineup'
import { queueTeam, withCaptainName } from './racha'
import type { MatchSwap, Player } from '../types'

const names = ['Zeca', 'Beto', 'Caio', 'Duda', 'Edu', 'Ana', 'Fabi', 'Gui', 'Joca', 'Igor', 'Hugo', 'Lia', 'Marcos', 'Nina', 'Otavio', 'Paulo', 'Rui']
const players: Player[] = names.map((name) => ({ id: name.toLowerCase(), name }))
const ids = (list: string) => list.split(',')

function base(): Lineup & { players: Player[]; playersPerTeam: number } {
  const team = (id: string, members: string) => withCaptainName(queueTeam(id, '', ids(members)), players)
  return {
    players,
    playersPerTeam: 5,
    match: {
      sideA: team('A', 'zeca,beto,caio,duda,edu'),
      sideB: team('B', 'ana,fabi,gui,joca,igor'),
    },
    queue: [team('q1', 'hugo,lia,marcos,nina,otavio'), team('q2', 'paulo,rui')],
  }
}

const everyone = (l: Lineup) => [
  ...l.match.sideA.playerIds,
  ...l.match.sideB.playerIds,
  ...l.queue.flatMap((team) => team.playerIds),
]
const sizes = (l: Lineup) => [
  l.match.sideA.playerIds.length,
  l.match.sideB.playerIds.length,
  ...l.queue.map((team) => team.playerIds.length),
]
const shape = (l: Lineup) => ({
  a: l.match.sideA.playerIds.join(','),
  b: l.match.sideB.playerIds.join(','),
  q: l.queue.map((team) => `${team.id}:${team.playerIds.join(',')}`),
})

// Field player for someone from the next team: they trade places.
{
  const r = swapPlayers(base(), 'zeca', 'hugo')
  assert.equal(r.ok, true)
  if (!r.ok) throw new Error()
  assert.equal(r.match.sideA.playerIds.join(','), 'beto,caio,duda,edu,hugo')
  assert.equal(r.queue[0].playerIds.join(','), 'lia,marcos,nina,otavio,zeca')
  assert.deepEqual(sizes(r), [5, 5, 5, 2])
  assert.deepEqual(r.outTo, { queuePosition: 0 })
  assert.equal(r.inSide, 'A')
  // The arriving player goes to the end, so the next team is not renamed after him.
  assert.equal(r.queue[0].name, 'Time Lia')
  // The team on the field takes the next teammate's name when its namesake leaves.
  assert.equal(r.match.sideA.name, 'Time Beto')
  assert.deepEqual(r.swap.outHome, { side: 'A', index: 0 })
  assert.deepEqual(r.swap.inHome, { teamId: 'q1', index: 0 })
}

// Between the two field teams.
{
  const r = swapPlayers(base(), 'beto', 'fabi')
  if (!r.ok) throw new Error(r.reason)
  assert.equal(r.match.sideA.playerIds.join(','), 'zeca,caio,duda,edu,fabi')
  assert.equal(r.match.sideB.playerIds.join(','), 'ana,gui,joca,igor,beto')
  assert.equal(r.match.sideA.name, 'Time Zeca')
  assert.equal(r.match.sideB.name, 'Time Ana')
  assert.deepEqual(r.outTo, { side: 'B' })
}

// Rejected swaps.
assert.equal(swapPlayers(base(), 'hugo', 'zeca').ok, false)
assert.equal(swapPlayers(base(), 'zeca', 'beto').ok, false)
assert.equal(swapPlayers(base(), 'zeca', 'ninguem').ok, false)

// Invariants over many random swaps: nobody lost or duplicated, sizes never change.
{
  let seed = 7
  const rand = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed % n
  }
  let lineup: Lineup & { players: Player[]; playersPerTeam: number } = base()
  const start = everyone(lineup).sort()
  const startSizes = sizes(lineup)
  for (let i = 0; i < 300; i += 1) {
    const field = [...lineup.match.sideA.playerIds, ...lineup.match.sideB.playerIds]
    const all = everyone(lineup)
    const r = swapPlayers(lineup, field[rand(field.length)], all[rand(all.length)])
    if (!r.ok) continue
    lineup = { ...lineup, match: r.match, queue: r.queue }
    assert.deepEqual(everyone(lineup).slice().sort(), start)
    assert.deepEqual(sizes(lineup), startSizes)
  }
}

// "Só nesta partida": reverting puts everyone exactly where they were.
{
  const start = base()
  const first = swapPlayers(start, 'caio', 'lia')
  if (!first.ok) throw new Error(first.reason)
  const afterFirst = { ...start, match: first.match, queue: first.queue }
  const second = swapPlayers(afterFirst, 'beto', 'fabi')
  if (!second.ok) throw new Error(second.reason)
  const afterBoth = { ...start, match: second.match, queue: second.queue }
  const reverted = revertMatchSwaps(afterBoth, [first.swap, second.swap])
  assert.deepEqual(shape(reverted), shape(start))
  assert.equal(reverted.queue[0].name, 'Time Hugo')

  // Only the match swap is reverted; a permanent one stays.
  const onlyFirst = revertMatchSwaps(afterBoth, [first.swap])
  assert.equal(onlyFirst.match.sideA.playerIds.includes('caio'), true)
  assert.equal(onlyFirst.match.sideB.playerIds.includes('beto'), true)
  assert.equal(onlyFirst.queue[0].playerIds.join(','), 'hugo,lia,marcos,nina,otavio')

  // Someone in a pending swap left the racha: that swap is skipped, nothing breaks.
  const gone = revertMatchSwaps(
    { ...afterFirst, match: { ...afterFirst.match, sideA: { ...afterFirst.match.sideA, playerIds: afterFirst.match.sideA.playerIds.filter((id) => id !== 'lia') } } },
    [first.swap],
  )
  assert.equal(everyone(gone).includes('caio'), true)
}

// Leaving the racha with a replacement from a complete next team keeps it complete.
{
  const r = leaveFromField(base(), 'duda', 'hugo')
  if (!r.ok) throw new Error(r.reason)
  assert.equal(r.match.sideA.playerIds.join(','), 'zeca,beto,caio,edu,hugo')
  assert.equal(r.queue[0].playerIds.join(','), 'lia,marcos,nina,otavio,paulo')
  assert.equal(r.queue[1].playerIds.join(','), 'rui')
  assert.equal(r.queue[0].id, 'q1')
  assert.equal(r.players.some((p) => p.id === 'duda'), false)
  assert.equal(r.side, 'A')
}

// Leaving without a replacement: the team plays short.
{
  const r = leaveFromField(base(), 'joca', null)
  if (!r.ok) throw new Error(r.reason)
  assert.equal(r.match.sideB.playerIds.length, 4)
  assert.deepEqual(sizes(r).slice(2), [5, 2])
  assert.equal(leaveFromField(base(), 'hugo', null).ok, false)
  assert.equal(leaveFromField(base(), 'joca', 'beto').ok, false)
}

// Completing a short team pulls the queue forward.
{
  const short = leaveFromField(base(), 'joca', null)
  if (!short.ok) throw new Error(short.reason)
  const lineup = { ...base(), players: short.players, match: short.match, queue: short.queue }
  const r = fillFieldSlot(lineup, 'B', 'marcos')
  if (!r.ok) throw new Error(r.reason)
  assert.equal(r.match.sideB.playerIds.length, 5)
  assert.equal(r.match.sideB.playerIds.at(-1), 'marcos')
  assert.equal(r.queue[0].playerIds.join(','), 'hugo,lia,nina,otavio,paulo')
  assert.equal(fillFieldSlot(base(), 'A', 'hugo').ok, false)
  assert.equal(fillFieldSlot(lineup, 'B', 'zeca').ok, false)

  // Coming from an incomplete team: that team just shrinks, nobody else moves.
  const fromLast = fillFieldSlot(lineup, 'B', 'rui')
  if (!fromLast.ok) throw new Error(fromLast.reason)
  assert.equal(fromLast.queue[0].playerIds.join(','), 'hugo,lia,marcos,nina,otavio')
  assert.equal(fromLast.queue[1].playerIds.join(','), 'paulo')
}

// Synced data is untrusted.
{
  const good: MatchSwap = { outId: 'a', inId: 'b', outHome: { side: 'A', index: 0 }, inHome: { teamId: 'q1', index: 2 } }
  const cleaned = normalizeMatchSwaps([
    good,
    { ...good, outHome: { side: 'C', index: 0 } },
    { ...good, inHome: { teamId: 'q1', index: -1 } },
    { outId: 1, inId: 'b' },
    'lixo',
    { ...good, outHome: { side: 'A', index: 0, extra: '<script>' } },
  ])
  assert.equal(cleaned.length, 2)
  assert.deepEqual(cleaned[1].outHome, { side: 'A', index: 0 })
  assert.deepEqual(normalizeMatchSwaps(null), [])
}

console.log('lineup.test.ts: ok')
