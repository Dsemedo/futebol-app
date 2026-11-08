import type { Match, MatchGoal, Player, ScorerTally } from '../types'

export const MAX_GOALS_PER_MATCH = 60
const MAX_TALLY_ENTRIES = 200
const MAX_ID_LENGTH = 64
const MAX_NAME_LENGTH = 80

export type ResultKind = 'A' | 'B' | 'draw'

/**
 * Goals sent with a result: undefined = use the goals recorded live,
 * null = save the result without a score, array = score filled in at the end.
 */
export type ResultGoals = MatchGoal[] | null | undefined

export function scoreOf(goals: MatchGoal[]): { a: number; b: number } {
  let a = 0
  let b = 0
  for (const goal of goals) {
    if (goal.side === 'A') a += 1
    else b += 1
  }
  return { a, b }
}

/** Result the score points to, or null when nothing was recorded. */
export function suggestedResult(goals: MatchGoal[]): ResultKind | null {
  if (goals.length === 0) return null
  const { a, b } = scoreOf(goals)
  if (a > b) return 'A'
  if (b > a) return 'B'
  return 'draw'
}

export function scoreMatchesResult(kind: ResultKind, goals: MatchGoal[]): boolean {
  const { a, b } = scoreOf(goals)
  if (kind === 'A') return a > b
  if (kind === 'B') return b > a
  return a === b
}

export function goalMinute(goal: MatchGoal): string | null {
  if (typeof goal.elapsedSeconds !== 'number') return null
  return `${Math.max(1, Math.ceil(goal.elapsedSeconds / 60))}'`
}

function playerName(players: Player[], playerId: string): string | null {
  return players.find((player) => player.id === playerId)?.name ?? null
}

export function goalScorerName(goal: MatchGoal, players: Player[]): string {
  if (goal.ownGoal) {
    const author = goal.playerId ? playerName(players, goal.playerId) : null
    return author ? `${author} (contra)` : 'Gol contra'
  }
  if (!goal.playerId) return 'Sem autor'
  return playerName(players, goal.playerId) ?? 'Jogador'
}

/** "Beto (2)", "Zeca", "Ana (contra)", "Contra", "?" — in the order goals were scored. */
export function scorerLabels(goals: MatchGoal[], side: 'A' | 'B', players: Player[]): string[] {
  const order: string[] = []
  const counts = new Map<string, number>()
  for (const goal of goals) {
    if (goal.side !== side) continue
    const author = goal.playerId ? playerName(players, goal.playerId) : null
    const label = goal.ownGoal
      ? author
        ? `${author} (contra)`
        : 'Contra'
      : (author ?? '?')
    if (!counts.has(label)) order.push(label)
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }
  return order.map((label) => {
    const n = counts.get(label) ?? 1
    return n > 1 ? `${label} (${n})` : label
  })
}

export function goalCountsByPlayer(goals: MatchGoal[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const goal of goals) {
    if (!goal.playerId || goal.ownGoal) continue
    counts.set(goal.playerId, (counts.get(goal.playerId) ?? 0) + 1)
  }
  return counts
}

/** Add this match's goals to the night ranking (own/unknown goals don't count). */
export function addToTally(
  tally: ScorerTally[],
  goals: MatchGoal[],
  players: Player[],
): ScorerTally[] {
  const next = tally.map((entry) => ({ ...entry }))
  for (const [playerId, count] of goalCountsByPlayer(goals)) {
    const name = players.find((player) => player.id === playerId)?.name
    const existing = next.find((entry) => entry.playerId === playerId)
    if (existing) {
      existing.goals += count
      if (name) existing.name = name
    } else {
      next.push({ playerId, name: name ?? 'Jogador', goals: count })
    }
  }
  return next.sort((x, y) => y.goals - x.goals).slice(0, MAX_TALLY_ENTRIES)
}

/** Scorer must be on the credited side right now; an own-goal author must be on the rival side. */
export function sanitizeGoalsForMatch(goals: MatchGoal[], match: Match): MatchGoal[] {
  return goals
    .filter((goal) => {
      if (goal.side !== 'A' && goal.side !== 'B') return false
      if (!goal.playerId) return true
      const team = goal.side === 'A' ? match.sideA : match.sideB
      const rival = goal.side === 'A' ? match.sideB : match.sideA
      return goal.ownGoal ? rival.playerIds.includes(goal.playerId) : team.playerIds.includes(goal.playerId)
    })
    .slice(0, MAX_GOALS_PER_MATCH)
}

/**
 * Three-way merge for two organizers editing the same match at once:
 * keep the other side's goals, re-apply what this device added or removed
 * since the last version the server confirmed (`base`).
 */
export function mergeGoals(base: MatchGoal[], local: MatchGoal[], remote: MatchGoal[]): MatchGoal[] {
  const baseIds = new Set(base.map((goal) => goal.id))
  const localIds = new Set(local.map((goal) => goal.id))
  const remoteIds = new Set(remote.map((goal) => goal.id))
  const merged = remote.filter((goal) => !(baseIds.has(goal.id) && !localIds.has(goal.id)))
  for (const goal of local) {
    if (!baseIds.has(goal.id) && !remoteIds.has(goal.id)) merged.push(goal)
  }
  return merged
    .map((goal, index) => ({ goal, index }))
    .sort((x, y) => {
      const a = x.goal.elapsedSeconds ?? Number.POSITIVE_INFINITY
      const b = y.goal.elapsedSeconds ?? Number.POSITIVE_INFINITY
      return a === b ? x.index - y.index : a - b
    })
    .map(({ goal }) => goal)
    .slice(0, MAX_GOALS_PER_MATCH)
}

export function sameMatch(x: Match | null | undefined, y: Match | null | undefined): boolean {
  return Boolean(x && y && x.sideA.id === y.sideA.id && x.sideB.id === y.sideB.id)
}

function cleanString(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed && trimmed.length <= max ? trimmed : null
}

/** Parse goals from untrusted storage / remote state. */
export function normalizeGoals(value: unknown): MatchGoal[] {
  if (!Array.isArray(value)) return []
  const goals: MatchGoal[] = []
  for (const raw of value.slice(0, MAX_GOALS_PER_MATCH)) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>
    const id = cleanString(item.id, MAX_ID_LENGTH)
    if (!id || (item.side !== 'A' && item.side !== 'B')) continue
    const goal: MatchGoal = {
      id,
      side: item.side,
      playerId: item.playerId == null ? null : cleanString(item.playerId, MAX_ID_LENGTH),
    }
    if (item.ownGoal === true) goal.ownGoal = true
    if (typeof item.elapsedSeconds === 'number' && Number.isFinite(item.elapsedSeconds)) {
      goal.elapsedSeconds = Math.max(0, Math.min(24 * 3600, Math.round(item.elapsedSeconds)))
    }
    goals.push(goal)
  }
  return goals
}

export function normalizeTally(value: unknown): ScorerTally[] {
  if (!Array.isArray(value)) return []
  const tally: ScorerTally[] = []
  for (const raw of value.slice(0, MAX_TALLY_ENTRIES)) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>
    const playerId = cleanString(item.playerId, MAX_ID_LENGTH)
    const name = cleanString(item.name, MAX_NAME_LENGTH)
    const goals = typeof item.goals === 'number' && Number.isFinite(item.goals) ? Math.floor(item.goals) : 0
    if (!playerId || !name || goals <= 0) continue
    tally.push({ playerId, name, goals: Math.min(goals, 9999) })
  }
  return tally.sort((x, y) => y.goals - x.goals)
}

/** History fields read from remote state; drop anything malformed. */
export function validScore(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length !== 2) return null
  const [x, y] = value
  if (typeof x !== 'number' || typeof y !== 'number') return null
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x > 99 || y > 99) return null
  return [x, y]
}

export function validScorers(value: unknown): [string[], string[]] | null {
  if (!Array.isArray(value) || value.length !== 2) return null
  const side = (list: unknown) =>
    Array.isArray(list)
      ? list.filter((label): label is string => typeof label === 'string').slice(0, MAX_GOALS_PER_MATCH)
      : []
  return [side(value[0]), side(value[1])]
}
