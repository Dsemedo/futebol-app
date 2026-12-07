import assert from 'node:assert/strict'
import {
  addNameToRoster,
  buildAvailableRoster,
  normalizeRoster,
  validatePlayerName,
} from './roster'
import { emptyState, reducer } from '../hooks/useRacha'

// 1. Accept a single name and validate surnames when supplied.
{
  assert.deepEqual(validatePlayerName('  Luiz  '), { ok: true, formatted: 'Luiz' })
  assert.equal(validatePlayerName(' ').ok, false)
  assert.equal(validatePlayerName('Luiz P').ok, false)
  assert.equal(validatePlayerName('Luiz P.').ok, false)
  assert.equal(validatePlayerName('Luiz de').ok, false)

  const valid1 = validatePlayerName('  Luiz   Pelissoni ')
  assert.equal(valid1.ok, true)
  if (valid1.ok) assert.equal(valid1.formatted, 'Luiz Pelissoni')

  const valid2 = validatePlayerName('João de Souza')
  assert.equal(valid2.ok, true)
  if (valid2.ok) assert.equal(valid2.formatted, 'João de Souza')
}

// 2. Roster deduplicates case/accent-insensitively and preserves across FULL_RESET
{
  let s = emptyState
  s = reducer(s, { type: 'ADD_PLAYER', name: 'Luiz Pelissoni' })
  s = reducer(s, { type: 'ADD_PLAYER', name: 'Diego Semedo' })
  assert.deepEqual(s.roster, ['Diego Semedo', 'Luiz Pelissoni'])

  // Full reset clears tonight's players but keeps the roster for next week
  s = reducer(s, { type: 'FULL_RESET' })
  assert.equal(s.players.length, 0)
  assert.deepEqual(s.roster, ['Diego Semedo', 'Luiz Pelissoni'])

  // Available roster includes both players + monthly scorers not yet in tonight's list
  const available = buildAvailableRoster({
    roster: s.roster,
    players: s.players,
    monthlyScorers: {
      '2026-11': [{ playerId: 'p1', name: 'Luiz Pelissoni', goals: 5, assists: 2 }],
    },
  })
  assert.equal(available.length, 2)
  assert.equal(available[0].name, 'Luiz Pelissoni')
  assert.equal(available[0].monthGoals, 5)
  assert.equal(available[0].monthAssists, 2)

  // Adding a player removes them from available suggestions
  s = reducer(s, { type: 'ADD_PLAYER', name: 'luiz pelissoni' })
  // Canonical capitalization from roster is preserved!
  assert.equal(s.players[0].name, 'Luiz Pelissoni')

  const afterAdd = buildAvailableRoster({
    roster: s.roster,
    players: s.players,
    monthlyScorers: {},
  })
  assert.deepEqual(
    afterAdd.map((item) => item.name),
    ['Diego Semedo'],
  )

  // Removing from roster works
  s = reducer(s, { type: 'REMOVE_FROM_ROSTER', name: 'Diego Semedo' })
  assert.deepEqual(s.roster, ['Luiz Pelissoni'])
}

// 3. Single names survive roster normalization and appear in suggestions.
{
  let r: string[] = []
  r = addNameToRoster(r, 'Luiz Pelissoni')
  r = addNameToRoster(r, 'luiz pelissoni')
  r = addNameToRoster(r, 'Cauan')
  r = addNameToRoster(r, 'Gabriel H.')
  assert.deepEqual(r, ['Cauan', 'Luiz Pelissoni'])
  assert.deepEqual(normalizeRoster([' Cauan ', 'CauãN', 'Luiz Pelissoni']), r)

  const available = buildAvailableRoster({
    roster: ['Ballock', 'Diego Semedo'],
    players: [],
    monthlyScorers: {
      '2026-11': [
        { playerId: '1', name: 'Cauan', goals: 4, assists: 1 },
        { playerId: '2', name: 'Gabriel H.', goals: 2, assists: 0 },
        { playerId: '3', name: 'Luiz Pelissoni', goals: 3, assists: 1 },
      ],
    },
  })
  assert.deepEqual(
    available.map((item) => item.name),
    ['Cauan', 'Luiz Pelissoni', 'Ballock', 'Diego Semedo'],
  )
}

// 4. Reject identical names and allow a short name alongside a longer name.
{
  const add = (state: typeof emptyState, name: string, fromRoster = false) =>
    reducer(state, { type: 'ADD_PLAYER', name, fromRoster })

  const first = add(emptyState, 'João')
  assert.deepEqual(first.roster, ['João'])
  const duplicate = add(first, ' joao ')
  assert.equal(duplicate.players.length, 1)
  assert.match(duplicate.lastMessage ?? '', /nome e sobrenome/)
  const second = add(duplicate, 'João Silva')
  assert.deepEqual(second.players.map((player) => player.name), ['João', 'João Silva'])
  assert.equal(add(second, 'JOAO SILVA').players.length, 2)

  const fullNameFirst = add(emptyState, 'João Silva')
  assert.deepEqual(add(fullNameFirst, 'João').players.map((player) => player.name), ['João Silva', 'João'])
  const savedFullName = reducer(fullNameFirst, { type: 'FULL_RESET' })
  assert.equal(add(savedFullName, 'João').players[0].name, 'João')

  const nextNight = reducer(second, { type: 'FULL_RESET' })
  assert.equal(add(nextNight, 'João').players.length, 0)
  const returning = add(nextNight, 'joao', true)
  assert.equal(returning.players[0].name, 'João')
  assert.equal(add(returning, 'João', true).players.length, 1)
  assert.equal(add(add(nextNight, 'João Silva'), 'João', true).players.length, 2)

  const ranked = {
    ...emptyState,
    monthlyScorers: {
      '2026-11': [{ playerId: '1', name: 'João da Silva', goals: 1 }],
    },
  }
  assert.equal(add(ranked, 'João').players[0].name, 'João')
  const rankedShortName = {
    ...emptyState,
    monthlyScorers: {
      '2026-11': [{ playerId: '1', name: 'João', goals: 1 }],
    },
  }
  assert.equal(add(rankedShortName, 'joao').players.length, 0)
}

console.log('roster.test.ts: ok')
