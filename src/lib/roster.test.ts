import assert from 'node:assert/strict'
import {
  addNameToRoster,
  buildAvailableRoster,
  validateFullPlayerName,
} from './roster'
import { emptyState, reducer } from '../hooks/useRacha'

// 1. Validate full player name (Nome + Sobrenome without 1-letter abbreviations)
{
  assert.equal(validateFullPlayerName('Luiz').ok, false)
  assert.equal(validateFullPlayerName('Luiz P').ok, false)
  assert.equal(validateFullPlayerName('Luiz P.').ok, false)
  assert.equal(validateFullPlayerName('Luiz de').ok, false)

  const valid1 = validateFullPlayerName('  Luiz   Pelissoni ')
  assert.equal(valid1.ok, true)
  if (valid1.ok) assert.equal(valid1.formatted, 'Luiz Pelissoni')

  const valid2 = validateFullPlayerName('João de Souza')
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

// 3. addNameToRoster and buildAvailableRoster ignore legacy single-word or abbreviated names
{
  let r: string[] = []
  r = addNameToRoster(r, 'Luiz Pelissoni')
  r = addNameToRoster(r, 'luiz pelissoni')
  r = addNameToRoster(r, 'Cauan')
  r = addNameToRoster(r, 'Gabriel H.')
  assert.deepEqual(r, ['Luiz Pelissoni'])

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
    ['Luiz Pelissoni', 'Diego Semedo'],
  )
}

console.log('roster.test.ts: ok')
