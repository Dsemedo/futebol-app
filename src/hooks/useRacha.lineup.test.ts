import assert from 'node:assert/strict'
import { emptyState, reducer } from './useRacha'

type State = typeof emptyState

function run(state: State, ...actions: Parameters<typeof reducer>[1][]): State {
  return actions.reduce((current, action) => reducer(current, action), state)
}

/** 2-a-side: Zeca, Beto × Ana, Gui; outside Lia, Marcos | Nina. Clock running. */
function nightWithMatch(): State {
  let state: State = { ...emptyState, playersPerTeam: 2 }
  for (const name of ['Zeca', 'Beto', 'Ana', 'Gui', 'Lia', 'Marcos', 'Nina']) {
    state = reducer(state, { type: 'ADD_PLAYER', name })
  }
  return run(state, { type: 'DRAW_TEAMS', mode: 'arrival' }, { type: 'START_MATCH' })
}

const idOf = (state: State, name: string) => state.players.find((p) => p.name === name)!.id
const namesOf = (state: State, ids: string[]) =>
  ids.map((id) => state.players.find((p) => p.id === id)?.name ?? '?').join(',')
const lineup = (state: State) => ({
  a: namesOf(state, state.match!.sideA.playerIds),
  b: namesOf(state, state.match!.sideB.playerIds),
  q: state.queue.map((team) => namesOf(state, team.playerIds)),
})

// Clock running: swaps work immediately without forcing a clock pause, and undo restores.
{
  const start = nightWithMatch()
  const before = lineup(start)
  const swapped = reducer(start, {
    type: 'SWAP_PLAYERS',
    outId: idOf(start, 'Zeca'),
    inId: idOf(start, 'Lia'),
    scope: 'all',
  })
  assert.deepEqual(lineup(swapped), { a: 'Beto,Lia', b: 'Ana,Gui', q: ['Marcos,Zeca', 'Nina'] })
  assert.ok(swapped.undo)
  const undone = reducer(swapped, { type: 'UNDO_LINEUP' })
  assert.deepEqual(lineup(undone), before)
  assert.equal(undone.lastMessage, 'Troca desfeita')
}

// Match result undo restores previous match, queue, history, and scorers.
{
  const start = nightWithMatch()
  const withGoal = reducer(start, {
    type: 'ADD_GOAL',
    side: 'A',
    playerId: idOf(start, 'Zeca'),
    ownGoal: false,
  })
  const afterWin = reducer(withGoal, { type: 'DECLARE_WINNER', side: 'A' })
  assert.equal(afterWin.history.length, 1)
  assert.equal(afterWin.scorers.length, 1)
  assert.ok(afterWin.undo)
  const undone = reducer(afterWin, { type: 'UNDO_LINEUP' })
  assert.deepEqual(lineup(undone), lineup(start))
  assert.equal(undone.history.length, 0)
  assert.equal(undone.scorers.length, 0)
  assert.equal(undone.goals.length, 1)
  assert.equal(undone.lastMessage, 'Resultado desfeito')
}

// Paused: swap, then undo.
{
  const start = reducer(nightWithMatch(), { type: 'PAUSE_CLOCK' })
  const before = lineup(start)
  const swapped = reducer(start, {
    type: 'SWAP_PLAYERS',
    outId: idOf(start, 'Zeca'),
    inId: idOf(start, 'Lia'),
    scope: 'all',
  })
  assert.deepEqual(lineup(swapped), { a: 'Beto,Lia', b: 'Ana,Gui', q: ['Marcos,Zeca', 'Nina'] })
  assert.equal(swapped.lastMessage, 'Lia entrou no Time Beto · Zeca foi pro próximo time')
  assert.ok(swapped.undo)
  assert.equal(swapped.teams.find((t) => t.id === swapped.match!.sideA.id)?.name, 'Time Beto')

  const undone = reducer(swapped, { type: 'UNDO_LINEUP' })
  assert.deepEqual(lineup(undone), before)
  assert.equal(undone.undo, null)
  assert.equal(undone.lastMessage, 'Troca desfeita')

  // Any other change makes the undo stale; so does the message going away.
  const afterGoal = reducer(swapped, { type: 'ADD_GOAL', side: 'A', playerId: null, ownGoal: false })
  assert.equal(afterGoal.undo, null)
  assert.equal(reducer(swapped, { type: 'DISMISS_MESSAGE' }).undo, null)
  // Remote updates keep it, so the organizer can still undo their own swap.
  const hydrated = reducer(swapped, { type: 'HYDRATE', payload: { ...swapped, matchSwaps: [] } })
  assert.ok(hydrated.undo)
}

// "Só nesta partida": reverted before the rotation; history keeps who actually played.
{
  const start = reducer(nightWithMatch(), { type: 'PAUSE_CLOCK' })
  const swapped = reducer(start, {
    type: 'SWAP_PLAYERS',
    outId: idOf(start, 'Zeca'),
    inId: idOf(start, 'Lia'),
    scope: 'match',
  })
  assert.equal(swapped.matchSwaps.length, 1)
  assert.equal(swapped.lastMessage, 'Lia entrou só nesta partida · Zeca volta depois')

  const after = reducer(swapped, { type: 'DECLARE_WINNER', side: 'A' })
  assert.deepEqual(after.matchSwaps, [])
  // Zeca is back with the winner; Lia went back to her team, which comes in next.
  assert.deepEqual(lineup(after), { a: 'Zeca,Beto', b: 'Lia,Marcos', q: ['Nina,Ana', 'Gui'] })
  assert.deepEqual(after.history[0].winnerTeam?.players, ['Beto', 'Lia'])
}

// Between the two field teams.
{
  const start = reducer(nightWithMatch(), { type: 'PAUSE_CLOCK' })
  const swapped = reducer(start, {
    type: 'SWAP_PLAYERS',
    outId: idOf(start, 'Beto'),
    inId: idOf(start, 'Ana'),
    scope: 'all',
  })
  assert.deepEqual(lineup(swapped), { a: 'Zeca,Ana', b: 'Gui,Beto', q: ['Lia,Marcos', 'Nina'] })
  assert.equal(swapped.lastMessage, 'Beto e Ana trocaram de time')
}

// Leaving the racha, then completing the short team.
{
  const start = reducer(nightWithMatch(), { type: 'PAUSE_CLOCK' })
  const left = reducer(start, {
    type: 'LEAVE_FROM_FIELD',
    outId: idOf(start, 'Gui'),
    replacementId: null,
  })
  assert.deepEqual(lineup(left), { a: 'Zeca,Beto', b: 'Ana', q: ['Lia,Marcos', 'Nina'] })
  assert.equal(left.players.some((p) => p.name === 'Gui'), false)
  assert.equal(left.lastMessage, 'Gui saiu do racha · Time Ana joga com 1')

  const filled = reducer(left, { type: 'FILL_FIELD_SLOT', side: 'B', inId: idOf(left, 'Lia') })
  assert.deepEqual(lineup(filled), { a: 'Zeca,Beto', b: 'Ana,Lia', q: ['Marcos,Nina'] })
  assert.equal(filled.lastMessage, 'Lia entrou no Time Ana')

  const replaced = reducer(start, {
    type: 'LEAVE_FROM_FIELD',
    outId: idOf(start, 'Gui'),
    replacementId: idOf(start, 'Lia'),
  })
  assert.deepEqual(lineup(replaced), { a: 'Zeca,Beto', b: 'Ana,Lia', q: ['Marcos,Nina'] })
  assert.equal(replaced.lastMessage, 'Gui saiu do racha · Lia entrou no Time Ana')
  assert.deepEqual(lineup(reducer(replaced, { type: 'UNDO_LINEUP' })), lineup(start))
}

// Synced "só nesta partida" swaps are validated on arrival.
{
  const start = nightWithMatch()
  const hydrated = reducer(start, {
    type: 'HYDRATE',
    payload: { ...start, matchSwaps: [{ outId: 1 }, 'lixo'] as never },
  })
  assert.deepEqual(hydrated.matchSwaps, [])
}

console.log('useRacha.lineup.test.ts: ok')
