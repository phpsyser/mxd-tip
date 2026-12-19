// ImageData/Worker host adaptation of fj.need.run consumables/monitor.ts.
// Matching, counter confirmation, jump guards and OCR votes follow BarMonitor.
import { samePixelBand } from '../vendor/maple/core/same-pixels.js'
import { toPixelRect } from '../vendor/maple/core/geometry.js'
import { locateBar, slotRect, slotNames, croppedIconError, iconError, signature, signatureDistance } from '../vendor/maple/consumables/vision.js'
import { counterBand, hasCounterSuffix, inspectCounter } from '../vendor/maple/consumables/digits.js'
import { ConsumptionLedger, QuantityConfirmation, shortenedCounter } from '../vendor/maple/consumables/ledger.js'
import { crop } from './pixels'
import { itemPixels } from './item-pixels.js'

const allowedCounterChange = elapsed => Math.min(100, 20 + Math.ceil(elapsed * 20 / 1000))
function detectIn(frame, region) {
  const image = crop(frame, region), found = locateBar(image, true)
  if (!found) return null
  const p = toPixelRect(region, frame.width, frame.height), r = found.region
  return { layout: found.layout, region: { x: (p.x + r.x * image.width) / frame.width, y: (p.y + r.y * image.height) / frame.height, width: r.width * image.width / frame.width, height: r.height * image.height / frame.height } }
}
function findBar(frame, previous) {
  if (previous) {
    const r = previous.region, x = Math.max(0, r.x - r.width * .7), y = Math.max(0, r.y - r.height)
    const found = detectIn(frame, { x, y, width: Math.min(1, r.x + r.width * 1.9) - x, height: Math.min(1, r.y + r.height * 2.6) - y })
    if (found) {
      const n = found.region
      const dx = Math.max(Math.abs(n.x - r.x), Math.abs(n.x + n.width - r.x - r.width)) * frame.width
      const dy = Math.max(Math.abs(n.y - r.y), Math.abs(n.y + n.height - r.y - r.height)) * frame.height
      return found.layout === previous.layout && Math.max(dx, dy) <= 1.5 ? previous : found
    }
  }
  return detectIn(frame, { x: .36, y: .64, width: .64, height: .36 })
}

export class MapleConsumables {
  settings = null
  signature = ''
  dimensions = ''
  bar = null
  locatedAt = -Infinity
  previousAt = 0
  icons = new Map()
  votes = new Map()
  confirmedCounts = new Map()
  counterJumps = new Map()
  digests = new Map()
  pending = new Map()
  version = 0
  lastOCR = -Infinity
  readings = {}
  ledger = new ConsumptionLedger()
  status = 'idle'
  issue = ''

  boundary(at, reason) {
    this.ledger.gap(at, reason)
    this.votes.clear(); this.confirmedCounts.clear(); this.counterJumps.clear(); this.digests.clear(); this.pending.clear()
    this.version++; this.readings = {}
  }
  reset() {
    this.boundary(Date.now(), 'reset'); this.ledger.reset(); this.status = 'idle'
    this.settings = null; this.signature = ''; this.dimensions = ''; this.icons.clear()
    this.bar = null; this.locatedAt = -Infinity; this.previousAt = 0; this.lastOCR = -Infinity; this.issue = ''
  }
  control(action, at) {
    if (action === 'start' && this.status !== 'paused') this.ledger.reset()
    this.boundary(at, `session-${action}`)
    this.status = action === 'start' ? 'recording' : action === 'pause' ? 'paused' : 'ended'
  }
  get consumption() { return this.ledger.snapshot?.items.map(({ id, name, current, consumed }) => ({ id, name, current, consumed })) ?? [] }
  setConsumed(item, consumed, at) {
    if (this.status === 'idle') throw new Error('请先开始记录')
    if (!Number.isSafeInteger(consumed) || consumed < 0) throw new Error('消耗数量必须是非负整数')
    this.ledger.setConsumed(item, consumed, at)
  }
  checkCounterJump(itemId, trusted, value, at) {
    const pending = this.counterJumps.get(itemId)
    const allowance = pending?.allowance ?? allowedCounterChange(at - trusted.at)
    if (Math.abs(value - trusted.value) <= allowance) { this.counterJumps.delete(itemId); return null }
    const continues = pending && at - pending.at <= 750 && Math.abs(value - pending.value) <= allowedCounterChange(at - pending.at)
    const since = continues ? pending.since : at
    if (at - since >= 1000) { this.counterJumps.delete(itemId); return 'counter-rebased' }
    this.counterJumps.set(itemId, { at, value, since, allowance })
    return continues ? 'pending' : 'counter-jump'
  }
  refreshLayout(frame, at) {
    const next = this.settings.consumables.some(item => !item.region) ? findBar(frame, this.bar) : null
    const previous = this.bar
    const moved = next && previous && ['x', 'y', 'width', 'height'].some(k => Math.abs(next.region[k] - previous.region[k]) > .008)
    const changed = previous?.layout !== next?.layout || !!moved
    if (changed) this.boundary(at, 'layout')
    this.bar = next; this.locatedAt = at
    return changed
  }
  async inspect(frame, settings, at) {
    const dimensions = `${frame.width}x${frame.height}`
    if (settings !== this.settings || dimensions !== this.dimensions) {
      const configuration = JSON.stringify([settings.consumables.map(({ id, image, region, signature, catalog }) => [id, image, region, signature, catalog]), dimensions, settings.regions.game])
      if (configuration !== this.signature) {
        this.boundary(at, 'configuration'); this.icons.clear(); this.bar = null; this.locatedAt = -Infinity
        for (const item of settings.consumables) {
          const pixels = await itemPixels(item, item.catalog ? undefined : 32)
          this.icons.set(item.id, { pixels, screenshot: !item.catalog && !pixels.data.some((v, i) => i % 4 === 3 && v < 100) })
        }
        this.signature = configuration
      }
      this.settings = settings; this.dimensions = dimensions
    }
    if (at <= this.previousAt) return this.readings
    if (this.previousAt && at - this.previousAt > 1500) { this.boundary(at, 'source-gap'); this.locatedAt = -Infinity }
    this.previousAt = at
    if (!settings.consumables.length) return this.readings
    if (at - this.locatedAt > 1200) this.refreshLayout(frame, at)
    const items = settings.consumables
    const manual = items.filter(item => item.region)
    const slots = this.bar ? slotNames[this.bar.layout].map((_, i) => ({ image: crop(frame, slotRect(this.bar.layout, this.bar.region, i)), bound: null })) : []
    slots.push(...manual.map(item => ({ image: crop(frame, item.region), bound: item.id, bindingSignature: item.signature })))
    const boundIds = new Set(manual.map(item => item.id)), seen = new Map(), ambiguous = new Set()
    for (let index = 0; index < slots.length; index++) {
      const { image: img, bound, bindingSignature } = slots[index]
      let hit = this.digests.get(index)
      const split = Math.min(img.height, bound ? Math.floor(img.height * .56) + 1 : Math.floor(img.height * .70) + Math.max(1, Math.round(img.width / 45)) + 1)
      const sameIcon = hit && samePixelBand(img, hit.pixels, 0, split)
      if (!hit || !sameIcon || !samePixelBand(img, hit.pixels, split)) {
        let id = null, tied = [], error = 0
        if (hit && sameIcon) { id = hit.id; tied = hit.ambiguous; error = hit.error }
        else if (bound) {
          if (bindingSignature && signatureDistance(signature(img), bindingSignature) < 24) id = bound
        } else {
          const scores = [...this.icons].filter(([id]) => !boundIds.has(id)).map(([id, icon]) => ({ id, e: icon.screenshot ? croppedIconError(img, icon.pixels) * 36 / 29 : iconError(img, icon.pixels) })).sort((a, b) => a.e - b.e)
          if (scores[0] && scores[0].e < 36) {
            if (!scores[1] || scores[1].e - scores[0].e > 8) { id = scores[0].id; error = scores[0].e }
            else tied = scores.filter(s => s.e - scores[0].e <= 8).map(s => s.id)
          }
        }
        const sameNumberBand = hit && id && hit.id === id && samePixelBand(img, hit.pixels, Math.floor(img.height * .48), Math.ceil(img.height * .95))
        if (sameNumberBand) { hit.pixels = img; hit.error = error }
        else {
          this.pending.delete(index)
          const counter = id ? inspectCounter(img, hit?.counter?.inset) : undefined
          const last = id ? this.confirmedCounts.get(id) : undefined
          if (counter && last?.slot === index && (shortenedCounter(last.value, counter.candidate) || (counter.value !== null && last.value - counter.value > 1 && String(counter.value).length < String(last.value).length && last.box && hasCounterSuffix(img, counter.box, last.box)))) {
            counter.partial = true; counter.value = null; counter.box = counterBand(img)
          }
          hit = { pixels: img, id, value: counter?.value ?? null, counter, ambiguous: tied, error }
          if (counter?.value === null) this.pending.set(index, { image: img, tries: 0, at, firstAt: at })
          this.digests.set(index, hit)
        }
      }
      if (hit.id) {
        const pending = this.pending.get(index)
        if (pending && pending.attemptAt === pending.at && at > pending.at) { pending.image = img; pending.at = at }
        const list = seen.get(hit.id) ?? []; list.push({ slot: index, value: hit.value, error: hit.error }); seen.set(hit.id, list)
      }
      for (const id of hit.ambiguous) ambiguous.add(id)
    }
    this.commit(items, seen, ambiguous, at, () => this.refreshLayout(frame, at))
    return this.readings
  }
  commit(items, seen, ambiguous, at, refresh) {
    for (const item of items) {
      const candidates = seen.get(item.id) ?? [], best = Math.min(...candidates.map(slot => slot.error))
      const matches = candidates.filter(slot => slot.error <= best + 8), nums = matches.map(m => m.value)
      for (const slot of candidates) if (slot.error > best + 8) this.pending.delete(slot.slot)
      const previous = this.readings[item.id], slots = matches.map(m => m.slot)
      if (previous && !slots.some(s => previous.slots.includes(s))) {
        this.votes.delete(item.id); this.counterJumps.delete(item.id)
        if (previous.slots.length && slots.length) { this.confirmedCounts.delete(item.id); this.ledger.gap(at, 'slot-change', item.id) }
      }
      const vote = this.votes.get(item.id) ?? new QuantityConfirmation(); this.votes.set(item.id, vote)
      const conflict = ambiguous.has(item.id) || new Set(nums).size > 1
      const value = vote.read(at, conflict ? [] : nums)
      const state = !this.bar && !item.region ? 'locating' : conflict ? 'ambiguous' : !matches.length ? 'unmatched' : nums[0] === null ? 'unreadable' : value === null ? 'confirming' : 'confirmed'
      const last = this.confirmedCounts.get(item.id), counter = this.digests.get(slots[0])?.counter
      const partial = state === 'unreadable' && matches.some(m => this.digests.get(m.slot)?.counter?.partial)
      let holdingJump = false
      if (state === 'confirmed' && value !== null) {
        if (last && last.value !== value && this.counterJumps.get(item.id)?.value !== value && this.locatedAt !== at && refresh()) return
        const jump = this.status === 'recording' && last ? this.checkCounterJump(item.id, last, value, at) : null
        holdingJump = jump === 'counter-jump' || jump === 'pending'
        if (!holdingJump) {
          if (jump === 'counter-rebased') this.ledger.gap(at, jump, item.id)
          this.confirmedCounts.set(item.id, { at, value, slot: slots[0], box: counter?.value === value ? counter.box : undefined })
          if (this.status === 'recording') this.ledger.observe(item, value, at)
        }
      } else if (state !== 'confirming') {
        this.counterJumps.delete(item.id)
        const sameIconTransition = state === 'unreadable' && last && at - last.at <= 1800
        if (!sameIconTransition && !partial) this.ledger.gap(at, state, item.id)
      }
      if (state === 'ambiguous' || state === 'unmatched' || state === 'locating') this.confirmedCounts.delete(item.id)
      const checking = state === 'unreadable' && matches.some(m => { const work = this.pending.get(m.slot); return work && (work.tries < 2 || work.reading) })
      const displayState = checking || partial || holdingJump ? 'confirming' : state
      this.readings[item.id] = { at, state: displayState, value: displayState === 'confirming' ? last?.value ?? null : value, slots }
    }
  }
  nextSlot() {
    return [...this.pending].filter(([, p]) => p.tries < 2 && !p.reading && p.attemptAt !== p.at).sort(([, a], [, b]) => a.firstAt - b.firstAt)[0]
  }
  nextOcr(now) {
    const entry = now - this.lastOCR >= 900 && this.nextSlot()
    return entry ? { at: entry[1].firstAt, deadline: entry[1].firstAt + 1800, retry: entry[1].tries > 0 } : null
  }
  offer(engine) {
    const now = Date.now()
    if (!engine.auxiliaryReady || now - this.lastOCR < 900) return
    const entry = this.nextSlot()
    if (!entry) return
    const [slot, p] = entry, version = this.version, sourceAt = p.at, img = p.image
    const box = this.digests.get(slot)?.counter?.box
    if (!box) return
    const native = new OffscreenCanvas(img.width, img.height).getContext('2d'); native.putImageData(img, 0, 0)
    const width = box.width * 3, height = box.height * 3
    const ctx = new OffscreenCanvas(width + 12, height + 12).getContext('2d', { willReadFrequently: true })
    ctx.fillStyle = 'white'; ctx.fillRect(0, 0, width + 12, height + 12); ctx.imageSmoothingEnabled = false
    ctx.drawImage(native.canvas, box.x, box.y, box.width, box.height, 6, 6, width, height)
    this.lastOCR = now; p.attemptAt = sourceAt; p.reading = true; p.tries++
    return engine.recognizeAuxiliary(ctx.getImageData(0, 0, width + 12, height + 12)).then(result => {
      const hit = this.digests.get(slot)
      if (version !== this.version || this.pending.get(slot) !== p || !hit || !result) return
      const text = result.text.trim(), candidate = /^\d{1,6}$/.test(text) ? Number(text) : null
      const trusted = hit.id ? this.confirmedCounts.get(hit.id)?.value : undefined
      if (shortenedCounter(trusted, candidate) || (hit.counter?.partial && trusted !== undefined && candidate !== null && String(candidate).length < String(trusted).length)) { if (hit.counter) hit.counter.partial = true; return }
      if (candidate !== null && result.confidence >= .92) {
        if (p.vote?.value === candidate && p.vote.at < sourceAt) { hit.value = candidate; this.pending.delete(slot) }
        else p.vote = { at: sourceAt, value: candidate }
      }
      this.issue = ''
    }).catch(error => { if (version === this.version) this.issue = `快捷栏 OCR 失败：${error.message}` }).finally(() => { p.reading = false })
  }
}
