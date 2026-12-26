/**
 * Backoff and adaptive polling intervals for live racha sync.
 * Designed so 200+ concurrent clients never create thundering herds or retry storms.
 */

export const POLL_INTERVAL_REALTIME_MS = 15_000
export const POLL_JITTER_REALTIME_MS = 3_000

export const POLL_INTERVAL_FALLBACK_MS = 5_000
export const POLL_JITTER_FALLBACK_MS = 1_500

export const PUSH_RETRY_BASE_MS = 1_000
export const PUSH_RETRY_MAX_MS = 15_000
export const PUSH_RETRY_JITTER_MS = 300

export function nextPushRetryDelayMs(
  consecutiveFailures: number,
  random: () => number = Math.random,
): number {
  const step = Math.max(1, Math.floor(consecutiveFailures))
  const exp = Math.min(PUSH_RETRY_MAX_MS, PUSH_RETRY_BASE_MS * 2 ** (step - 1))
  const jitter = Math.floor(Math.max(0, Math.min(1, random())) * PUSH_RETRY_JITTER_MS)
  return exp + jitter
}

export function nextPollDelayMs(
  realtimeConnected: boolean,
  random: () => number = Math.random,
): number {
  const base = realtimeConnected ? POLL_INTERVAL_REALTIME_MS : POLL_INTERVAL_FALLBACK_MS
  const jitterSpan = realtimeConnected ? POLL_JITTER_REALTIME_MS : POLL_JITTER_FALLBACK_MS
  const jitter = Math.floor(Math.max(0, Math.min(1, random())) * jitterSpan)
  return base + jitter
}
