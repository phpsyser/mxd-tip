import preset from '../vendor/maple/presets/mxdc/index.js'
import { ReadingValidator } from '../vendor/maple/core/reading-validator.js'
import { GameStateEngine } from '../vendor/maple/core/game-state-engine.js'
import { SessionEngine } from '../vendor/maple/core/session-engine.js'
import { selectExperienceReadout } from '../vendor/maple/ui/experience-readout.js'
import { deriveExperienceInsightsFromValues } from '../vendor/maple/core/live-insights.js'

export class MapleSession {
  validator = new ReadingValidator(preset)
  game = new GameStateEngine(preset)
  session = new SessionEngine(preset)
  state = null
  observation = null
  status = 'idle'
  checkpoint = null
  publishedJourney = undefined
  interrupted = false
  constructor() {
    this.session.setExpSamplingInterval(1000)
    this.session.setExpReadoutInterval(1000)
  }
  observe(raw) {
    if (this.status === 'recording' && this.interrupted) { this.session.resume(raw.capturedAt); this.interrupted = false }
    const observation = this.validator.validate(raw)
    this.observation = observation
    const { state, events } = this.game.apply(this.session.current(raw.capturedAt)?.id ?? 'preview', observation)
    this.state = state
    if (this.status === 'recording') {
      this.session.ingestWithAccounting(state, events, observation)
      this.checkpoint = this.validator.expCheckpoint()
    }
    return state
  }
  control(action, now) {
    if (action === 'start') {
      if (this.status === 'paused') {
        this.session.resume(now)
        this.validator.resetBaseline()
        if (this.checkpoint) this.validator.restoreExpCheckpoint(this.checkpoint)
        this.game.resetBaseline()
      } else {
        this.session.start('current-window', now, this.state)
        this.validator.resetBaseline(this.state)
        this.game.resetBaseline(this.state)
        this.checkpoint = this.validator.expCheckpoint()
      }
      this.status = 'recording'
      this.interrupted = false
    } else if (action === 'pause') {
      if (!this.interrupted) this.session.pause(now)
      this.status = 'paused'
    } else if (action === 'end') {
      this.session.end(now); this.status = 'ended'
    }
  }
  boundary(now) {
    this.validator.resetBaseline()
    this.game.resetBaseline()
    this.state = null
    this.observation = null
    if (this.status === 'recording' && !this.interrupted) this.session.reconnectCapture(now, now)
  }
  interrupt(now) {
    if (this.status === 'recording' && !this.interrupted) { this.session.interrupt(now); this.interrupted = true }
    this.validator.resetBaseline(); this.game.resetBaseline(); this.state = null; this.observation = null
  }
  get pickupAccounting() { return this.session.pickupAccounting }
  takeJourneyUpdate() {
    const next = this.session.journey()
    const previous = this.publishedJourney
    if (previous === next || previous && next && previous.sessionId === next.sessionId && previous.points === next.points && previous.events === next.events && previous.pendingExpSince === next.pendingExpSince) return undefined
    this.publishedJourney = next
    return next
  }
  get pickupMap() {
    const observation = this.observation
    if (!observation || !this.state) return null
    const confirmation = observation.diagnostics.metrics?.mapName?.mapConfirmation
    if (confirmation && confirmation.state !== 'ready') return { value: null, capturedAt: this.state.capturedAt, candidate: confirmation.candidateValue, conflict: confirmation.reason === 'conflict' }
    return observation.accepted.mapName ? { value: this.state.mapName, capturedAt: observation.mapName.capturedAt } : null
  }
  snapshot(now) {
    const record = this.session.current(now)
    if (!record) return null
    const rates = this.session.liveRates(now)
    const view = Object.fromEntries(['realtime', 'average'].map(mode => {
      const selected = selectExperienceReadout(rates, record, this.state, mode)
      const etaMs = selected.unit === 'percentage-points' ? selected.etaMs
        : deriveExperienceInsightsFromValues(selected.point?.requiredExp, selected.point?.absolute, selected.value, selected.etaRate).etaMs
      return [mode, { ...selected, etaMs: selected.hidden ? null : etaMs }]
    }))
    return {
      elapsed: record.activeDurationMs,
      gained: record.aggregate.expGained,
      average: rates.expPerHour.value,
      realtime: rates.expRealtime?.value ?? null,
      approximate: record.aggregate.expGainedApproximate ?? false,
      status: record.aggregate.expDisplayStatus ?? 'unavailable',
      levels: this.session.journey()?.events.filter(event => event.type === 'level-up').length ?? 0,
      chart: rates.expChart ?? null,
      view,
      mesos: { start: record.aggregate.mesosStartBalance, current: record.aggregate.mesosCurrentBalance, change: record.aggregate.mesosBalanceChange, gained: record.aggregate.mesosDelta, perHour: rates.mesosPerHour?.value ?? null },
    }
  }
}
