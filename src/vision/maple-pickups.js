// Worker host for fj.need.run pickups/monitor.ts. Frames arrive serially and are
// consumed immediately; no second frame queue or main-thread canvas is needed.
import { PickupTracker } from '../vendor/maple/pickups/tracker.js'
import { PickupTotals, pickupGroupKey, repairedCatalogIds } from '../vendor/maple/pickups/summary.js'
import { pickupRegion, readPickupRows } from '../vendor/maple/pickups/vision.js'
import { CompactTrayCheck, compactTrayCandidate, manualPickupPlacement, pickupCropScale } from '../vendor/maple/pickups/placement.js'
import { pickupMapInk, sameMapInk } from '../vendor/maple/pickups/map-evidence.js'
import { samePixelBand } from '../vendor/maple/core/same-pixels.js'
import { toPixelRect } from '../vendor/maple/core/geometry.js'
import { crop } from './pixels'
import { pickupCatalog } from '../services/maple-pickup-catalog.js'

const ANCHOR_HOLD_MS = 2400, ANCHOR_CHANGE_MS = 360, SAMPLE_GAP_MS = 800
function nearbyPlacement(a, b) {
  if (a.width !== b.width || a.height !== b.height || a.fixedRows !== b.fixedRows) return false
  const tolerance = Math.max(2, Math.round(a.uiHeight * .12))
  return ['x', 'y', 'width', 'height'].every(key => Math.abs(a.rect[key] - b.rect[key]) <= tolerance)
}
function frameCrop(frame, rect) {
  return crop(frame, { x: rect.x / frame.width, y: rect.y / frame.height, width: rect.width / frame.width, height: rect.height / frame.height })
}

export class MaplePickups {
  constructor() { this.reset() }
  reset(accounting) {
    this.trace = import.meta.env.MODE === 'validation' ? [] : undefined
    this.quantityEdit = null
    this.published = null
    clearInterval(this.timer); this.timer = undefined
    this.tracker?.cancelPending()
    this.totals = new PickupTotals()
    this.tracker = new PickupTracker('mxdc', this.totals, () => {}, import.meta.env.MODE === 'validation' ? entry => {
      this.trace.push(entry)
      if (this.trace.length > 128) this.trace.shift()
    } : undefined, accounting, undefined, pickupCatalog('mxdc'))
    this.clearSource()
  }
  clearSource() {
    this.previousAnalysis = undefined; this.comparison = undefined; this.placement = null
    this.placementSeenAt = 0; this.pendingPlacement = null; this.interrupted = null
    this.lastAt = 0; this.lastOfferAt = 0; this.lastSampleIntervalMs = 0; this.startedAt = Date.now()
    this.manualRect = undefined; this.configuration = ''; this.mapInk = undefined; this.mapRun = 0
    this.baseline = false
  }
  start(at) {
    this.startedAt = at
    clearInterval(this.timer)
    this.timer = setInterval(() => {
      const now = Date.now()
      if (!this.interrupted && now - (this.lastAt || this.startedAt) > SAMPLE_GAP_MS) this.sampleGap(now)
      this.tracker.tick(now)
    }, 250)
  }
  boundary(at) {
    this.tracker.reset(at, 'capture')
    this.clearSource()
  }
  suspend(at) {
    clearInterval(this.timer); this.timer = undefined
    this.boundary(at)
  }
  breakContinuity(reason, at) {
    this.comparison = undefined; this.previousAnalysis = undefined
    if (this.interrupted) {
      if (this.interrupted.idle || reason !== 'location' && this.interrupted.reason === 'location') {
        this.interrupted.idle = false; this.interrupted.reason = reason
        this.tracker.reset(at, reason)
      }
      return
    }
    this.interrupted = { at: this.lastAt || this.startedAt, reason, idle: false }
    if (reason === 'location') this.tracker.reanchor(at)
    else this.tracker.reset(at, reason)
  }
  closeGap(at) {
    if (this.interrupted) this.tracker.gap(this.interrupted.reason, Math.min(this.interrupted.at, at), at)
    this.interrupted = null
  }
  sampleGap(at) {
    if (!this.placement?.fixedRows) { this.breakContinuity(this.placement ? 'capture' : 'location', at); return }
    if (this.interrupted) return
    this.interrupted = { at: this.lastAt || this.startedAt, reason: 'capture', idle: true }
    this.tracker.samplingPaused(at)
  }
  snapshot() {
    return { ...this.totals.snapshot(), recent: this.totals.recent }
  }
  takeTrace() { return this.trace?.splice(0) }
  takeUpdate(next) {
    const prior = this.published
    const same = (a, b) => a.length === b.length && a.every((value, index) => value === b[index])
    if (prior && next.initialized === prior.initialized && next.mesos === prior.mesos && next.acceptedCount === prior.acceptedCount
      && next.recent === prior.recent && same(next.items, prior.items) && same(next.gaps, prior.gaps) && same(next.issues ?? [], prior.issues ?? [])) return undefined
    this.published = next
    return next
  }
  setPrice(groupKey, price) {
    if (price !== null && (!Number.isSafeInteger(price) || price < 0)) throw new Error('单价必须为非负整数')
    const items = this.totals.snapshot().items, repaired = repairedCatalogIds(items)
    if (!items.some(item => pickupGroupKey(item, 'mxdc', repaired) === groupKey)) throw new Error('该拾取记录已变化，请重新打开')
    this.totals.setCustomPrice(groupKey, price ?? undefined, 'mxdc')
    return this.snapshot()
  }
  beginQuantityEdit(sequence) {
    const item = this.totals.snapshot().items.find(item => item.firstSequence === sequence)
    if (!item) throw new Error('该拾取记录已变化，请重新打开')
    const commit = this.totals.beginQuantityEdit(item)
    if (!commit) throw new Error('该拾取记录无法修改')
    const token = crypto.randomUUID()
    this.quantityEdit = { token, commit }
    return { token, item }
  }
  commitQuantityEdit(token, quantity) {
    if (!Number.isSafeInteger(quantity) || quantity < 0) throw new Error('数量必须为非负整数')
    if (this.quantityEdit?.token !== token || !this.quantityEdit.commit(quantity)) throw new Error('该拾取记录已变化，请重新打开')
    this.quantityEdit = null
    return this.snapshot()
  }
  cancelQuantityEdit(token) {
    if (this.quantityEdit?.token === token) this.quantityEdit = null
  }
  locate(width, height, at, hud) {
    const previous = this.placement
    const saved = this.manualRect && previous?.width === width && previous.height === height ? previous : null
    if (saved && (saved.correctionReason || this.comparison)) return saved
    const region = pickupRegion('mxdc', hud, false, width, height)
    if (this.manualRect) {
      const rect = saved?.rect ?? toPixelRect(this.manualRect, width, height)
      const manual = saved ?? { width, height, rect, ...manualPickupPlacement('mxdc', rect, hud?.rect.height, height) }
      const standard = compactTrayCandidate('mxdc', hud, rect, region, width, height)
      if (standard) this.comparison = { check: new CompactTrayCheck(), placement: { ...manual, ...standard, originalRegion: rect, correctionReason: 'compact-category-rows' } }
      return manual
    }
    if (!region || !hud) {
      this.pendingPlacement = null
      return previous && previous.width === width && previous.height === height && at - this.placementSeenAt <= ANCHOR_HOLD_MS ? previous : null
    }
    const placement = { width, height, rect: toPixelRect(region, width, height), uiHeight: hud.rect.height * height, fixedRows: region.fixedRows, trayHeight: region.trayHeight }
    if (region.originalRegion) { placement.originalRegion = toPixelRect(region.originalRegion, width, height); placement.correctionReason = 'compact-border' }
    if (!previous || previous.width !== width || previous.height !== height) {
      this.placementSeenAt = at; this.pendingPlacement = null; return placement
    }
    if (hud.rect.width >= .97 && previous.fixedRows && !placement.fixedRows && hud.rect.y + hud.rect.height >= .985 && Math.abs(placement.uiHeight - previous.uiHeight) <= previous.uiHeight * .2) {
      this.placementSeenAt = at; this.pendingPlacement = null; return previous
    }
    if (nearbyPlacement(previous, placement)) { this.placementSeenAt = at; this.pendingPlacement = null; return previous }
    const pending = this.pendingPlacement
    if (!pending || !nearbyPlacement(pending.placement, placement)) this.pendingPlacement = { placement, at }
    else if (at - pending.at >= ANCHOR_CHANGE_MS) { this.placementSeenAt = at; this.pendingPlacement = null; return placement }
    return at - this.placementSeenAt <= ANCHOR_HOLD_MS ? previous : null
  }
  crop(frame, { rect, uiHeight, fixedRows, trayHeight }, at) {
    const scale = pickupCropScale(rect)
    let pixels = frameCrop(frame, rect)
    if (scale !== 1) {
      const native = this.sourceCanvas ??= new OffscreenCanvas(pixels.width, pixels.height)
      if (native.width !== pixels.width || native.height !== pixels.height) { native.width = pixels.width; native.height = pixels.height }
      native.getContext('2d').putImageData(pixels, 0, 0)
      const width = Math.round(rect.width * scale), height = Math.round(rect.height * scale)
      const canvas = this.scaledCanvas ??= new OffscreenCanvas(width, height)
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height }
      const context = canvas.getContext('2d', { willReadFrequently: true })
      context.drawImage(native, 0, 0, canvas.width, canvas.height)
      pixels = context.getImageData(0, 0, canvas.width, canvas.height)
    }
    return { at, rect, intervalMs: this.lastSampleIntervalMs, pixels, uiHeight: uiHeight * scale, fixedRows, trayHeight: trayHeight && Math.round(trayHeight * scale) }
  }
  analyze({ pixels, uiHeight, at, rect, intervalMs, fixedRows, trayHeight }, prior) {
    const compatible = prior && prior.uiHeight === uiHeight && prior.fixedRows === fixedRows && prior.trayHeight === trayHeight
    const rows = compatible && samePixelBand(prior.pixels, pixels) ? prior.rows.map(row => ({ ...row }))
      : readPickupRows(pixels, uiHeight, 'mxdc', fixedRows, trayHeight, !!this.manualRect, compatible ? prior : undefined)
    const sx = rect.width / pixels.width, sy = rect.height / pixels.height
    for (const row of rows) {
      row.sourceRect = { x: rect.x + Math.round((row.cropLeft ?? pixels.width - row.pixels.width) * sx), y: rect.y + Math.round((row.cropTop ?? 0) * sy), width: Math.round(row.pixels.width * sx), height: Math.round(row.pixels.height * sy) }
      row.intervalMs = intervalMs
    }
    return { pixels, uiHeight, at, rect, intervalMs, fixedRows, trayHeight, rows }
  }
  submit(frame) {
    this.previousAnalysis = frame
    this.tracker.sample(frame.rows, frame.at, frame.fixedRows ? frame.pixels : undefined)
  }
  consume(frame, alternative) {
    const probe = this.comparison
    if (!probe || !alternative) { this.submit(this.analyze(alternative ?? frame, this.previousAnalysis)); return }
    const manual = this.analyze(frame, probe.pending?.manual ?? this.previousAnalysis)
    const standard = this.analyze(alternative, probe.pending?.standard ?? probe.baseline)
    const choice = probe.check.compare(manual.rows, standard.rows, frame.at)
    if (choice === 'pending') { probe.pending = { manual, standard }; return }
    if (choice === 'corrected' && probe.pending) {
      this.tracker.reanchor(probe.pending.standard.at)
      if (probe.baseline) this.tracker.baseline(probe.baseline.rows, probe.baseline.at)
      this.placement = probe.placement; this.comparison = undefined
      this.submit(probe.pending.standard); this.submit(standard); return
    }
    if (probe.pending) this.submit(probe.pending.manual)
    probe.pending = undefined; probe.baseline = standard; this.submit(manual)
  }
  observeMap(frame, region, at) {
    const rect = region && toPixelRect(region, frame.width, frame.height)
    const key = rect && [frame.width, frame.height, rect.x, rect.y, rect.width, rect.height].join('/')
    const value = rect && rect.width * rect.height <= 48_000 ? pickupMapInk(frameCrop(frame, rect), true) : null
    if (!key || !value) this.mapInk = undefined
    else if (!this.mapInk || this.mapInk.region !== key || !sameMapInk(this.mapInk.value, value)) { this.mapInk = { region: key, value }; this.mapRun++ }
    this.tracker.observeMapFrame(at, this.mapInk ? this.mapRun : null)
  }
  inspect(frame, settings, profile, at, mapReading) {
    if (!settings.lootEnabled || !profile || at <= this.lastAt) return this.snapshot()
    const configuration = JSON.stringify([frame.width, frame.height, settings.regions.loot, settings.regions.game])
    if (configuration !== this.configuration) {
      this.boundary(at); this.configuration = configuration; this.manualRect = settings.regions.loot
    }
    const anchor = Object.values(profile.autoRois).find(value => value.barRect)
    const hud = anchor ? { rect: profile.hudRect, method: 'detected', confidence: 1, hudVariant: anchor.hudVariant } : null
    const placement = this.locate(frame.width, frame.height, at, hud)
    if (!placement) { this.breakContinuity('location', at); return this.snapshot() }
    this.lastSampleIntervalMs = this.lastAt ? at - this.lastAt : 0
    if (this.placement && placement !== this.placement) this.breakContinuity('location', at)
    else if (!this.interrupted && this.lastAt && at - this.lastAt > SAMPLE_GAP_MS) this.sampleGap(at)
    this.closeGap(at); this.placement = placement; this.lastAt = at
    const current = this.crop(frame, placement, at)
    const alternative = this.comparison && this.crop(frame, this.comparison.placement, at)
    const map = profile.autoRois.mapName
    this.observeMap(frame, map?.textRect ?? map?.rect, at)
    if (mapReading) this.tracker.setMap(mapReading.value, mapReading.capturedAt, mapReading.candidate, mapReading.conflict, at)
    if (!this.baseline && placement.fixedRows) {
      this.previousAnalysis = this.analyze(current)
      this.tracker.baseline(this.previousAnalysis.rows, at)
      if (alternative) this.comparison.baseline = this.analyze(alternative)
    } else this.consume(current, alternative)
    this.baseline = true; this.tracker.tick(at)
    return this.snapshot()
  }
  nextOcr(now) { return now - this.lastOfferAt < 250 ? null : this.tracker.nextOcr(now) }
  offer(engine, shortTurn = false) {
    const now = Date.now()
    if (!engine.auxiliaryReady || now - this.lastOfferAt < 250) return
    if (this.tracker.offer(engine, now, { shortTurn })) { this.lastOfferAt = now; return this.tracker.waitForCurrent() }
  }
  async finish(at, engine, waitForCore) {
    clearInterval(this.timer); this.timer = undefined
    if (this.comparison?.pending) this.submit(this.comparison.pending.manual)
    this.comparison = undefined
    let expired = false, timer
    const timeout = new Promise(resolve => { timer = setTimeout(() => { expired = true; resolve() }, 2000) })
    try {
      await Promise.race([Promise.all([this.tracker.waitForCurrent(), waitForCore()]), timeout])
      while (!expired && engine.auxiliaryReady && this.tracker.offer(engine, Date.now(), { finishing: true })) await Promise.race([this.tracker.waitForCurrent(), timeout])
      if (!expired) await Promise.race([this.tracker.waitForCatalog(at), timeout])
    } finally {
      clearTimeout(timer); this.tracker.reset(at); this.closeGap(at); this.clearSource()
    }
    return this.snapshot()
  }
}
