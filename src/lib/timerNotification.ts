import { isAppleMobile } from './platform'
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

/** iOS has Notification, but cannot replace a single ongoing timer banner. */
export function canUseWebTimerNotifications(): boolean {
  return supported() && !isAppleMobile()
}

export function shouldPostWebTimerNotification(input: {
  appleMobile: boolean
  preferred: boolean
  permission: NotificationPermission | 'unsupported'
  status: TimerNotificationInput['status']
}): boolean {
  if (input.appleMobile) return false
  if (!input.preferred || input.permission !== 'granted') return false
  return input.status === 'running' || input.status === 'paused'
}

export function timerNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!canUseWebTimerNotifications()) return 'unsupported'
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
  if (!canUseWebTimerNotifications()) return 'unsupported'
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

let appleNotificationsCleared = false

/**
 * Android Chrome can keep one updating notification while the match runs.
 * iPhone/iPad cannot: each showNotification() becomes a new banner, so we
 * never post web notifications there. Lock-screen time uses Media Session.
 */
export async function syncTimerNotification(input: TimerNotificationInput): Promise<void> {
  if (!supported()) return

  if (isAppleMobile()) {
    if (!appleNotificationsCleared) {
      appleNotificationsCleared = true
      clearTimerNotification()
    }
    return
  }

  if (
    !shouldPostWebTimerNotification({
      appleMobile: false,
      preferred: isTimerNotificationPreferred(),
      permission: Notification.permission,
      status: input.status,
    })
  ) {
    if (input.status === 'idle' || input.status === 'finished') clearTimerNotification()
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
