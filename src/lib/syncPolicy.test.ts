import assert from 'node:assert/strict'
import {
  nextPollDelayMs,
  nextPushRetryDelayMs,
  POLL_INTERVAL_FALLBACK_MS,
  POLL_INTERVAL_REALTIME_MS,
  POLL_JITTER_FALLBACK_MS,
  POLL_JITTER_REALTIME_MS,
  PUSH_RETRY_BASE_MS,
  PUSH_RETRY_JITTER_MS,
  PUSH_RETRY_MAX_MS,
} from './syncPolicy.ts'

// Exponential backoff grows cleanly and never tight-loops at 0ms.
{
  const zeroJitter = () => 0
  assert.equal(nextPushRetryDelayMs(1, zeroJitter), PUSH_RETRY_BASE_MS)
  assert.equal(nextPushRetryDelayMs(2, zeroJitter), PUSH_RETRY_BASE_MS * 2)
  assert.equal(nextPushRetryDelayMs(3, zeroJitter), PUSH_RETRY_BASE_MS * 4)
  assert.equal(nextPushRetryDelayMs(4, zeroJitter), PUSH_RETRY_BASE_MS * 8)
  assert.equal(nextPushRetryDelayMs(5, zeroJitter), PUSH_RETRY_MAX_MS)
  assert.equal(nextPushRetryDelayMs(20, zeroJitter), PUSH_RETRY_MAX_MS)

  const maxJitter = nextPushRetryDelayMs(1, () => 0.999)
  assert.ok(maxJitter >= PUSH_RETRY_BASE_MS)
  assert.ok(maxJitter < PUSH_RETRY_BASE_MS + PUSH_RETRY_JITTER_MS)
}

// Adaptive polling backs off when Realtime is live and speeds up on fallback.
{
  assert.equal(nextPollDelayMs(true, () => 0), POLL_INTERVAL_REALTIME_MS)
  assert.equal(nextPollDelayMs(false, () => 0), POLL_INTERVAL_FALLBACK_MS)

  const liveMax = nextPollDelayMs(true, () => 0.999)
  assert.ok(liveMax >= POLL_INTERVAL_REALTIME_MS)
  assert.ok(liveMax < POLL_INTERVAL_REALTIME_MS + POLL_JITTER_REALTIME_MS)

  const fallbackMax = nextPollDelayMs(false, () => 0.999)
  assert.ok(fallbackMax >= POLL_INTERVAL_FALLBACK_MS)
  assert.ok(fallbackMax < POLL_INTERVAL_FALLBACK_MS + POLL_JITTER_FALLBACK_MS)
}

console.log('syncPolicy.test.ts: ok')
