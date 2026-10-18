import assert from 'node:assert/strict'
import {
  assignToQueue,
  canDrawTeams,
  currentStintMatchNumber,
  enterField,
  enterFieldSlot,
  formatClock,
  formTeams,
  flattenQueuePlayerIds,
  hasFieldVacancy,
  pickDrawLeaving,
  placeTeamAtFront,
  queueTeam,
  removeFieldPlayer,
  reorderQueuePlayerIds,
  resolveDraw,
  resolveDrawTeams,
  resolveWin,
  returnFieldLoans,
  shuffle,
  takeNextChallenger,
  teamNameFromCaptain,
  toQueue,
  whoPlayedLess,
} from './racha'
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
assert.deepEqual(teams[2].playerIds, ['p10', 'p11'])
assert.equal(teams[2].name, 'Time Jogador 11')
assert.equal(
  teamNameFromCaptain(players, teams[0].playerIds),
  `Time ${players.find((p) => p.id === teams[0].playerIds[0])!.name}`,
)

const sixAside = formTeams(
  Array.from({ length: 14 }, (_, i) => ({ id: `s${i}`, name: `S${i}` })),
  6,
)
assert.equal(sixAside.length, 3)
assert.deepEqual(sixAside[2].playerIds, ['s12', 's13'])

const alt = formTeams(players, 5, 'alternate')
assert.deepEqual(alt[0].playerIds, ['p0', 'p2', 'p4', 'p6', 'p8'])
assert.deepEqual(alt[1].playerIds, ['p1', 'p3', 'p5', 'p7', 'p9'])
assert.deepEqual(alt[2].playerIds, ['p10', 'p11'])
assert.equal(alt[0].name, 'Time Jogador 1')
assert.equal(alt[1].name, 'Time Jogador 2')

const arrival = formTeams(players, 5, 'arrival')
assert.deepEqual(arrival[0].playerIds, ['p0', 'p1', 'p2', 'p3', 'p4'])
assert.deepEqual(arrival[1].playerIds, ['p5', 'p6', 'p7', 'p8', 'p9'])
assert.deepEqual(arrival[2].playerIds, ['p10', 'p11'])
assert.equal(arrival[0].name, 'Time Jogador 1')
assert.equal(arrival[1].name, 'Time Jogador 6')

assert.equal(formatClock(7 * 60), '07:00')
assert.equal(formatClock(0), '00:00')

assert.equal(currentStintMatchNumber({ stintGames: 0 }), 1)
assert.equal(currentStintMatchNumber({ stintGames: 1 }), 2)
assert.equal(currentStintMatchNumber({ stintGames: 2 }), 3)

const sample = [1, 2, 3, 4, 5]
assert.deepEqual([...shuffle(sample)].sort(), [...sample].sort())

const baseTeams: Team[] = [
  queueTeam('a', 'Time A', ['1', '2', '3', '4', '5']),
  queueTeam('b', 'Time B', ['6', '7', '8', '9', '10']),
  queueTeam('c', 'Time C', ['11', '12']),
]
const fillPlayers: Player[] = [
  { id: '11', name: 'Onze' },
  { id: '12', name: 'Doze' },
  { id: '13', name: 'Treze' },
  { id: '99', name: 'Nove Nove' },
]
const fill = assignToQueue([baseTeams[2]], baseTeams, '13', 5, fillPlayers)
assert.equal(fill.queue[0].playerIds.length, 3)
assert.equal(fill.queue[0].name, 'Time Onze')
assert.equal(
  assignToQueue([], fill.teams, '99', 5, fillPlayers).targetName,
  'Time Nove Nove',
)

const departing = queueTeam('dep', 'Time A', ['a1', 'a2', 'a3', 'a4', 'a5'])
const completeQueue = [queueTeam('c1', 'Time C', ['c1', 'c2', 'c3', 'c4', 'c5'])]
const frontPromoted = takeNextChallenger(completeQueue, departing, 5, 3, 'front')
assert.deepEqual(frontPromoted.next?.playerIds, departing.playerIds)
assert.deepEqual(frontPromoted.queue[0]?.playerIds, completeQueue[0].playerIds)

const veteran = enterField(queueTeam('v', 'Veterano', ['1', '2', '3', '4', '5']), 1)
veteran.consecutiveWins = 1
veteran.stintGames = 1
const newcomer = enterField(queueTeam('n', 'Recem', ['6', '7', '8', '9', '10']), 2)

assert.equal(whoPlayedLess(veteran, newcomer).id, 'n')
const drawPick = pickDrawLeaving(veteran, newcomer)
assert.equal(drawPick.bothLeave, true)

const drawRes = resolveDraw(veteran, newcomer, 'A')
assert.equal(drawRes.kind, 'double-rotate')

// 3rd+ straight win: winner still stays; streak only increments (no forced exit).
const win3 = resolveWin({ ...veteran, consecutiveWins: 2, stintGames: 2 }, newcomer)
assert.equal(win3.kind, 'rotate')
if (win3.kind === 'rotate') {
  assert.equal(win3.staying.id, 'v')
  assert.equal(win3.staying.consecutiveWins, 3)
  assert.equal(win3.departing.id, 'n')
  assert.equal(win3.departingPlacement, 'end')
}

const win5 = resolveWin({ ...veteran, consecutiveWins: 4, stintGames: 4 }, newcomer)
assert.equal(win5.kind, 'rotate')
if (win5.kind === 'rotate') {
  assert.equal(win5.staying.consecutiveWins, 5)
}

// Incomplete leftovers from packing must not sit ahead of a complete team that
// was already waiting (the "próximo incompleto / Time PH completo" bug).
const outsideTwo = queueTeam('out', 'Time Gabriel H', ['g1', 'g2'])
const waitingPh = queueTeam('ph', 'Time PH', ['ph1', 'ph2', 'ph3', 'ph4', 'ph5', 'ph6'])
const sideW = queueTeam('w', 'Time W', ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'])
const sideL = queueTeam('l', 'Time L', ['l1', 'l2', 'l3', 'l4', 'l5', 'l6'])
const noBlock = resolveDrawTeams([outsideTwo, waitingPh], sideW, sideL, 6)
assert.equal(noBlock.ok, true)
if (noBlock.ok) {
  assert.equal(noBlock.queue[0]?.id, 'ph')
  assert.equal(noBlock.queue[0]?.playerIds.length, 6)
  assert.ok(noBlock.queue.some((team) => team.playerIds.length < 6))
}

// After a win, fill the short group at the door from the team behind it.
// Time Menezes (4) + 2 from Time Gabriel Henrique (6) go up; próximo is complete.
const doorBug = takeNextChallenger(
  [
    queueTeam('menezes', 'Time Menezes', ['m1', 'm2', 'm3', 'm4']),
    queueTeam('gabriel', 'Time Gabriel Henrique', ['g1', 'g2', 'g3', 'g4', 'g5', 'g6']),
  ],
  queueTeam('loser', 'Time Loser', ['l1', 'l2', 'l3', 'l4', 'l5', 'l6']),
  6,
  3,
  'end',
)
assert.deepEqual(doorBug.next?.playerIds, ['m1', 'm2', 'm3', 'm4', 'g1', 'g2'])
assert.equal(doorBug.next?.playerIds.length, 6)
assert.equal(doorBug.queue[0]?.playerIds.length, 6, 'próximo must be a complete team')
assert.equal(doorBug.queue[doorBug.queue.length - 1]?.playerIds.length, 4)
assert.ok(doorBug.queue.every((team, i, all) => (
  i === all.length - 1 || team.playerIds.length === 6
)))

// Leftovers at the front absorb the next waiting team so the side that goes
// up is complete; remaining queue is packed the same way.
const winPull = takeNextChallenger(
  [
    queueTeam('out', 'Fora', ['o1', 'o2']),
    queueTeam('ph', 'Time PH', ['ph1', 'ph2', 'ph3', 'ph4', 'ph5', 'ph6']),
    queueTeam('x', 'Time X', ['x1', 'x2', 'x3', 'x4', 'x5', 'x6']),
  ],
  queueTeam('dep', 'Saiu', ['d1', 'd2', 'd3', 'd4', 'd5', 'd6']),
  6,
  4,
  'end',
)
assert.deepEqual(winPull.next?.playerIds, ['o1', 'o2', 'ph1', 'ph2', 'ph3', 'ph4'])
assert.equal(winPull.queue[0]?.playerIds.length, 6)
assert.equal(winPull.queue[winPull.queue.length - 1]?.playerIds.length, 2)

const afterWin = takeNextChallenger(
  [
    queueTeam('out', 'Fora', ['o1', 'o2']),
    queueTeam('ph', 'Time PH', ['ph1', 'ph2', 'ph3', 'ph4', 'ph5', 'ph6']),
  ],
  queueTeam('loser', 'Time Loser', ['l1', 'l2', 'l3', 'l4', 'l5', 'l6']),
  6,
  3,
  'end',
)
assert.equal(afterWin.next?.playerIds.length, 6)
assert.equal(afterWin.queue[0]?.playerIds.length, 6)
assert.equal(afterWin.queue[afterWin.queue.length - 1]?.playerIds.length, 2)

const fairWin = takeNextChallenger(
  [
    queueTeam('c', 'Time C', ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']),
    queueTeam('late', 'Chegou', ['x1', 'x2']),
  ],
  queueTeam('loser2', 'Time Loser 2', ['l1', 'l2', 'l3', 'l4', 'l5', 'l6']),
  6,
  3,
  'end',
)
assert.deepEqual(fairWin.next?.playerIds, ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'])
assert.equal(fairWin.queue[0]?.playerIds.length, 6)
assert.equal(fairWin.queue[1]?.playerIds.length, 2)

// Short próximo is allowed only when there are not enough people left.
const notEnough = takeNextChallenger(
  [queueTeam('scrap', 'Resto', ['r1', 'r2', 'r3'])],
  queueTeam('tiny', 'Saiu', ['s1', 's2']),
  6,
  2,
  'end',
)
assert.equal(notEnough.next, null)
assert.equal(notEnough.queue[0]?.playerIds.length, 5)

// Empate: a complete team already waiting behind outside leftovers must stay
// ahead of the sides that just left the field.
const fairDraw = resolveDrawTeams(
  [
    queueTeam('out', 'Fora', ['o1', 'o2']),
    queueTeam('wait', 'Time Wait', ['w1', 'w2', 'w3', 'w4', 'w5', 'w6']),
  ],
  queueTeam('a', 'Time A', ['a1', 'a2', 'a3', 'a4', 'a5', 'a6']),
  queueTeam('b', 'Time B', ['b1', 'b2', 'b3', 'b4', 'b5', 'b6']),
  6,
)
assert.equal(fairDraw.ok, true)
if (fairDraw.ok) {
  assert.equal(fairDraw.queue[0]?.id, 'wait')
  assert.ok(
    fairDraw.queue.some((team) =>
      team.playerIds.some((id) => id.startsWith('a') || id.startsWith('b')),
    ),
  )
  const waitIdx = fairDraw.queue.findIndex((team) => team.id === 'wait')
  const departedIdx = fairDraw.queue.findIndex((team) =>
    team.playerIds.some((id) => id.startsWith('a') || id.startsWith('b')),
  )
  assert.ok(waitIdx >= 0 && departedIdx >= 0 && waitIdx < departedIdx)
}

const outsideQueue = [
  queueTeam('q1', 'Time A', ['a1', 'a2', 'a3', 'a4', 'a5', 'a6']),
  queueTeam('q2', 'Time B', ['b1', 'b2']),
]
assert.deepEqual(flattenQueuePlayerIds(outsideQueue), [
  'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'b1', 'b2',
])
const lateToFront = reorderQueuePlayerIds(outsideQueue, 6, 0, 6)
assert.ok(lateToFront)
assert.equal(lateToFront![0].playerIds[0], 'b1')
assert.equal(lateToFront![0].playerIds.length, 6)

assert.equal(toQueue(veteran).fieldEnteredAt, 0)

// Normal win (1st/2nd): winner stays, loser goes to the end of the queue.
const win1 = resolveWin(veteran, newcomer)
assert.equal(win1.kind, 'rotate')
if (win1.kind === 'rotate') {
  assert.equal(win1.staying.id, 'v')
  assert.equal(win1.departing.id, 'n')
  assert.equal(win1.departingPlacement, 'end')
}

const incompleteOutside = queueTeam('out', 'Time C', ['c1', 'c2', 'c3'])
const fromField = queueTeam('a', 'Time A', ['a1', 'a2', 'a3', 'a4', 'a5'])
const mergedQueue = placeTeamAtFront([incompleteOutside], fromField, 5)
assert.deepEqual(mergedQueue[0].playerIds, ['c1', 'c2', 'c3', 'a1', 'a2'])

const teamC = queueTeam('c', 'Time C', ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'])
const teamD = queueTeam('d', 'Time D', ['d1', 'd2'])
const teamA = queueTeam('a', 'Time A', ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'])
const teamB = queueTeam('b', 'Time B', ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'])
const drawFull = resolveDrawTeams([teamC, teamD], teamA, teamB, 6)
assert.equal(drawFull.ok, true)
if (drawFull.ok) {
  assert.equal(drawFull.sideA.playerIds.length, 6)
  assert.equal(drawFull.sideB.playerIds.length, 6)
}

const drawOnlyIncomplete = resolveDrawTeams([teamD], teamA, teamB, 6)
assert.equal(drawOnlyIncomplete.ok, true)

const sevenA = queueTeam('a7', 'Time A', ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7'])
const sevenB = queueTeam('b7', 'Time B', ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7'])
const drawSevenEmptyQueue = resolveDrawTeams([], sevenA, sevenB, 7)
assert.equal(drawSevenEmptyQueue.ok, true, '7×7 with nobody waiting still forms the next match')

const tooFew = resolveDrawTeams(
  [],
  queueTeam('short-a', 'A', ['a1', 'a2', 'a3']),
  queueTeam('short-b', 'B', ['b1', 'b2']),
  5,
)
assert.equal(tooFew.ok, false, 'cannot put two incomplete sides back on the field')
if (!tooFew.ok) {
  const ids = tooFew.queue.flatMap((team) => team.playerIds)
  assert.deepEqual(ids.sort(), ['a1', 'a2', 'a3', 'b1', 'b2'].sort())
}

// Exit to queue keeps player; leave removes from the day list.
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
const toQueueExit = removeFieldPlayer(
  {
    players: subPlayers,
    match: subMatch,
    queue: subQueue,
    teams: [subMatch.sideA, subMatch.sideB, ...subQueue],
    playersPerTeam: 1,
    loans: [],
  },
  'f1',
  'queue',
)
assert.equal(toQueueExit.ok, true)
if (toQueueExit.ok) {
  assert.ok(toQueueExit.players.some((p) => p.id === 'f1'))
  assert.ok(toQueueExit.queue.some((t) => t.playerIds.includes('f1')))
  assert.equal(hasFieldVacancy(toQueueExit.match, 1), true)
}

const leaveDay = removeFieldPlayer(
  {
    players: subPlayers,
    match: subMatch,
    queue: subQueue,
    teams: [subMatch.sideA, subMatch.sideB, ...subQueue],
    playersPerTeam: 1,
    loans: [],
  },
  'f1',
  'leave',
)
assert.equal(leaveDay.ok, true)
if (leaveDay.ok) {
  assert.ok(!leaveDay.players.some((p) => p.id === 'f1'))
}

// Loan keeps player on outside team; returnLoans strips them from the field.
const loaned = enterFieldSlot(
  {
    players: subPlayers,
    match: {
      sideA: queueTeam('ta', 'Time A', []),
      sideB: queueTeam('tb', 'Time B', ['f2']),
    },
    queue: [queueTeam('tc', 'Time C', ['b1'])],
    playersPerTeam: 1,
    loans: [],
  },
  'b1',
  'loan',
  'A',
)
assert.equal(loaned.ok, true)
if (loaned.ok) {
  assert.deepEqual(loaned.match.sideA.playerIds, ['b1'])
  assert.ok(loaned.queue[0].playerIds.includes('b1'))
  assert.equal(loaned.loans[0]?.homeTeamId, 'tc')
  const returned = returnFieldLoans(loaned.match, loaned.queue, loaned.loans)
  assert.deepEqual(returned.match.sideA.playerIds, [])
  assert.ok(returned.queue[0].playerIds.includes('b1'))
  assert.equal(returned.loans.length, 0)
}

// Transfer from the door team keeps it full (6-a-side).
const swapPlayers: Player[] = [
  ...['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'b1', 'b2', 'b3', 'b4', 'b5', 'b6'],
  ...['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'w1', 'w2'],
].map((id) => ({ id, name: id.toUpperCase() }))
const swapMatch = {
  sideA: queueTeam('A', 'Time A1', ['a1', 'a2', 'a3', 'a4', 'a5', 'a6']),
  sideB: queueTeam('B', 'Time B1', ['b1', 'b2', 'b3', 'b4', 'b5', 'b6']),
}
const swapQueue = [
  queueTeam('N', 'Time N1', ['n1', 'n2', 'n3', 'n4', 'n5', 'n6']),
  queueTeam('W', 'Time W1', ['w1', 'w2']),
]
const swapBase = {
  players: swapPlayers,
  match: swapMatch,
  queue: swapQueue,
  teams: [swapMatch.sideA, swapMatch.sideB, ...swapQueue],
  playersPerTeam: 6,
  loans: [],
}

const outToQueue = removeFieldPlayer(swapBase, 'a6', 'queue')
assert.equal(outToQueue.ok, true)
if (outToQueue.ok) {
  assert.deepEqual(outToQueue.queue[1].playerIds, ['w1', 'w2', 'a6'], 'exit lands on first open team')
  const swapped = enterFieldSlot(
    { ...outToQueue, playersPerTeam: 6, swapOutIds: ['a6'] },
    'n3',
    'transfer',
    'A',
  )
  assert.equal(swapped.ok, true)
  if (swapped.ok) {
    assert.ok(swapped.match.sideA.playerIds.includes('n3'))
    assert.deepEqual(
      swapped.queue[0].playerIds,
      ['n1', 'n2', 'a6', 'n4', 'n5', 'n6'],
      'player who left the field takes the open door slot',
    )
    assert.deepEqual(swapped.queue[1].playerIds, ['w1', 'w2'])
    assert.equal(swapped.swappedOutId, 'a6')
  }
}

const outForGood = removeFieldPlayer(swapBase, 'a6', 'leave')
assert.equal(outForGood.ok, true)
if (outForGood.ok) {
  const pulled = enterFieldSlot(
    { ...outForGood, playersPerTeam: 6, swapOutIds: [] },
    'n3',
    'transfer',
    'A',
  )
  assert.equal(pulled.ok, true)
  if (pulled.ok) {
    assert.deepEqual(
      pulled.queue[0].playerIds,
      ['n1', 'n2', 'n4', 'n5', 'n6', 'w1'],
      'first of the next team moves up when nobody swaps in',
    )
    assert.deepEqual(pulled.queue[1].playerIds, ['w2'])
    assert.equal(pulled.swappedOutId, null)
  }
}

const loanMoves = enterFieldSlot(
  {
    players: swapPlayers,
    match: {
      sideA: queueTeam('A', 'Time A1', ['a1', 'a2', 'a3', 'a4', 'a5', 'w1']),
      sideB: queueTeam('B', 'Time B1', ['b1', 'b2', 'b3', 'b4', 'b5']),
    },
    queue: swapQueue,
    playersPerTeam: 6,
    loans: [{ playerId: 'w1', homeTeamId: 'W' }],
  },
  'n3',
  'transfer',
  'B',
)
assert.equal(loanMoves.ok, true)
if (loanMoves.ok) {
  assert.ok(loanMoves.queue[0].playerIds.includes('w1'))
  assert.equal(loanMoves.loans[0]?.homeTeamId, 'N', 'loan follows the player to the new team')
}

const scrapEntry = enterFieldSlot(
  { ...swapBase, match: { ...swapMatch, sideA: queueTeam('A', 'Time A1', ['a1', 'a2', 'a3', 'a4', 'a5']) } },
  'w1',
  'transfer',
  'A',
)
assert.equal(scrapEntry.ok, true)
if (scrapEntry.ok) {
  assert.deepEqual(scrapEntry.queue[0].playerIds, ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'])
  assert.deepEqual(scrapEntry.queue[1].playerIds, ['w2'], 'last scrap team just shrinks')
}

console.log('racha.test.ts: ok')
