import { alertNames, type AlertEvent, type Settings } from '../domain/types'
import { BuffPlayback } from './buff-playback'

export class AlertAudio {
  private player = new BuffPlayback()
  private pending: AlertEvent[] = []
  private active?: AlertEvent
  private cancel?: () => void
  private current: () => Settings
  private failed: (reason: string) => void
  private busyChanged: (busy: boolean) => void

  constructor(current: () => Settings, failed: (reason: string) => void, busyChanged: (busy: boolean) => void) {
    this.current = current; this.failed = failed; this.busyChanged = busyChanged
  }
  get busy() { return this.active !== undefined }
  checkPlayback() { this.player.checkPlayback() }
  enqueue(event: AlertEvent, preview = false) {
    const settings = this.current()
    if (event.kind === 'buff' || event.sound === false || (!preview && !settings.sound) || settings.volume === 0) return
    if (event.kind === 'lie') {
      this.cancel?.(); this.active = undefined
      this.pending = this.pending.filter(item => item.kind !== 'lie')
      this.pending.unshift(event)
    } else if (this.active?.kind !== event.kind && !this.pending.some(item => item.kind === event.kind)) this.pending.push(event)
    this.next()
  }
  private next() {
    if (this.active) return
    const event = this.pending.shift()
    if (!event) { this.cancel = undefined; this.busyChanged(false); return }
    this.active = event; this.busyChanged(true)
    const settings = this.current()
    const complete = (reason?: string) => {
      this.active = undefined; this.cancel = undefined
      if (reason) this.failed(reason)
      this.next()
    }
    this.cancel = this.player.play({
      text: event.kind === 'lie' ? '测谎来了' : alertNames[event.kind], locale: 'zh-CN',
      preferences: { voices: { 'zh-CN': settings.speech.voice }, volume: settings.volume / 100, rate: 1 },
    }, { valid: () => this.active === event, started: () => {}, completed: () => complete(), failed: complete, cancelled: () => complete() })
  }
  reconcile() {
    if (!this.current().sound || this.current().volume === 0) this.stop()
    else this.player.checkPlayback()
  }
  stop() {
    this.cancel?.(); this.cancel = undefined; this.active = undefined; this.pending = []
    this.busyChanged(false)
  }
}
