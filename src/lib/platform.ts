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
 * iPhone has no Live Activities API for PWAs. Fake Now Playing audio looks
 * like a song and opens the wrong home-screen app. Lock-screen clock is
 * Android only.
 */
export function shouldUseLockScreenKeepAlive(appleMobile: boolean): boolean {
  return !appleMobile
}
