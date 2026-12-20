import { Episode, LieEpisode } from '../domain/episode'
import { isDisconnect } from '../domain/parsers'
import { defaults, type Reading, type Rect, type Settings, type WorkerRequest, type WorkerResponse } from '../domain/types'
import { backgroundChanged, crop, findDots } from './pixels'
import { ScreenAlerts } from './screen-alerts'
import { TemplateDetector } from './detector'
import { MapleEngine } from './maple-engine.js'
import { MapleBuffs } from './maple-extras.js'
import { MaplePickups } from './maple-pickups.js'
import { MapleConsumables } from './maple-consumables.js'
import { AuxiliaryOcr } from '../vendor/maple/services/auxiliary-ocr.js'
import { MapleSession, type GameState } from './maple-session.js'
import { finalSamplingBudgetMs, performanceConfigs } from '../vendor/maple/core/performance-settings.js'
import { MapleChat } from './maple-chat.js'

const engine = new MapleEngine(), detector = new TemplateDetector()
const buffs = new MapleBuffs(), pickups = new MaplePickups()
const consumables = new MapleConsumables()
const auxiliary = new AuxiliaryOcr()
const chat = new MapleChat(update => self.postMessage({ id: 0, chat: update } satisfies WorkerResponse), offerAuxiliary)
let session = new MapleSession(engine)
let lastCoreReading: Awaited<ReturnType<MapleEngine['recognize']>> | null = null
let statsChanged = false, lastStatsAt = -Infinity
function observe(raw: NonNullable<typeof lastCoreReading>) {
  if (raw === lastCoreReading && session.state) return session.state
  lastCoreReading = raw
  statsChanged = true
  return session.observe(raw)
}
engine.onCompletion = observe
function frameStatistics(time: number) {
  if (session.status === 'idle' || session.status === 'ended') return null
  if (!statsChanged && time - lastStatsAt < 1000) return null
  statsChanged = false
  lastStatsAt = time
  return session.snapshot(time)
}
let screenAlerts: ScreenAlerts
let lie = new LieEpisode(), episodes = new Map<string, Episode>()
let platform: { y: number; image: ImageData; region: string; dimensions: string } | null = null
let lastAuxiliary = 0, lastBuff = 0
let lastVisualAlert = -Infinity, lieScore = 0
let position: Reading['platform'] = { y: null, baseline: null, message: '尚未校准台面' }
const VISUAL_ALERT_INTERVAL_MS = 250
let buffPresence: Reading['buffs'] = {}, buffSeconds: Reading['buffSeconds'] = {}
let disconnectBusy = false, disconnectEpoch = 0
let disconnectPending: { image: ImageData; time: number; epoch: number } | null = null
let disconnectResult: { seen: boolean | null; time: number; epoch: number } | null = null
let dimensions = ''
let settings = defaults
let settling = false
type SessionRequest = Extract<WorkerRequest, { type: 'session' }>
type Sampling = {
  request: SessionRequest
  action: 'start' | 'end'
  controller: AbortController
  nextAt: number
  confirm?: ReturnType<MapleSession['prepareStart']>
  timer?: ReturnType<typeof setTimeout>
}
let sampling: Sampling | null = null
let auxiliaryWork: Promise<void> | undefined
const canvas = new OffscreenCanvas(1, 1), context = canvas.getContext('2d', { willReadFrequently: true })!
const disconnectReader = {
  nextOcr(now: number) {
    if (disconnectPending && now - disconnectPending.time >= 2500) disconnectPending = null
    return disconnectPending && !disconnectBusy ? { at: disconnectPending.time, deadline: disconnectPending.time + 2500, retry: false } : null
  },
  offer() {
    if (!disconnectPending || disconnectBusy) return
    const pending = disconnectPending; disconnectPending = null; disconnectBusy = true
    return engine.text(pending.image).then(text => {
      if (pending.epoch === disconnectEpoch) disconnectResult = { seen: text ? isDisconnect(text.text) : null, time: pending.time, epoch: pending.epoch }
    }).catch(error => { if (pending.epoch === disconnectEpoch) engine.layoutError = `掉线识别失败：${error.message}` })
      .finally(() => { disconnectBusy = false })
  },
}
function offerAuxiliary() {
  if (settling || sampling) return
  const work = auxiliary.offer(engine.auxiliary, { disconnect: settings.alerts.disconnect ? disconnectReader : null, pickup: session.status === 'recording' && settings.lootEnabled ? pickups : null, quickbar: consumables, chat: settings.chatEnabled ? chat : null }, engine.statisticsDelayed)
  if (work) auxiliaryWork = work
}
engine.onIdle = offerAuxiliary
function episode(key: string) { if (!episodes.has(key)) episodes.set(key, new Episode()); return episodes.get(key)! }
function pixels(bitmap: ImageBitmap, game?: Rect) {
  const x = Math.round((game?.x ?? 0) * bitmap.width), y = Math.round((game?.y ?? 0) * bitmap.height)
  const width = Math.min(bitmap.width - x, Math.max(1, Math.round((game?.width ?? 1) * bitmap.width)))
  const height = Math.min(bitmap.height - y, Math.max(1, Math.round((game?.height ?? 1) * bitmap.height)))
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height }
  context.drawImage(bitmap, x, y, width, height, 0, 0, width, height); bitmap.close()
  return context.getImageData(0, 0, width, height)
}
function calibrate(frame: ImageData, settings: Settings) {
  const region = settings.regions.minimap
  if (!region) throw new Error('请先在识别校准中框选小地图地形')
  const image = crop(frame, region), dots = findDots(image)
  if (dots.length !== 1) throw new Error('小地图中没有唯一的角色黄点，请站稳后重新校准')
  platform = { y: dots[0].cy, image, region: JSON.stringify(region), dimensions: `${frame.width}x${frame.height}` }
  episodes.delete('fall'); lastVisualAlert = -Infinity
  return platform.y
}
async function inspect(frame: ImageData, settings: Settings, time: number): Promise<Reading> {
  const events: Reading['events'] = []
  const nextDimensions = `${frame.width}x${frame.height}`
  if (dimensions && dimensions !== nextDimensions) {
    session.boundary(time); pickups.boundary(time); disconnectEpoch++; disconnectPending = null; lastVisualAlert = -Infinity
    if (sampling?.action === 'start') sampling.confirm = session.prepareStart(time)
  }
  dimensions = nextDimensions
  const visualAlertDue = time - lastVisualAlert >= VISUAL_ALERT_INTERVAL_MS
  if (visualAlertDue) {
    lastVisualAlert = time
    lieScore = settings.alerts.lie ? detector.lieScore(frame) : 0
    if (lie.update(lieScore >= .78, time)) events.push({ kind: 'lie', message: '检测到测谎弹窗，请立即返回游戏处理。' })
    position = { y: null, baseline: platform?.y ?? null, message: '尚未校准台面' }
    if (settings.alerts.fall && platform && settings.regions.minimap) {
      const image = crop(frame, settings.regions.minimap)
      if (platform.dimensions !== `${frame.width}x${frame.height}` || platform.region !== JSON.stringify(settings.regions.minimap) || backgroundChanged(platform.image, image)) {
        platform = null; position.message = '画面或地图已变化，请重新校准'; position.baseline = null; episode('fall').update(null, time)
      } else {
        const dots = findDots(image), y = dots.length === 1 ? dots[0].cy : null
        position = { y, baseline: platform.y, message: y === null ? '黄点缺失或不唯一，暂停判断' : `台面 ${platform.y.toFixed(1)} · 当前 ${y.toFixed(1)} px` }
        if (episode('fall').update(y === null ? null : y > platform.y + settings.fallMargin, time)) events.push({ kind: 'fall', message: '角色已离开校准台面，请返回游戏检查。' })
      }
    }
  }
  const auxiliaryDue = time - lastAuxiliary >= 1000
  if (settings.alerts.scroll && visualAlertDue || settings.alerts.disconnect && auxiliaryDue) screenAlerts.attach(frame)
  if (visualAlertDue && settings.alerts.scroll) {
    const scrolls = screenAlerts.scrolls(settings.regions.minimap)
    for (const scrollPercent of [10, 60] as const) {
      const kind = `${scrollPercent}%`
      if (episode(`scroll-${kind}`).update(scrolls.includes(kind), time)) events.push({ kind: 'scroll', scrollPercent, message: `发现疑似 ${kind} 地面卷轴，请确认拾取。` })
    }
  }

  // Original MapleLog recognizer schedules one OCR task at a time across frames.
  if (auxiliaryDue) {
    lastAuxiliary = time
    if (settings.alerts.disconnect) {
      const dialog = screenAlerts.dialog()
      if (!dialog) { disconnectEpoch++; disconnectPending = null; disconnectResult = null; episode('disconnect').update(false, time) }
      else if (!disconnectBusy && !disconnectPending) disconnectPending = { image: dialog, time, epoch: disconnectEpoch }
    }
  }
  if (disconnectResult) {
    const result = disconnectResult; disconnectResult = null
    if (result.epoch === disconnectEpoch && settings.alerts.disconnect && episode('disconnect').update(time - result.time < 2500 ? result.seen : null, result.time)) events.push({ kind: 'disconnect', message: '检测到服务器连接中断提示，请检查游戏连接。' })
  }
  const attempt = sampling && time >= sampling.nextAt ? sampling : null
  const raw = await engine.recognize(frame, settings, time, attempt ? { action: attempt.action, signal: attempt.controller.signal } : undefined)
  chat.inspect(frame, settings, engine.profile, time, canvas)
  const state = attempt?.controller.signal.aborted && session.state ? session.state : observe(raw)
  if (attempt && !attempt.controller.signal.aborted) {
    attempt.nextAt = time + 1
    if (attempt.confirm) {
      const { baseline, status } = attempt.confirm(Date.now())
      if (baseline) await finishSampling(attempt, baseline)
      else if (status === 'ignored') attempt.nextAt = Date.now() + 250
    } else if (session.finalSampleReady) await finishSampling(attempt)
  }
  const loot = session.status === 'recording' ? pickups.inspect(frame, settings, engine.profile, time, session.pickupMap) : pickups.snapshot()
  const exp = session.previewExp
  const vital = (value: typeof raw.hp.value) => value && (value.ratio != null || value.current != null || value.max != null) ? { ...value } : null
  const regions = Object.fromEntries(Object.entries(engine.regions).map(([key, value]) => [key, value.textRect ?? value.rect]))
  const result: Reading = { time, exp, hp: settings.vitalsEnabled ? vital(state.hp) : null, mp: settings.vitalsEnabled ? vital(state.mp) : null, loot: pickups.takeUpdate(loot), buffs: {}, buffSeconds: {}, consumables: {}, consumableStates: {}, consumption: [], lieScore, platform: position, events, width: frame.width, height: frame.height, level: state.level, mapName: state.mapName, jobName: state.jobName, mesos: state.mesos, regions, statistics: frameStatistics(time) }

  if (time - lastBuff >= 500) {
    const observations = await buffs.inspect(frame, settings, time)
    lastBuff = time
    buffPresence = Object.fromEntries(observations.map(item => [item.id, item.presence === 'unknown' ? null : item.presence === 'present']))
    buffSeconds = Object.fromEntries(observations.map(item => [item.id, item.seconds]))
    result.buffAudio = { observations, raw: buffs.rawObservations, notices: buffs.notices }
    for (const notice of buffs.notices) events.push({ kind: 'buff', sound: notice.speech, message: notice.kind === 'nearing' ? `${notice.name} 即将结束，请及时补充。` : `${notice.name} 已消失，请检查或补充 BUFF。` })
  }
  result.buffs = { ...buffPresence }; result.buffSeconds = { ...buffSeconds }
  const counters = await consumables.inspect(frame, settings, time)
  result.consumables = Object.fromEntries(Object.entries(counters).map(([id, value]) => [id, value.value]))
  result.consumableStates = Object.fromEntries(Object.entries(counters).map(([id, value]) => [id, value.state]))
  result.consumption = consumables.consumption
  offerAuxiliary()
  for (const item of settings.consumables) {
    const count = result.consumables[item.id]
    if (episode(`item-${item.id}`).update(count == null || counters[item.id]?.state !== 'confirmed' ? null : count <= item.threshold, time)) events.push({ kind: 'consumable', message: `${item.name} 余量 ${count}，请及时补充。` })
  }
  if (import.meta.env.DEV || import.meta.env.MODE === 'validation') result.diagnostics = {
    visualAlertSampled: visualAlertDue,
    pickups: pickups.takeTrace(), auxiliary: auxiliary.recent.splice(0),
    rejectedReason: raw.diagnostics.rejectedReason,
    metrics: Object.fromEntries(Object.entries(raw.diagnostics.metrics ?? {}).map(([key, metric]) => [key, { status: metric.status, failureReason: metric.failureReason, rawText: metric.rawText, confidence: metric.confidence }])),
    readings: Object.fromEntries((['exp', 'hp', 'mp', 'level', 'jobName', 'mapName'] as const).map(key => {
      const value = raw[key]
      return [key, { text: value.rawText, value: value.value, confidence: value.confidence, capturedAt: value.capturedAt }]
    })),
  }
  result.recognitionIssue = engine.layoutError || consumables.issue || undefined
  return result
}

function reply(id: number, data: Omit<WorkerResponse, 'id'>) {
  const journey = session.takeJourneyUpdate()
  self.postMessage({ id, ...data, ...(journey !== undefined ? { journey } : {}) })
}

async function applyControl(request: SessionRequest, time: number, baseline?: GameState, warning?: string) {
  const resume = session.status === 'paused'
  if (request.action === 'start') {
    engine.startSession(time, resume)
    if (!resume) pickups.reset(session.pickupAccounting)
    if (settings.lootEnabled) pickups.start(time)
  } else engine.invalidateDelivery()
  session.control(request.action, time, baseline)
  consumables.control(request.action, time)
  if (request.action !== 'start') {
    settling = true
    try {
      await pickups.finish(time, engine.auxiliary, async () => { await engine.waitForIdle(); await auxiliaryWork })
    } finally { settling = false; auxiliaryWork = undefined }
  }
  reply(request.id, { result: { statistics: session.snapshot(time), loot: pickups.snapshot(), consumption: consumables.consumption, warning,
    ...(import.meta.env.MODE === 'validation' ? { diagnostics: { pickups: pickups.takeTrace(), auxiliary: auxiliary.recent.splice(0) } } : {}),
  } })
}

async function finishSampling(attempt: Sampling, baseline?: GameState, reason?: string) {
  if (sampling !== attempt) return
  sampling = null
  clearTimeout(attempt.timer)
  attempt.controller.abort()
  if (attempt.action === 'start' && !baseline) {
    reply(attempt.request.id, { error: reason })
    return
  }
  try {
    await applyControl(attempt.request, baseline?.capturedAt ?? Date.now(), baseline,
      reason && '未能确认结束画面的等级和经验，已保留最后确认的统计。')
  } catch (error) {
    reply(attempt.request.id, { error: error instanceof Error ? error.message : String(error) })
  }
}

async function handle(request: WorkerRequest) {
  const send = (data: Omit<WorkerResponse, 'id'>) => reply(request.id, data)
  try {
    if (request.type === 'cancel-start') {
      if (sampling?.action === 'start') await finishSampling(sampling, undefined, '已取消开始记录')
      return
    }
    if (sampling && (request.type === 'reset' || request.type === 'interrupt')) await finishSampling(sampling, undefined, '画面中断，已取消开始记录')
    if (request.type === 'loot-price') { send({ result: pickups.setPrice(request.groupKey, request.price) }); return }
    if (request.type === 'loot-edit-begin') { send({ result: pickups.beginQuantityEdit(request.sequence) }); return }
    if (request.type === 'loot-edit-commit') { send({ result: pickups.commitQuantityEdit(request.token, request.quantity) }); return }
    if (request.type === 'loot-edit-cancel') { pickups.cancelQuantityEdit(request.token); send({ result: null }); return }
    if (request.type === 'configure') {
      if (settings.chatEnabled !== request.settings.chatEnabled) chat.reset()
      const ids = new Set(request.settings.buffs.map(item => item.id))
      for (const id of Object.keys(buffPresence)) if (!ids.has(id)) { delete buffPresence[id]; delete buffSeconds[id] }
      const resized = JSON.stringify(settings.regions.game) !== JSON.stringify(request.settings.regions.game)
      if (resized || JSON.stringify(settings.regions.exp) !== JSON.stringify(request.settings.regions.exp)) {
        engine.invalidateDelivery()
        const now = Date.now()
        session.boundary(now)
        if (sampling?.action === 'start') sampling.confirm = session.prepareStart(now)
        if (resized) { platform = null; pickups.boundary(now); disconnectEpoch++; disconnectPending = null }
      }
      if (settings.lootEnabled !== request.settings.lootEnabled) {
        pickups.suspend(Date.now())
        if (request.settings.lootEnabled && session.status === 'recording') pickups.start(Date.now())
      }
      for (const key of ['lie', 'fall', 'disconnect', 'scroll'] as const) if (settings.alerts[key] !== request.settings.alerts[key]) {
        if (key === 'lie') lie = new LieEpisode()
        else if (key === 'scroll') { episodes.delete('scroll-10%'); episodes.delete('scroll-60%') }
        else { episodes.delete(key); if (key === 'disconnect') { disconnectEpoch++; disconnectPending = null; disconnectResult = null } }
      }
      settings = request.settings; lastVisualAlert = -Infinity; send({ result: null }); return
    }
    if (request.type === 'consumption') {
      const item = settings.consumables.find(item => item.id === request.itemId)
      if (!item) throw new Error('该消耗品已移除')
      consumables.setConsumed(item, request.consumed, request.time)
      send({ result: { statistics: session.snapshot(request.time), loot: pickups.snapshot(), consumption: consumables.consumption } }); return
    }
    if (request.type === 'session') {
      if (sampling) throw new Error('正在确认经验读数')
      if (request.action === 'start' && session.status !== 'paused') {
        sampling = { request, action: 'start', controller: new AbortController(), nextAt: request.time, confirm: session.prepareStart(request.time) }
      } else if (request.action === 'end' && request.sampleFinal && session.status === 'recording' && !session.interrupted) {
        const attempt: Sampling = { request, action: 'end', controller: new AbortController(), nextAt: request.time }
        sampling = attempt
        attempt.timer = setTimeout(() => {
          attempt.controller.abort()
          queue = queue.then(() => finishSampling(attempt, undefined, 'timeout'))
        }, finalSamplingBudgetMs(1000 / performanceConfigs.default.captureFpsLimit))
      } else {
        await applyControl(request, request.time)
      }
      return
    }
    if (request.type === 'interrupt') {
      engine.interrupt()
      session.interrupt(request.time); pickups.boundary(request.time); consumables.boundary(request.time, 'capture')
      chat.reset(); buffs.reset(); buffPresence = {}; buffSeconds = {}; lastBuff = 0
      disconnectEpoch++; disconnectPending = null; disconnectResult = null
      send({ result: { statistics: session.snapshot(request.time), loot: pickups.snapshot(), consumption: consumables.consumption } }); return
    }
    if (request.type === 'init') {
      send({ progress: '加载枫记原版识别模型…' })
      await detector.init(); screenAlerts = new ScreenAlerts(); send({ progress: '加载原版 ONNX 模型…' }); await engine.init(); send({ result: null }); return
    }
    if (request.type === 'reset') {
      chat.reset()
      await engine.reset(); detector.reset(); buffs.reset(); pickups.reset(); consumables.reset(); auxiliary.dispose(); session = new MapleSession(engine); lastCoreReading = null; platform = null; episodes = new Map(); lie = new LieEpisode(); buffPresence = {}; buffSeconds = {}; disconnectEpoch++; disconnectPending = null; disconnectResult = null; dimensions = ''; lastAuxiliary = 0; lastBuff = 0; lastVisualAlert = -Infinity; lieScore = 0
      send({ result: null }); return
    }
    const frame = pixels(request.frame, settings.regions.game)
    send({ result: request.type === 'calibrate' ? calibrate(frame, settings) : await inspect(frame, settings, request.time) })
  } catch (error) { send({ error: error instanceof Error ? error.message : String(error) }) }
}
let queue = Promise.resolve()
self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  if (data.type === 'interrupt' || data.type === 'reset' || data.type === 'cancel-start' && sampling?.action === 'start') {
    sampling?.controller.abort()
  }
  queue = queue.then(() => handle(data))
}
