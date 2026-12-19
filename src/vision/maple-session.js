import preset from '../vendor/maple/presets/mxdc/index.js'
import { ReadingValidator } from '../vendor/maple/core/reading-validator.js'
import { GameStateEngine } from '../vendor/maple/core/game-state-engine.js'
import { SessionEngine } from '../vendor/maple/core/session-engine.js'
import { selectExperienceReadout } from '../vendor/maple/ui/experience-readout.js'
import { deriveDisplayExperience, deriveExperienceInsightsFromValues } from '../vendor/maple/core/live-insights.js'
import { SessionStartExpConsensus } from '../vendor/maple/core/session-start-baseline.js'
import { performanceConfigs } from '../vendor/maple/core/performance-settings.js'

const baselineMaxAge = 2000
function startCandidate(observation, now) {
  const sample = observation?.expExactCandidate
  if (!sample || sample.sourceAt > now || sample.value.estimated) return
  const confirmed = observation.accepted.level && observation.level.value === sample.level
    && sample.levelSourceAt != null && sample.levelSourceAt <= sample.sourceAt
    && sample.sourceAt - sample.levelSourceAt <= baselineMaxAge
  return confirmed ? sample : { ...sample, level: null, levelSourceAt: null }
}

function displayPoint(point, required, waitingForLevel) {
  if (!point) return
  const { currentExp, requiredExp } = deriveDisplayExperience(required, point.ratio, point.absolute,
    waitingForLevel ? 'unknown-level' : point.percentageRounding)
  return { absolute: currentExp, ratio: point.ratio, requiredExp }
}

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
  constructor(recognizer) {
    this.recognizer = recognizer
    const { metricRecognitionIntervalsMs: intervals, processingFpsLimit } = performanceConfigs.default
    const sampleMs = Math.max(intervals.exp, 1000 / processingFpsLimit)
    this.session.setExpSamplingInterval(sampleMs)
    this.session.setExpReadoutInterval(Math.max(sampleMs, intervals.level))
  }
  prepareStart(requestedAt) {
    const preview = startCandidate(this.observation, requestedAt)
    const consensus = new SessionStartExpConsensus(requestedAt, .62,
      preview && requestedAt - preview.sourceAt <= baselineMaxAge ? preview : undefined, true)
    return now => {
      const observation = this.observation, state = this.state
      const { confirmed, status } = consensus.observe(startCandidate(observation, now))
      if (!confirmed) return { status }
      const { mesos } = observation
      const fresh = observation.accepted.mesos && mesos.value !== null && state.mesos === mesos.value
        && state.observedAt?.mesos === mesos.capturedAt && confirmed.sourceAt >= mesos.capturedAt
        && confirmed.sourceAt - mesos.capturedAt <= baselineMaxAge
      const baseline = {
        ...state, capturedAt: confirmed.sourceAt, level: confirmed.level, exp: confirmed.value,
        mesos: fresh ? state.mesos : null,
        observedAt: { ...state.observedAt, level: confirmed.levelSourceAt, exp: confirmed.sourceAt, mesos: fresh ? mesos.capturedAt : null },
        confidence: { ...state.confidence, exp: confirmed.confidence },
      }
      return { status, baseline }
    }
  }
  get finalSampleReady() {
    const observation = this.observation
    return ['level', 'exp'].every(key => observation?.accepted[key] && observation[key].availability === 'available'
      && observation[key].capturedAt === observation.capturedAt && observation.diagnostics.metrics?.[key]?.status !== 'confirming')
  }
  resume(now) {
    this.session.resume(now)
    this.validator.resetBaseline()
    if (this.checkpoint) this.validator.restoreExpCheckpoint(this.checkpoint)
    this.game.resetBaseline()
    this.interrupted = false
  }
  observe(raw) {
    if (this.status === 'recording' && this.interrupted) this.resume(raw.capturedAt)
    const observation = this.validator.validate(raw)
    if (this.recognizer) {
      const reviews = [
        [observation.expExactCandidate?.sourceAt, observation.expCandidateAdmission],
        [observation.expExactEvidence?.sourceAt, observation.expEvidenceAdmission],
        [observation.expPercentCandidate?.sourceAt, observation.expEstimatedAdmission],
      ].filter(([at, admission]) => at !== undefined && admission).sort(([a], [b]) => a - b)
      for (const [at, admission] of reviews) {
        this.recognizer.observeExpAdmission(at, admission.status === 'accepted',
          admission.invalidReason === 'missing-level' || admission.levelRequiredAt !== undefined)
      }
    }
    this.observation = observation
    const { state, events } = this.game.apply(this.session.current(raw.capturedAt)?.id ?? 'preview', observation)
    this.state = state
    if (this.status === 'recording') {
      this.session.ingestWithAccounting(state, events, observation)
      this.checkpoint = this.validator.expCheckpoint()
    }
    return state
  }
  control(action, now, baseline) {
    if (action === 'start') {
      if (this.status === 'paused') {
        this.resume(now)
      } else {
        if (!baseline) throw new Error('尚未确认起始经验')
        this.state = baseline
        this.session.start('current-window', baseline.capturedAt, baseline)
        this.validator.resetBaseline(baseline)
        this.game.resetBaseline(baseline)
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
  get previewExp() {
    const exp = this.state?.exp
    if (exp?.absolute == null && exp?.ratio == null) return null
    const point = displayPoint(exp, exp.requiredExp)
    return { current: point.absolute, total: point.requiredExp, percent: point.ratio == null ? null : point.ratio * 100 }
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
    const realtime = selectExperienceReadout(rates, record, this.state)
    const point = displayPoint(realtime.point,
      rates.expReadout ? realtime.point?.requiredExp : this.state?.exp.requiredExp,
      record.aggregate.partialExp?.waitingForLevel)
    const readout = selected => {
      const etaPoint = rates.expReadout ? selected.point : point
      const etaMs = selected.unit === 'percentage-points' ? selected.etaMs
        : deriveExperienceInsightsFromValues(etaPoint?.requiredExp, etaPoint?.absolute, selected.value, selected.etaRate).etaMs
      return { ...selected, point, etaMs: selected.hidden ? null : etaMs }
    }
    return {
      elapsed: record.activeDurationMs,
      gained: record.aggregate.expGained,
      average: rates.expPerHour.value,
      trend: realtime.allowTrend && rates.expRealtime?.direction && Math.abs(rates.expRealtime.delta) >= 1
        ? { direction: rates.expRealtime.direction, delta: rates.expRealtime.delta } : null,
      approximate: record.aggregate.expGainedApproximate ?? false,
      status: record.aggregate.expDisplayStatus ?? 'unavailable',
      levels: this.session.journey()?.events.filter(event => event.type === 'level-up').length ?? 0,
      chart: rates.expChart ?? null,
      view: { realtime: readout(realtime), average: readout(selectExperienceReadout(rates, record, this.state, 'average')) },
      mesos: { start: record.aggregate.mesosStartBalance, current: record.aggregate.mesosCurrentBalance, change: record.aggregate.mesosBalanceChange, gained: record.aggregate.mesosDelta, perHour: rates.mesosPerHour?.value ?? null },
    }
  }
}
