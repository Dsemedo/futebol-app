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

/**
 * Validate a new player name:
 * - Requires at least 2 words (Nome + Sobrenome or Nome + Apelido/Posição)
 * - Neither the first nor the second word may be a 1-letter abbreviation (e.g. "Luiz P" or "Luiz P.")
 */
export function validateFullPlayerName(raw: string): NameValidationResult {
  const cleaned = cleanPlayerName(raw)
  if (!cleaned) {
    return { ok: false, error: 'Digite o nome e sobrenome do jogador.' }
  }

  const words = cleaned
    .split(' ')
    .map((w) => w.replace(/\./g, '').trim())
    .filter(Boolean)

  if (words.length < 2) {
    return {
      ok: false,
      error: 'Informe nome e sobrenome (ex: "Luiz Pelissoni") para não duplicar no ranking.',
    }
  }

  const connectors = new Set(['de', 'da', 'do', 'dos', 'das', 'e'])
  const significantWords = words.filter((w) => !connectors.has(w.toLowerCase()))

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

/** Sanitize a persisted roster list of player names (only valid Nome + Sobrenome). */
export function normalizeRoster(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const validation = validateFullPlayerName(item)
    if (!validation.ok || validation.formatted.length > 60) continue
    const key = normalizeTextKey(validation.formatted)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(validation.formatted)
    if (out.length >= MAX_ROSTER_SIZE) break
  }
  return out
}

/** Add a name to the saved roster if it has Nome + Sobrenome and is not already present. */
export function addNameToRoster(roster: string[], name: string): string[] {
  const validation = validateFullPlayerName(name)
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
 * Only includes players with valid Nome + Sobrenome so legacy single-name entries cannot bypass validation.
 */
export function buildAvailableRoster(params: {
  roster: string[]
  players: Player[]
  monthlyScorers: MonthlyTally
  nightScorers?: ScorerTally[]
}): RosterCandidate[] {
  const activeKeys = new Set(params.players.map((p) => normalizeTextKey(p.name)))
  const byKey = new Map<string, RosterCandidate>()

  const upsert = (rawName: string, goals = 0, assists = 0) => {
    const validation = validateFullPlayerName(rawName)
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
