import cv from '@techstark/opencv-js'
import { createBuffVision } from '../vendor/maple/buffs/vision-core.js'
import { BuffTracker } from '../vendor/maple/buffs/tracker.js'
import numbers from '../vendor/maple/buffs/number-bank.json'
import { toPixelRect } from '../vendor/maple/core/geometry.js'
import { itemPixels } from './item-pixels.js'
import { BuffReminderRules, ManualBuffTimers, visibleBuffSeconds } from './maple-buff-rules.js'

export class MapleBuffs {
  signature = ''
  settings = null
  dimensions = ''
  configuration = ''
  engine = null
  tracker = null
  reminders = new BuffReminderRules()
  timers = new ManualBuffTimers()
  definitions = []
  notices = []
  rawObservations = []
  async inspect(frame, settings, time) {
    const dimensions = `${frame.width}x${frame.height}`
    if (settings !== this.settings || dimensions !== this.dimensions) {
      this.configuration = JSON.stringify([settings.buffs.map(({ id, image, enabled }) => [id, image, enabled]), settings.regions.buffs, settings.regions.game, dimensions])
      this.definitions = settings.buffs.map((item, order) => ({ ...item, order, reminders: { ...item.reminders, threshold: item.threshold } }))
      this.settings = settings; this.dimensions = dimensions
    }
    const signature = this.configuration
    if (signature !== this.signature) {
      this.engine?.dispose(); this.engine = null; this.tracker = null; this.reminders.reset(); this.timers.reset()
      const icons = await Promise.all(settings.buffs.filter(item => item.enabled).map(async item => {
        const image = await itemPixels(item)
        return { id: item.id, width: image.width, height: image.height, pixels: image.data }
      }))
      if (icons.length) {
        this.engine = createBuffVision(cv, icons, numbers, { profile: 'mxdc' })
        this.engine.configure(500)
        this.tracker = new BuffTracker(icons.map(icon => icon.id), [], 500)
      }
      this.signature = signature
    }
    this.notices = []
    if (!this.engine) { this.rawObservations = []; return [] }
    const region = toPixelRect(settings.regions.buffs ?? { x: 0, y: 0, width: 1, height: .3 }, frame.width, frame.height)
    const result = this.engine.processFrame({ pixels: frame.data, width: frame.width, height: frame.height, region }, time / 1000)
    const observations = this.tracker.step(result, time, 0, time + 1500)
    this.rawObservations = observations
    for (const observation of observations) if (observation.presence === 'missing') this.engine.forgetEvidence(observation.id)
    const timed = this.timers.apply(this.definitions, observations, time)
    this.notices = this.reminders.evaluate(timed, this.definitions, undefined, time, observations)
    return timed.map(observation => ({ ...observation, seconds: visibleBuffSeconds(observation, time) }))
  }
  reset() { this.engine?.dispose(); this.engine = null; this.tracker = null; this.signature = ''; this.reminders.reset(); this.timers.reset(); this.notices = [] }
}
