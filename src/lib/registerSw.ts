/** Register the PWA service worker in production builds and pull updates. */
export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
  if (!import.meta.env.PROD) return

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
