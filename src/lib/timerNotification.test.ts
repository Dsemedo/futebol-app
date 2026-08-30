import assert from 'node:assert/strict'
import { shouldPostWebTimerNotification } from './timerNotification'

assert.equal(
  shouldPostWebTimerNotification({
    appleMobile: true,
    preferred: true,
    permission: 'granted',
    status: 'running',
  }),
  false,
  'iPhone must never post a web timer notification each tick',
)

assert.equal(
  shouldPostWebTimerNotification({
    appleMobile: true,
    preferred: true,
    permission: 'granted',
    status: 'paused',
  }),
  false,
)

assert.equal(
  shouldPostWebTimerNotification({
    appleMobile: false,
    preferred: true,
    permission: 'granted',
    status: 'running',
  }),
  true,
)

assert.equal(
  shouldPostWebTimerNotification({
    appleMobile: false,
    preferred: true,
    permission: 'granted',
    status: 'paused',
  }),
  true,
)

assert.equal(
  shouldPostWebTimerNotification({
    appleMobile: false,
    preferred: true,
    permission: 'granted',
    status: 'idle',
  }),
  false,
)

assert.equal(
  shouldPostWebTimerNotification({
    appleMobile: false,
    preferred: false,
    permission: 'granted',
    status: 'running',
  }),
  false,
)

assert.equal(
  shouldPostWebTimerNotification({
    appleMobile: false,
    preferred: true,
    permission: 'default',
    status: 'running',
  }),
  false,
)
