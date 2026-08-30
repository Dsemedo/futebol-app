/** iPhone, iPod, and iPad (including iPadOS that reports as Mac). */
export function isAppleMobile(
  userAgent?: string,
  extras?: { platform?: string; maxTouchPoints?: number },
): boolean {
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  if (/iPad|iPhone|iPod/.test(ua)) return true

  const platform =
    extras?.platform ?? (typeof navigator !== 'undefined' ? navigator.platform : '')
  const maxTouchPoints =
    extras?.maxTouchPoints ?? (typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0)

  // iPadOS 13+ uses a desktop Safari UA.
  return platform === 'MacIntel' && maxTouchPoints > 1
}

/**
 * iOS Now Playing stays bound to this home-screen icon only if we skip
 * MediaMetadata and avoid rewriting the page title every second. Either
 * change makes iOS drop the source app (tap opens Arena Ops / another PWA)
 * and blinks the lock-screen card.
 */
export function shouldPublishLockScreenMediaMetadata(appleMobile: boolean): boolean {
  return !appleMobile
}
