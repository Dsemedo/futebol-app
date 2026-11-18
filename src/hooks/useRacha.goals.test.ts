import assert from 'node:assert/strict'
import { emptyState, reducer } from './useRacha'

type State = typeof emptyState

function run(state: State, ...actions: Parameters<typeof reducer>[1][]): State {
  return actions.reduce((current, action) => reducer(current, action), state)
}

function nightWithMatch(): State {
  let state: State = { ...emptyState, playersPerTeam: 2 }
  for (const name of ['Zeca', 'Beto', 'Ana', 'Gui', 'Lia', 'Marcos']) {
    state = reducer(state, { type: 'ADD_PLAYER', name })
  }
  return run(state, { type: 'DRAW_TEAMS', mode: 'arrival' }, { type: 'START_MATCH' })
}

const idOf = (state: State, name: string) => state.players.find((p) => p.name === name)!.id

// live goals: only scorers on the credited side count; result stamps the score and assists
{
  const start = nightWithMatch()
  const zeca = idOf(start, 'Zeca')
  const beto = idOf(start, 'Beto')
  const ana = idOf(start, 'Ana')
  assert.deepEqual(start.match!.sideA.playerIds, [zeca, beto])

  let state = run(
    start,
    { type: 'ADD_GOAL', side: 'A', playerId: zeca, ownGoal: false, assistPlayerId: beto },
    { type: 'ADD_GOAL', side: 'A', playerId: ana, ownGoal: false },
    { type: 'ADD_GOAL', side: 'B', playerId: ana, ownGoal: false },
    { type: 'ADD_GOAL', side: 'A', playerId: null, ownGoal: true },
  )
  assert.equal(state.goals.length, 3, 'Ana cannot score for side A')
  assert.equal(state.goals[0].assistPlayerId, beto)
  assert.ok(state.goals.every((g) => typeof g.elapsedSeconds === 'number'))

  const undone = reducer(state, { type: 'REMOVE_GOAL', id: state.goals[2].id })
  assert.equal(undone.goals.length, 2)

  state = reducer(state, { type: 'DECLARE_WINNER', side: 'A' })
  assert.deepEqual(state.history[0].score, [2, 1])
  assert.deepEqual(state.history[0].scorers, [['Zeca', 'Contra'], ['Ana']])
  assert.deepEqual(state.goals, [], 'next match starts with no goals')
  assert.deepEqual(
    state.scorers.map((s) => [s.name, s.goals, s.assists ?? 0]),
    [
      ['Zeca', 1, 0],
      ['Ana', 1, 0],
      ['Beto', 0, 1],
    ],
  )
}

// own goal with author: must come from the rival side, shows in history, not in the ranking
{
  const start = nightWithMatch()
  const ana = idOf(start, 'Ana')
  const beto = idOf(start, 'Beto')
  let state = run(
    start,
    { type: 'ADD_GOAL', side: 'A', playerId: ana, ownGoal: true },
    { type: 'ADD_GOAL', side: 'A', playerId: beto, ownGoal: true },
  )
  assert.equal(state.goals.length, 1, 'Beto (side A) cannot own-goal for side A')
  assert.equal(state.goals[0].playerId, ana)
  state = reducer(state, { type: 'DECLARE_WINNER', side: 'A' })
  assert.deepEqual(state.history[0].scorers, [['Ana (contra)'], []])
  assert.deepEqual(state.scorers, [])
}

// a result that contradicts the live score is saved without a score
{
  const start = nightWithMatch()
  const zeca = idOf(start, 'Zeca')
  const state = run(
    start,
    { type: 'ADD_GOAL', side: 'A', playerId: zeca, ownGoal: false },
    { type: 'DECLARE_WINNER', side: 'B' },
  )
  assert.equal(state.history[0].score, undefined)
  assert.deepEqual(state.scorers, [], 'contradicted goals do not feed the ranking')
  assert.deepEqual(state.goals, [])
}

// explicit "no score" (null) ignores live goals
{
  const start = nightWithMatch()
  const state = run(
    start,
    { type: 'ADD_GOAL', side: 'A', playerId: idOf(start, 'Zeca'), ownGoal: false },
    { type: 'DECLARE_WINNER', side: 'A', goals: null },
  )
  assert.equal(state.history[0].score, undefined)
  assert.deepEqual(state.scorers, [])
}

// end-of-match sheet: goals sent with the result, invalid scorers dropped
{
  const start = nightWithMatch()
  const beto = idOf(start, 'Beto')
  const gui = idOf(start, 'Gui')
  const state = reducer(start, {
    type: 'DECLARE_WINNER',
    side: 'B',
    goals: [
      { id: '1', side: 'B', playerId: gui },
      { id: '2', side: 'B', playerId: null },
      { id: '3', side: 'A', playerId: beto },
    ],
  })
  assert.deepEqual(state.history[0].score, [2, 1], 'winner first')
  assert.deepEqual(state.history[0].scorers, [['Gui', '?'], ['Beto']])

  const forged = reducer(start, {
    type: 'DECLARE_WINNER',
    side: 'B',
    goals: [{ id: '1', side: 'B', playerId: beto }],
  })
  assert.equal(forged.history[0].score, undefined, 'Beto is on side A: forged goal is dropped, 0×0 does not match a B win')
}

// draw with the sheet at 0×0 still records the score
{
  const start = nightWithMatch()
  const state = reducer(start, { type: 'DECLARE_DRAW', nextFirst: 'A', goals: [] })
  assert.deepEqual(state.history[0].score, [0, 0])
  assert.equal(state.history[0].isDraw, true)
}

// goals are only accepted while playing; full reset clears the night ranking
{
  const ready = run({ ...emptyState, playersPerTeam: 1 }, { type: 'ADD_PLAYER', name: 'A' }, { type: 'ADD_PLAYER', name: 'B' }, { type: 'DRAW_TEAMS', mode: 'arrival' })
  const before = reducer(ready, { type: 'ADD_GOAL', side: 'A', playerId: ready.match!.sideA.playerIds[0], ownGoal: false })
  assert.deepEqual(before.goals, [])

  const start = nightWithMatch()
  const played = run(
    start,
    { type: 'ADD_GOAL', side: 'A', playerId: idOf(start, 'Zeca'), ownGoal: false },
    { type: 'DECLARE_WINNER', side: 'A' },
  )
  assert.equal(played.scorers.length, 1)
  assert.equal(reducer(played, { type: 'RESET_MATCH' }).scorers.length, 1, '"Limpar times" keeps the ranking')
  const afterNightReset = reducer(played, { type: 'FULL_RESET' })
  assert.deepEqual(afterNightReset.scorers, [])
  const monthKeys = Object.keys(afterNightReset.monthlyScorers)
  assert.equal(monthKeys.length, 1, '"Zerar racha" preserves monthly ranking')
  assert.deepEqual(afterNightReset.monthlyScorers[monthKeys[0]][0].goals, 1)

  const afterMonthReset = reducer(afterNightReset, {
    type: 'RESET_MONTHLY_RANKING',
    monthKey: monthKeys[0],
  })
  assert.deepEqual(afterMonthReset.monthlyScorers, {})
}

// malformed remote state does not crash and is cleaned up
{
  const start = nightWithMatch()
  const hydrated = reducer(start, {
    type: 'HYDRATE',
    payload: {
      players: start.players,
      playersPerTeam: start.playersPerTeam,
      matchDurationMinutes: start.matchDurationMinutes,
      teams: start.teams,
      match: start.match,
      queue: start.queue,
      phase: 'playing',
      history: [],
      entrySeq: start.entrySeq,
      goals: 'not-an-array' as never,
      scorers: [{ playerId: 'x', name: 'Ok', goals: 2 }, { nope: true }] as never,
    },
  })
  assert.deepEqual(hydrated.goals, [])
  assert.deepEqual(hydrated.scorers, [{ playerId: 'x', name: 'Ok', goals: 2 }])
}

console.log('useRacha.goals.test.ts: ok')
