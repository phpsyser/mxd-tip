import { useSyncExternalStore } from 'react'
import { notificationPermission } from '../services/notifications'

const changed = 'mxd-tip-notification-permission'
function subscribe(listener: () => void) {
  window.addEventListener('focus', listener)
  window.addEventListener(changed, listener)
  document.addEventListener('visibilitychange', listener)
  return () => {
    window.removeEventListener('focus', listener)
    window.removeEventListener(changed, listener)
    document.removeEventListener('visibilitychange', listener)
  }
}
const refresh = () => window.dispatchEvent(new Event(changed))
export function useNotificationPermission() {
  return { permission: useSyncExternalStore(subscribe, notificationPermission), refresh }
}
