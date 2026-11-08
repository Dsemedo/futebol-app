import assert from 'node:assert/strict'
import type { Match, MatchGoal, Player, Team } from '../types'
import {
  MAX_GOALS_PER_MATCH,
  addToTally,
  goalCountsByPlayer,
  goalMinute,
  goalScorerName,
  mergeGoals,
  normalizeGoals,
  sameMatch,
  normalizeTally,
  sanitizeGoalsForMatch,
  scoreMatchesResult,
  scoreOf,
  scorerLabels,
  suggestedResult,
  validScore,
  validScorers,
} from './goals'

const players: Player[] = [
  { id: 'z', name: 'Zeca' },
  { id: 'b', name: 'Beto' },
  { id: 'a', name: 'Ana' },
  { id: 'g', name: 'Gui' },
]

function team(id: string, playerIds: string[]): Team {
  return { id, name: id, playerIds, consecutiveWins: 0, stintGames: 0, fieldEnteredAt: 1 }
}

const match: Match = { sideA: team('A', ['z', 'b']), sideB: team('B', ['a', 'g']) }

function goal(side: 'A' | 'B', playerId: string | null, extra: Partial<MatchGoal> = {}): MatchGoal {
  return { id: `${side}-${playerId}-${Math.random()}`, side, playerId, ...extra }
}

// score + suggestion
{
  const goals = [goal('A', 'b'), goal('A', 'z'), goal('B', 'g')]
  assert.deepEqual(scoreOf(goals), { a: 2, b: 1 })
  assert.equal(suggestedResult(goals), 'A')
  assert.equal(suggestedResult([]), null)
  assert.equal(suggestedResult([goal('A', 'b'), goal('B', 'a')]), 'draw')
  assert.equal(scoreMatchesResult('A', goals), true)
  assert.equal(scoreMatchesResult('B', goals), false)
  assert.equal(scoreMatchesResult('draw', goals), false)
  assert.equal(scoreMatchesResult('draw', []), true)
}

// labels group repeat scorers, keep order, mark own/unknown goals
{
  const goals = [
    goal('A', 'b'),
    goal('A', null, { ownGoal: true }),
    goal('A', 'b'),
    goal('A', null),
    goal('B', 'g'),
  ]
  assert.deepEqual(scorerLabels(goals, 'A', players), ['Beto (2)', 'Contra', '?'])
  assert.deepEqual(scorerLabels(goals, 'B', players), ['Gui'])

  const withAuthor = [goal('A', 'a', { ownGoal: true }), goal('A', 'a', { ownGoal: true })]
  assert.deepEqual(scorerLabels(withAuthor, 'A', players), ['Ana (contra) (2)'])
  assert.equal(goalScorerName(withAuthor[0], players), 'Ana (contra)')
  assert.equal(goalScorerName(goal('A', null, { ownGoal: true }), players), 'Gol contra')
}

// own-goal author must be on the rival side and never feeds the ranking
{
  const kept = sanitizeGoalsForMatch(
    [goal('A', 'a', { ownGoal: true }), goal('A', 'b', { ownGoal: true })],
    match,
  )
  assert.deepEqual(kept.map((g) => g.playerId), ['a'], 'Beto is on side A: cannot own-goal for A')
  assert.deepEqual(addToTally([], kept, players), [])
  assert.equal(goalCountsByPlayer(kept).size, 0)
}

// minute
{
  assert.equal(goalMinute(goal('A', 'b', { elapsedSeconds: 0 })), "1'")
  assert.equal(goalMinute(goal('A', 'b', { elapsedSeconds: 61 })), "2'")
  assert.equal(goalMinute(goal('A', 'b')), null)
}

// tally ignores own/unknown goals and accumulates across matches
{
  const first = addToTally([], [goal('A', 'b'), goal('A', 'b'), goal('B', null, { ownGoal: true })], players)
  assert.deepEqual(first, [{ playerId: 'b', name: 'Beto', goals: 2 }])
  const second = addToTally(first, [goal('B', 'g'), goal('A', 'b')], players)
  assert.deepEqual(second, [
    { playerId: 'b', name: 'Beto', goals: 3 },
    { playerId: 'g', name: 'Gui', goals: 1 },
  ])
  assert.equal(first[0].goals, 2, 'tally must not be mutated')
  assert.equal(goalCountsByPlayer([goal('A', 'b'), goal('A', null)]).get('b'), 1)
}

// a scorer must be on the side credited with the goal
{
  const kept = sanitizeGoalsForMatch(
    [goal('A', 'b'), goal('A', 'g'), goal('B', 'g'), goal('B', null), { id: 'x', side: 'C' as 'A', playerId: null }],
    match,
  )
  assert.deepEqual(kept.map((g) => `${g.side}:${g.playerId}`), ['A:b', 'B:g', 'B:null'])
  const many = Array.from({ length: MAX_GOALS_PER_MATCH + 10 }, () => goal('A', 'b'))
  assert.equal(sanitizeGoalsForMatch(many, match).length, MAX_GOALS_PER_MATCH)
}

// two organizers editing the same match at once keep each other's goals
{
  const g1 = goal('B', 'g', { elapsedSeconds: 30 })
  const g2 = goal('A', null, { ownGoal: true, elapsedSeconds: 60 })
  const base = [g1, g2]
  const mine = goal('A', 'z', { elapsedSeconds: 90 })
  const theirs = goal('B', 'a', { elapsedSeconds: 91 })

  const merged = mergeGoals(base, [g1, g2, mine], [g1, g2, theirs])
  assert.deepEqual(merged.map((g) => g.id), [g1.id, g2.id, mine.id, theirs.id])

  const iRemovedG1 = mergeGoals(base, [g2], [g1, g2, theirs])
  assert.deepEqual(iRemovedG1.map((g) => g.id), [g2.id, theirs.id], 'local removal is kept')

  const theyRemovedG2 = mergeGoals(base, [g1, g2, mine], [g1])
  assert.deepEqual(theyRemovedG2.map((g) => g.id), [g1.id, mine.id], 'remote removal is kept')

  assert.deepEqual(mergeGoals([], [mine], [mine]).map((g) => g.id), [mine.id], 'no duplicates')
  assert.equal(sameMatch(match, { ...match }), true)
  assert.equal(sameMatch(match, { sideA: match.sideA, sideB: team('C', []) }), false)
  assert.equal(sameMatch(null, match), false)
}

// untrusted remote state never crashes and is trimmed
{
  assert.deepEqual(normalizeGoals('lixo'), [])
  assert.deepEqual(normalizeGoals(null), [])
  const parsed = normalizeGoals([
    { id: 'ok', side: 'A', playerId: 'b', elapsedSeconds: 125.4 },
    { id: 'own', side: 'B', playerId: null, ownGoal: true },
    { id: 'bad-side', side: 'X', playerId: 'b' },
    { side: 'A', playerId: 'b' },
    { id: 'x'.repeat(500), side: 'A', playerId: 'b' },
    { id: 'weird-player', side: 'A', playerId: { evil: true } },
    'string',
    42,
  ])
  assert.deepEqual(parsed, [
    { id: 'ok', side: 'A', playerId: 'b', elapsedSeconds: 125 },
    { id: 'own', side: 'B', playerId: null, ownGoal: true },
    { id: 'weird-player', side: 'A', playerId: null },
  ])
  assert.equal(normalizeGoals(Array.from({ length: 500 }, (_, i) => ({ id: `g${i}`, side: 'A', playerId: null }))).length, MAX_GOALS_PER_MATCH)

  assert.deepEqual(normalizeTally({}), [])
  assert.deepEqual(
    normalizeTally([
      { playerId: 'g', name: 'Gui', goals: 1 },
      { playerId: 'b', name: 'Beto', goals: 3 },
      { playerId: 'n', name: 'Neg', goals: -2 },
      { playerId: 'x', name: '', goals: 4 },
      { playerId: 'i', name: 'Inf', goals: Infinity },
    ]),
    [
      { playerId: 'b', name: 'Beto', goals: 3 },
      { playerId: 'g', name: 'Gui', goals: 1 },
    ],
  )

  assert.deepEqual(validScore([2, 1]), [2, 1])
  assert.equal(validScore([2]), null)
  assert.equal(validScore(['2', 1]), null)
  assert.equal(validScore([-1, 1]), null)
  assert.equal(validScore('2x1'), null)
  assert.deepEqual(validScorers([['Beto (2)'], ['Gui', 5]]), [['Beto (2)'], ['Gui']])
  assert.equal(validScorers({}), null)
}

console.log('goals.test.ts: ok')
