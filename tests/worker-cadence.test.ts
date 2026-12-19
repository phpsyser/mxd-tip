import { afterEach, expect, it, vi } from 'vitest'
import { defaults, type WorkerRequest, type WorkerResponse } from '../src/domain/types'
import { MaplePickups } from '../src/vision/maple-pickups.js'

const scan = vi.hoisted(() => ({ lie: vi.fn(() => 0), scroll: vi.fn(() => []), dialog: vi.fn(() => null), chat: vi.fn() }))
vi.mock('@techstark/opencv-js', () => ({ default: {} }))
vi.mock('../src/vision/maple-engine.js', () => ({ MapleEngine: class {
  auxiliary = { auxiliaryReady: false }
  profile = null
  regions = {}
  async init() {}
  async recognize() {
    const metric = { value: null, rawText: '', confidence: 0, capturedAt: 0 }
    return { hp: metric, mp: metric, exp: metric, level: metric, jobName: metric, mapName: metric, diagnostics: {} }
  }
} }))
vi.mock('../src/vision/detector', () => ({ TemplateDetector: class { async init() {} lieScore = scan.lie } }))
vi.mock('../src/vision/screen-alerts', () => ({ ScreenAlerts: class { attach() {} scrolls = scan.scroll; dialog = scan.dialog } }))
vi.mock('../src/vision/maple-extras.js', () => ({ MapleBuffs: class { notices = []; rawObservations = []; async inspect() { return [] } } }))
vi.mock('../src/vision/maple-consumables.js', () => ({ MapleConsumables: class { consumption = []; async inspect() { return {} } } }))
vi.mock('../src/vision/maple-chat.js', () => ({ MapleChat: class { inspect = scan.chat } }))
vi.mock('../src/vision/maple-session.js', () => ({ MapleSession: class {
  status = 'recording'
  state = { exp: { absolute: null, ratio: null }, hp: null, mp: null, level: null, mapName: null, jobName: null, mesos: null }
  observe() { return this.state }
  boundary() {}
  takeJourneyUpdate() {}
  snapshot() { return null }
} }))

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('30 FPS 保留全部拾取和聊天帧，新提醒扫描不超过 4 FPS，尺寸变化立即复核', async () => {
  const pending = new Map<number, (reply: WorkerResponse) => void>()
  const scope = { onmessage: null as ((event: { data: WorkerRequest }) => void) | null, postMessage: (reply: WorkerResponse) => {
    if (reply.progress) return
    pending.get(reply.id)?.(reply); pending.delete(reply.id)
  } }
  vi.stubGlobal('self', scope)
  vi.stubGlobal('OffscreenCanvas', class { getContext() { return { drawImage() {}, getImageData: (_x: number, _y: number, width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) } } })
  const pickups = vi.spyOn(MaplePickups.prototype, 'inspect')
  await import('../src/vision/worker')
  let id = 0
  const send = (request: WorkerRequest) => new Promise<WorkerResponse>(resolve => { pending.set(request.id, resolve); scope.onmessage!({ data: request }) })
  expect((await send({ id: ++id, type: 'init' })).error).toBeUndefined()
  expect(defaults.captureFps).toBe(30)
  for (let frame = 0; frame < 30; frame++) {
    const result = await send({ id: ++id, type: 'frame', frame: { width: 2, height: 2, close() {} } as ImageBitmap, time: 1000 + frame * 1000 / 30 })
    expect(result.error).toBeUndefined()
  }
  expect(pickups).toHaveBeenCalledTimes(30)
  expect(scan.chat).toHaveBeenCalledTimes(30)
  expect(scan.lie).toHaveBeenCalledTimes(4)
  expect(scan.scroll).toHaveBeenCalledTimes(4)
  expect(scan.dialog).toHaveBeenCalledOnce()
  const resized = await send({ id: ++id, type: 'frame', frame: { width: 3, height: 2, close() {} } as ImageBitmap, time: 1990 })
  expect(resized.error).toBeUndefined()
  expect(scan.lie).toHaveBeenCalledTimes(5)
  expect(scan.scroll).toHaveBeenCalledTimes(5)
})
