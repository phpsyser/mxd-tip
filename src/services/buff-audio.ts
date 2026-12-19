import type { BuffAudioUpdate } from '../domain/buff-audio'
import type { Settings } from '../domain/types'
import { BuffPlayback } from './buff-playback'
import { BuffSpeechQueue } from './maple-buff-speech'

export class BuffAudio {
  private evidence: BuffAudioUpdate = { observations: [], raw: [], notices: [] }
  private settings: () => Settings
  private suspended = false
  readonly queue: BuffSpeechQueue
  constructor(settings: () => Settings, failed: (reason: string) => void) {
    this.settings = settings
    this.queue = new BuffSpeechQueue(() => {
      const settings = this.settings()
      return { ...this.evidence, locale: 'zh-CN', preferences: { speech: { voices: { 'zh-CN': settings.speech.voice }, volume: settings.speech.volume / 100, rate: settings.speech.rate } }, definitions: settings.buffs.map((item, order) => ({ ...item, enabled: item.enabled && settings.sound, order, reminders: { ...item.reminders, threshold: item.threshold } })) }
    }, failed, undefined, Date.now, undefined, undefined, new BuffPlayback())
  }
  update(update: BuffAudioUpdate) {
    this.evidence = update
    if (this.suspended) return
    this.queue.reconcile()
    if (this.settings().sound) this.queue.enqueue(update.notices)
  }
  setSuspended(suspended: boolean) {
    if (this.suspended === suspended) return
    this.suspended = suspended
    if (suspended) this.queue.stop()
  }
  stop() { this.queue.stop(); this.evidence = { observations: [], raw: [], notices: [] } }
}
