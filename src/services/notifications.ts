import { alertNames, type AlertEvent, type AlertKind, type Settings } from '../domain/types'
import { assetUrl } from './assets'
import { AlertAudio } from './alert-audio'
import { pushBark } from './bark'

export function notificationPermission(): NotificationPermission | 'unsupported' {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
}

export function showDesktopNotification(event: AlertEvent) {
  const permission = notificationPermission()
  if (permission === 'unsupported') throw new Error('当前浏览器不支持系统通知，请使用桌面 Chrome 或 Edge')
  if (permission !== 'granted') throw new Error('系统通知未获授权，请在提醒设置中开启通知权限')
  const notification = new Notification(alertNames[event.kind], {
    body: event.message, icon: assetUrl('/images/maple-leaf.png'), tag: `mxd-tip-${event.kind}`,
    requireInteraction: event.kind === 'lie', silent: true,
  })
  notification.onclick = () => { window.focus(); notification.close() }
  return notification
}

export class NotificationDelivery {
  readonly audio: AlertAudio
  private current: () => Settings
  private failed: (reason: string) => void
  private requests = new Set<AbortController>()
  private desktops = new Map<AlertKind, Notification>()
  private bark: Settings['bark']

  constructor(current: () => Settings, failed: (reason: string) => void, busyChanged: (busy: boolean) => void) {
    this.current = current; this.failed = failed; this.bark = current().bark
    this.audio = new AlertAudio(current, reason => failed(`提醒语音：${reason}`), busyChanged)
  }
  send(event: AlertEvent) {
    const settings = this.current()
    try { this.audio.enqueue(event) } catch (error) { this.failed(`提醒语音：${(error as Error).message}`) }
    if (settings.notifications) {
      try {
        this.desktops.get(event.kind)?.close()
        const notification = showDesktopNotification(event)
        this.desktops.set(event.kind, notification)
        notification.onclose = () => { if (this.desktops.get(event.kind) === notification) this.desktops.delete(event.kind) }
        notification.onerror = () => this.failed('系统通知发送失败，请检查浏览器及 Windows 通知设置')
      } catch (error) { this.failed(`系统通知：${(error as Error).message}`) }
    }
    if (settings.bark.enabled && event.kind in settings.alerts) {
      const controller = new AbortController(); this.requests.add(controller)
      void pushBark(settings.bark.link, alertNames[event.kind], event.message, controller.signal)
        .catch(error => { if (!controller.signal.aborted) this.failed(`Bark：${(error as Error).message}`) })
        .finally(() => this.requests.delete(controller))
    }
  }
  reconcile() {
    this.audio.reconcile()
    const settings = this.current()
    if (!settings.notifications) this.closeDesktops()
    if (!settings.bark.enabled || settings.bark.link !== this.bark.link) this.abortRequests()
    this.bark = settings.bark
  }
  private abortRequests() { this.requests.forEach(controller => controller.abort()); this.requests.clear() }
  private closeDesktops() { this.desktops.forEach(notification => notification.close()); this.desktops.clear() }
  stop() { this.audio.stop(); this.abortRequests(); this.closeDesktops() }
}
