import { formatClock } from './racha'

const NOTIFICATION_TAG = 'meu-racha-timer'
const STORAGE_KEY = 'meu-racha-timer-notification'

export type TimerNotificationInput = {
  status: 'idle' | 'running' | 'paused' | 'finished'
  remainingSeconds: number
  subtitle?: string
}

type OngoingNotificationOptions = NotificationOptions & {
  renotify?: boolean
  ongoing?: boolean
}

function supported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window
}

export function timerNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!supported()) return 'unsupported'
  return Notification.permission
}

export function isTimerNotificationPreferred(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function setTimerNotificationPreferred(on: boolean): void {
  try {
    if (on) localStorage.setItem(STORAGE_KEY, '1')
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
}

export async function requestTimerNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (!supported()) return 'unsupported'
  if (Notification.permission === 'granted') {
    setTimerNotificationPreferred(true)
    return 'granted'
  }
  if (Notification.permission === 'denied') return 'denied'
  const result = await Notification.requestPermission()
  if (result === 'granted') setTimerNotificationPreferred(true)
  return result
}

export function clearTimerNotification(): void {
  if (!supported()) return
  try {
    void navigator.serviceWorker?.ready.then((reg) => {
      void reg.getNotifications?.({ tag: NOTIFICATION_TAG }).then((list) => {
        for (const n of list) n.close()
      })
    })
  } catch {
    // ignore
  }
}

/**
 * Android Chrome can keep an updating notification while the match runs.
 * iOS Safari does not support this well; we no-op when permission is missing.
 */
export async function syncTimerNotification(input: TimerNotificationInput): Promise<void> {
  if (!supported()) return
  if (!isTimerNotificationPreferred() || Notification.permission !== 'granted') {
    if (input.status === 'idle' || input.status === 'finished') clearTimerNotification()
    return
  }

  if (input.status !== 'running' && input.status !== 'paused') {
    clearTimerNotification()
    return
  }

  const clock = formatClock(input.remainingSeconds)
  const title =
    input.status === 'paused' ? `${clock} · pausado` : `${clock} · Meu Racha`
  const body = input.subtitle?.trim() || 'Partida em andamento'

  const options: OngoingNotificationOptions = {
    body,
    tag: NOTIFICATION_TAG,
    renotify: false,
    silent: true,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    ongoing: input.status === 'running',
  }

  try {
    const reg = await navigator.serviceWorker?.ready
    if (reg?.showNotification) {
      await reg.showNotification(title, options)
      return
    }
  } catch {
    // fall through
  }

  try {
    new Notification(title, options)
  } catch {
    // ignore
  }
}
