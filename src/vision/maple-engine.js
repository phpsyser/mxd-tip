import preset from '../vendor/maple/presets/mxdc/index.js'
import { getSharedOcrEngine } from '../vendor/maple/services/ocr-engine.js'
import { validateMxdcLayout } from '../vendor/maple/presets/mxdc/layout-locator.js'
import { DEFAULT_CAPTURE_FPS } from '../vendor/maple/core/recognition-settings.js'
import { performanceConfigs } from '../vendor/maple/core/performance-settings.js'

const performanceConfig = performanceConfigs.default
export const CORE_RECOGNITION_INTERVAL_MS = 1000 / performanceConfig.processingFpsLimit

export class MapleEngine {
  onIdle = null
  onCompletion = null
  processing = false
  pendingExp = null
  deliveryEpoch = 0
  lastCompletionAt = -Infinity
  invalidateDelivery() {
    this.deliveryEpoch++
    this.pendingExp = null
    this.lastCompletionAt = -Infinity
    this.lastReading = null
    this.lastRecognizedAt = -Infinity
  }
  observeExpAdmission(at, accepted, needsLevel) {
    this.recognizer.observeExpAdmission(at, accepted, needsLevel)
  }
  completeExp(result, epoch) {
    if (epoch !== this.deliveryEpoch || result.capturedAt <= this.lastCompletionAt) return
    if (this.processing) {
      if (!this.pendingExp || this.pendingExp.capturedAt < result.capturedAt) this.pendingExp = result
      return
    }
    const previous = this.lastReading
    if (!previous) return
    this.lastCompletionAt = result.capturedAt
    if (previous.diagnostics.metrics?.exp?.completion?.capturedAt >= result.capturedAt) return
    const { diagnostic, exp, expExactCandidate, expExactEvidence, expPercentCandidate, sourceId } = result
    const metric = diagnostic && { ...diagnostic, completion: diagnostic.completion && { ...diagnostic.completion, deliveredAt: Date.now() } }
    this.lastReading = {
      ...previous, capturedAt: Math.max(previous.capturedAt, result.capturedAt),
      exp, expExactCandidate, expExactEvidence, expPercentCandidate,
      ...(sourceId ? { metricSourceIds: { ...previous.metricSourceIds, exp: sourceId } } : {}),
      diagnostics: { ...previous.diagnostics, metrics: { ...previous.diagnostics.metrics, exp: metric } },
    }
    this.onCompletion(this.lastReading)
  }
  constructor() {
    this.recognizer = preset.createRecognizer()
    this.profile = null; this.lastLocate = 0; this.locating = false; this.layoutError = ''; this.generation = 0
    this.settings = null; this.source = ''; this.settingsSource = ''
    this.lastRecognizedAt = -Infinity; this.lastReading = null
    this.createLocator()
  }
  createLocator() {
    this.locator?.terminate()
    this.locator = new Worker(new URL('./layout.worker.js', import.meta.url), { type: 'module' })
    this.locator.onmessage = ({ data }) => {
      if (data.id !== this.generation || !this.profile) return
      this.locating = false; this.layoutError = data.error ?? ''
      if (data.result) {
        if (data.result.hud) this.profile.hudRect = data.result.hud
        this.profile.autoRois = { ...this.profile.autoRois, ...data.result.regions }
      }
    }
    this.locator.onerror = event => { event.preventDefault(); this.locating = false; this.layoutError = `自动定位线程错误：${event.message}` }
  }
  async init() { await this.recognizer.warmup() }
  waitForIdle() { return this.recognizer.waitForIdle() }
  interrupt() { this.invalidateDelivery(); this.recognizer.resetContinuity(); this.recognizer.requestMetrics(['exp', 'level']) }
  startSession(time, resume) {
    if (resume) return this.interrupt()
    this.invalidateDelivery()
    this.recognizer.beginSession(time)
  }
  async reset() {
    this.invalidateDelivery()
    this.generation++; this.createLocator()
    await this.recognizer.waitForIdle()
    this.recognizer.dispose(); this.recognizer = preset.createRecognizer()
    this.profile = null; this.lastLocate = 0; this.locating = false; this.layoutError = ''; this.source = ''; this.settings = null
  }
  async recognize(frame, settings, capturedAt, priority) {
    const configurationChanged = settings !== this.settings
    if (configurationChanged) this.settingsSource = JSON.stringify(settings.regions.game)
    const source = `${frame.width}x${frame.height}:${this.settingsSource}`
    if (!priority && !configurationChanged && source === this.source && this.lastReading && capturedAt - this.lastRecognizedAt < CORE_RECOGNITION_INTERVAL_MS) return this.lastReading
    if (source !== this.source) {
      if (this.profile) await this.reset()
      this.source = source
      this.profile = {
        id: crypto.randomUUID(), name: '当前窗口', presetId: preset.id, presetVersion: preset.version, layoutVersion: preset.layoutVersion,
        sourceWidth: frame.width, sourceHeight: frame.height, hudRect: preset.hud.fallback,
        roiOverrides: {}, colorCalibration: {}, autoRois: {},
        recognition: { captureFps: DEFAULT_CAPTURE_FPS, metricRecognitionIntervalsMs: { ...performanceConfig.metricRecognitionIntervalsMs }, metricRecognitionIntervalsVersion: 2, minConfidence: .62, ocrChangeThreshold: .025 },
        createdAt: capturedAt, updatedAt: capturedAt,
      }
    }
    if (settings !== this.settings) {
      this.profile.roiOverrides = Object.fromEntries(['exp', 'hp', 'mp'].filter(key => settings.regions[key]).map(key => [key, settings.regions[key]]))
      Object.assign(this.profile.recognition.metricRecognitionIntervalsMs, { hp: settings.vitalsEnabled ? 2000 : 0, mp: settings.vitalsEnabled ? 2000 : 0, mesos: settings.mesosEnabled ? 1000 : 0 })
      this.settings = settings
    }
    if (!this.locating && capturedAt - this.lastLocate > 5000) {
      const hasHud = ['hp', 'mp', 'exp'].filter(key => this.profile.autoRois[key]).length >= 2
      const metrics = !hasHud ? ['hp', 'mp', 'exp', 'level', 'jobName'] : !this.profile.autoRois.mapName ? ['mapName'] : settings.mesosEnabled && !this.profile.autoRois.mesos ? ['mesos'] : []
      if (metrics.length) {
        this.locating = true
        this.locator.postMessage({ id: this.generation, frame, metrics, hint: { hud: this.profile.hudRect, regions: this.profile.autoRois } })
      }
      this.lastLocate = capturedAt
    }
    const checked = validateMxdcLayout(frame, { hud: this.profile.hudRect, regions: this.profile.autoRois, diagnostics: {} })
    this.profile.autoRois = checked.regions
    if (priority?.action === 'start') await this.recognizer.preparePriorityRecognition(Infinity, priority.signal)
    this.lastRecognizedAt = capturedAt
    const epoch = this.deliveryEpoch
    this.processing = true
    try {
      this.lastReading = await this.recognizer.recognize({
        frame, capturedAt, profile: this.profile, hudRect: this.profile.hudRect,
        hudConfidence: Object.keys(checked.regions).length ? .95 : 0,
        samplingIntervalMs: CORE_RECOGNITION_INTERVAL_MS, onOcrIdle: this.onIdle,
        onExpCompleted: result => this.completeExp(result, epoch),
        ...(priority && { mode: 'settlement', requestedMetrics: ['level', 'exp'], signal: priority.signal }),
      })
    } finally { this.processing = false }
    if (this.pendingExp) {
      const pending = this.pendingExp
      this.pendingExp = null
      this.onCompletion(this.lastReading)
      this.completeExp(pending, epoch)
    }
    return this.lastReading
  }
  async text(image) {
    const reading = await getSharedOcrEngine(preset.remoteResources.ocrModels).recognizeAuxiliary(image, { textRecScoreThresh: .7 })
    if (!reading) return null
    const items = reading.items.filter(item => item.confidence >= .7).sort((a, b) => Math.min(...a.polygon.map(point => point[1])) - Math.min(...b.polygon.map(point => point[1])))
    return { ...reading, text: items.map(item => item.text).join('') }
  }
  get regions() { return this.profile?.autoRois ?? {} }
  get auxiliary() { return getSharedOcrEngine(preset.remoteResources.ocrModels) }
  get statisticsDelayed() { return this.recognizer.statisticsDelayed(Date.now()) }
}
