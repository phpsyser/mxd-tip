import { ChatMonitor } from './maple-chat-monitor.js'
import { ChatHistory } from '../domain/chat-history'

export class MapleChat {
  monitor = null
  configuration = ''
  profile = null
  history = new ChatHistory()
  constructor(publish, schedule) { this.publish = publish; this.schedule = schedule }
  reset() { this.monitor?.stop(true); this.monitor = null; this.configuration = ''; this.profile = null }
  inspect(frame, settings, profile, at, canvas) {
    if (!settings.chatEnabled) { if (this.monitor) this.reset(); return }
    this.profile = profile
    const configuration = JSON.stringify([frame.width, frame.height, settings.regions.game, settings.regions.chatCompact, settings.regions.chatExpanded])
    if (configuration !== this.configuration) {
      this.reset(); this.configuration = configuration; this.profile = profile
      const source = { canvas, videoWidth: frame.width, videoHeight: frame.height, readyState: 2 }
      this.monitor = new ChatMonitor('mxdc', source, (row, replaceId) => {
        if (this.history.save(row, replaceId)) this.publish({ row, replaceId })
      }, this.schedule, undefined, stage => this.publish({ stage }),
      { chatCompact: settings.regions.chatCompact, chatExpanded: settings.regions.chatExpanded }, undefined, undefined, () => true,
      () => {
        const anchor = this.profile && Object.values(this.profile.autoRois).find(value => value.barRect)
        return anchor ? { rect: this.profile.hudRect, method: 'detected', confidence: 1, hudVariant: anchor.hudVariant } : null
      }, row => this.history.isEvicted(row))
      this.monitor.modelReady()
    } else this.monitor.sample(at)
  }
  nextOcr(now) { return this.monitor?.nextOcr(now) }
  offer(engine, shortTurn) { return this.monitor?.offer(engine, shortTurn) }
}
