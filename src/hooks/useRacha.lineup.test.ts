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

function nightWithTwoWaitingTeams(): State {
  const names = [
    'Alice', 'Bruno', 'Carlos', 'Diana', 'Edu', 'Felipe', 'Gabi', 'Hugo', 'Iara', 'João',
    'Lia', 'Marcos', 'Nina', 'Otávio', 'Paulo', 'Rui', 'Sara', 'Tiago', 'Vera', 'Zeca',
  ]
  return run(
    { ...emptyState, playersPerTeam: 5 },
    ...names.map((name) => ({ type: 'ADD_PLAYER' as const, name })),
    { type: 'DRAW_TEAMS', mode: 'arrival' },
    { type: 'START_MATCH' },
  )
}

function assertLineupComplete(state: State) {
  assert.equal(state.match!.sideA.playerIds.length, state.playersPerTeam)
  assert.equal(state.match!.sideB.playerIds.length, state.playersPerTeam)
  const ids = [state.match!.sideA, state.match!.sideB, ...state.queue].flatMap((team) => team.playerIds)
  assert.deepEqual(ids.sort(), state.players.map((player) => player.id).sort())
}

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

// Removing a player from the next team fills the vacancy before the result is entered.
{
  const start = nightWithTwoWaitingTeams()
  const removed = reducer(start, { type: 'REMOVE_PLAYER', id: idOf(start, 'Lia') })
  assert.equal(removed.queue[0].id, start.queue[0].id)
  assert.deepEqual(lineup(removed).q, ['Marcos,Nina,Otávio,Paulo,Rui', 'Sara,Tiago,Vera,Zeca'])
  const won = reducer(removed, { type: 'DECLARE_WINNER', side: 'A' })
  assert.equal(lineup(won).b, lineup(removed).q[0])
  assertLineupComplete(won)
  const drawn = reducer(removed, { type: 'DECLARE_DRAW', nextFirst: 'A' })
  assert.equal(lineup(drawn).a, lineup(removed).q[0])
  assertLineupComplete(drawn)
}

// A permanent replacement keeps the winner at five when the temporary swap expires.
{
  const start = nightWithTwoWaitingTeams()
  const temporary = reducer(start, {
    type: 'SWAP_PLAYERS', outId: idOf(start, 'Alice'), inId: idOf(start, 'Lia'), scope: 'match',
  })
  const permanent = reducer(temporary, {
    type: 'SWAP_PLAYERS', outId: idOf(start, 'Lia'), inId: idOf(start, 'Rui'), scope: 'all',
  })
  const synced = reducer(emptyState, { type: 'HYDRATE', payload: permanent })
  const won = reducer(synced, { type: 'DECLARE_WINNER', side: 'A' })
  assert.equal(lineup(won).a, 'Bruno,Carlos,Diana,Edu,Rui')
  assert.equal(lineup(won).b, 'Marcos,Nina,Otávio,Paulo,Lia')
  assert.ok(won.queue[0].playerIds.includes(idOf(start, 'Alice')))
  assertLineupComplete(won)
  assert.deepEqual(won.history[0].winnerTeam?.players, ['Bruno', 'Carlos', 'Diana', 'Edu', 'Rui'])
  assert.deepEqual(lineup(reducer(won, { type: 'UNDO_LINEUP' })), lineup(permanent))

  const returnedEarly = run(temporary, {
    type: 'SWAP_PLAYERS', outId: idOf(start, 'Lia'), inId: idOf(start, 'Alice'), scope: 'all',
  }, { type: 'DECLARE_WINNER', side: 'A' })
  assert.equal(lineup(returnedEarly).a, 'Bruno,Carlos,Diana,Edu,Alice')
  assert.equal(lineup(returnedEarly).b, 'Marcos,Nina,Otávio,Paulo,Lia')
  assertLineupComplete(returnedEarly)
}

// Moving someone across queue cards does not change a temporary player's home team.
{
  const start = nightWithTwoWaitingTeams()
  const temporary = reducer(start, {
    type: 'SWAP_PLAYERS', outId: idOf(start, 'Alice'), inId: idOf(start, 'Lia'), scope: 'match',
  })
  const reordered = reducer(temporary, { type: 'REORDER_QUEUE_PLAYERS', fromIndex: 4, toIndex: 5 })
  assert.deepEqual(lineup(reordered).q, ['Marcos,Nina,Otávio,Paulo,Rui', 'Alice,Sara,Tiago,Vera,Zeca'])
  assert.deepEqual(reordered.queue.map((team) => team.id), start.queue.map((team) => team.id))
  const won = reducer(reordered, { type: 'DECLARE_WINNER', side: 'A' })
  assert.equal(lineup(won).a, 'Alice,Bruno,Carlos,Diana,Edu')
  assert.equal(lineup(won).b, 'Lia,Marcos,Nina,Otávio,Paulo')
  assert.equal(lineup(won).q[0], 'Rui,Sara,Tiago,Vera,Zeca')
  assertLineupComplete(won)
  const drawn = reducer(reordered, { type: 'DECLARE_DRAW', nextFirst: 'B' })
  assert.equal(lineup(drawn).a, 'Lia,Marcos,Nina,Otávio,Paulo')
  assert.equal(lineup(drawn).b, 'Rui,Sara,Tiago,Vera,Zeca')
  assertLineupComplete(drawn)
}

console.log('useRacha.lineup.test.ts: ok')
