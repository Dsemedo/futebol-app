import type { MonthlyTally, Player, ScorerTally } from '../types'

const MAX_ROSTER_SIZE = 300

/** Normalize a string for case/accent-insensitive comparison. */
export function normalizeTextKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

/** Format a player's name with clean spacing. */
export function cleanPlayerName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ')
}

export type NameValidationResult =
  | { ok: true; formatted: string }
  | { ok: false; error: string }

export function validatePlayerName(raw: string): NameValidationResult {
  const cleaned = cleanPlayerName(raw)
  if (!cleaned || !cleaned.replace(/\./g, '').trim()) {
    return { ok: false, error: 'Digite o nome do jogador.' }
  }

  const words = cleaned.split(' ')
  if (words.length === 1) return { ok: true, formatted: cleaned }

  const connectors = new Set(['de', 'da', 'do', 'dos', 'das', 'e'])
  const significantWords = words
    .map((word) => word.replace(/\./g, ''))
    .filter((word) => word && !connectors.has(word.toLowerCase()))

  if (significantWords.length < 2) {
    return {
      ok: false,
      error: 'Informe nome e sobrenome completos (ex: "Luiz Pelissoni").',
    }
  }

  if (significantWords.some((w) => w.length < 2)) {
    return {
      ok: false,
      error: 'Evite abreviar com 1 letra (ex: escreva "Luiz Pelissoni" em vez de "Luiz P").',
    }
  }

  return { ok: true, formatted: cleaned }
}

type RosterContext = {
  roster: string[]
  players: Player[]
  monthlyScorers: MonthlyTally
  nightScorers?: ScorerTally[]
}

export function validatePlayerAddition(
  raw: string,
  { roster, players, monthlyScorers, nightScorers = [] }: RosterContext,
  fromRoster = false,
): NameValidationResult {
  const validation = validatePlayerName(raw)
  if (!validation.ok) return validation

  const key = normalizeTextKey(validation.formatted)
  const hasSurname = key.includes(' ')
  const alreadyPlaying = players.some((player) => normalizeTextKey(player.name) === key)
  const knownNames = [
    ...roster,
    ...nightScorers.map((entry) => entry.name),
    ...Object.values(monthlyScorers).flatMap((entries) => entries.map((entry) => entry.name)),
  ]
  const knownName = knownNames.find((name) => normalizeTextKey(name) === key)
  if (!hasSurname && (alreadyPlaying || (knownName && !fromRoster))) {
    return {
      ok: false,
      error: 'Já existe um jogador com esse nome. Informe nome e sobrenome da outra pessoa.',
    }
  }
  if (alreadyPlaying) {
    return { ok: false, error: 'Esse nome já está na lista.' }
  }

  return { ok: true, formatted: knownName ? cleanPlayerName(knownName) : validation.formatted }
}

/** Sanitize a persisted roster list of player names. */
export function normalizeRoster(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const validation = validatePlayerName(item)
    if (!validation.ok || validation.formatted.length > 60) continue
    const key = normalizeTextKey(validation.formatted)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(validation.formatted)
    if (out.length >= MAX_ROSTER_SIZE) break
  }
  return out
}

/** Add a distinct name to the saved roster. */
export function addNameToRoster(roster: string[], name: string): string[] {
  const validation = validatePlayerName(name)
  if (!validation.ok) return roster
  const cleaned = validation.formatted
  const key = normalizeTextKey(cleaned)
  if (roster.some((existing) => normalizeTextKey(existing) === key)) {
    return roster
  }
  return [cleaned, ...roster].slice(0, MAX_ROSTER_SIZE)
}

export type RosterCandidate = {
  name: string
  monthGoals: number
  monthAssists: number
}

/**
 * Build the unified list of known players for a racha (excluding those already in tonight's list),
 * combining the explicit `roster`, `monthlyScorers`, and `nightScorers`.
 */
export function buildAvailableRoster(params: RosterContext): RosterCandidate[] {
  const activeKeys = new Set(params.players.map((p) => normalizeTextKey(p.name)))
  const byKey = new Map<string, RosterCandidate>()

  const upsert = (rawName: string, goals = 0, assists = 0) => {
    const validation = validatePlayerName(rawName)
    if (!validation.ok) return
    const name = validation.formatted
    const key = normalizeTextKey(name)
    if (!key || activeKeys.has(key)) return
    const existing = byKey.get(key)
    if (existing) {
      existing.monthGoals += goals
      existing.monthAssists += assists
    } else {
      byKey.set(key, {
        name,
        monthGoals: goals,
        monthAssists: assists,
      })
    }
  }

  // 1. Current & past months rankings (carries goal/assist stats)
  const monthKeys = Object.keys(params.monthlyScorers).sort((a, b) => b.localeCompare(a))
  for (const mKey of monthKeys) {
    for (const entry of params.monthlyScorers[mKey] ?? []) {
      upsert(entry.name, entry.goals ?? 0, entry.assists ?? 0)
    }
  }

  // 2. Night scorers (in case someone left tonight's list after scoring)
  for (const entry of params.nightScorers ?? []) {
    upsert(entry.name, 0, 0)
  }

  // 3. Explicit racha roster
  for (const name of params.roster) {
    upsert(name, 0, 0)
  }

  return [...byKey.values()].sort((a, b) => {
    const scoreA = a.monthGoals * 2 + a.monthAssists
    const scoreB = b.monthGoals * 2 + b.monthAssists
    if (scoreB !== scoreA) return scoreB - scoreA
    return a.name.localeCompare(b.name, 'pt-BR')
  })
}
