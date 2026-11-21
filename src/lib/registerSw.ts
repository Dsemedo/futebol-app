function isNativeShell(): boolean {
  const cap = (
    window as Window & {
      Capacitor?: { isNativePlatform?: () => boolean }
    }
  ).Capacitor
  return Boolean(cap?.isNativePlatform?.())
}

/** Register the PWA service worker in production builds and pull updates. */
export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
  if (!import.meta.env.PROD) return
  // Native WebView (Capacitor) should not use the PWA SW cache.
  if (isNativeShell()) return

  const register = () => {
    void navigator.serviceWorker.register('/sw.js').then((reg) => {
      void reg.update()
    }).catch(() => {
      // Ignore registration failures (unsupported / blocked).
    })
  }

  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register)

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void navigator.serviceWorker.getRegistration().then((reg) => {
        void reg?.update()
      })
    }
  })
}
