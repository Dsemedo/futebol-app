import assert from 'node:assert/strict'
import { isAppleMobile, shouldPublishLockScreenMediaMetadata, shouldUseLockScreenKeepAlive } from './platform'

assert.equal(
  isAppleMobile(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  ),
  true,
)
assert.equal(
  isAppleMobile(
    'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
  ),
  true,
)
assert.equal(
  isAppleMobile(
    'Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15',
  ),
  true,
)
assert.equal(
  isAppleMobile('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', {
    platform: 'MacIntel',
    maxTouchPoints: 5,
  }),
  true,
)
assert.equal(
  isAppleMobile('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', {
    platform: 'MacIntel',
    maxTouchPoints: 0,
  }),
  false,
)
assert.equal(
  isAppleMobile(
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  ),
  false,
)
assert.equal(
  isAppleMobile('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0'),
  false,
)
assert.equal(isAppleMobile(''), false)

assert.equal(
  shouldPublishLockScreenMediaMetadata(true),
  false,
  'iPhone must not publish MediaMetadata (loses the home-screen target)',
)
assert.equal(shouldPublishLockScreenMediaMetadata(false), true)
assert.equal(shouldUseLockScreenKeepAlive(true), false)
assert.equal(shouldUseLockScreenKeepAlive(false), true)
