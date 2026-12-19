import { afterEach, expect, it, vi } from 'vitest'
import type { WorkerRequest, WorkerResponse } from '../src/domain/types'
import { MaplePickups } from '../src/vision/maple-pickups.js'

type PickupInternals = MaplePickups & {
  tracker: { offer(...args: unknown[]): boolean }
  totals: { add(event: { kind: 'mesos'; amount: number; capturedAt: number; sequence: number }): void }
}

const runtime = vi.hoisted(() => ({
  engine: {
    auxiliary: { auxiliaryReady: true },
    statisticsDelayed: false, invalidateDelivery: vi.fn(),
    onIdle: null as (() => void) | null,
    waitForIdle: vi.fn(async () => {}),
  },
  chatWork: Promise.resolve(),
  offerChat: vi.fn<() => Promise<void>>(),
}))
vi.mock('@techstark/opencv-js', () => ({ default: {} }))
vi.mock('../src/vision/maple-engine.js', () => ({ MapleEngine: class { constructor() { return runtime.engine } } }))
vi.mock('../src/vision/detector', () => ({ TemplateDetector: class {} }))
vi.mock('../src/vision/screen-alerts', () => ({ ScreenAlerts: class {} }))
vi.mock('../src/vision/maple-extras.js', () => ({ MapleBuffs: class {} }))
vi.mock('../src/vision/maple-consumables.js', () => ({ MapleConsumables: class { consumption = []; control() {} nextOcr() { return null } } }))
vi.mock('../src/vision/maple-chat.js', () => ({ MapleChat: class {
  nextOcr(now: number) { return { at: now, deadline: now + 2500, retry: false } }
  offer() { return runtime.offerChat() }
} }))
vi.mock('../src/vision/maple-session.js', () => ({ MapleSession: class {
  status = 'recording'
  control() { this.status = 'ended' }
  takeJourneyUpdate() {}
  snapshot() { return null }
} }))

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('结束记录等待占用共享模型的聊天任务，再确认片尾拾取', async () => {
  let finishChat!: () => void
  runtime.chatWork = new Promise(resolve => { finishChat = () => { runtime.engine.auxiliary.auxiliaryReady = true; resolve() } })
  runtime.offerChat.mockImplementation(() => { runtime.engine.auxiliary.auxiliaryReady = false; return runtime.chatWork })
  const replies: WorkerResponse[] = []
  const scope = { onmessage: null as ((event: { data: WorkerRequest }) => void) | null, postMessage: (reply: WorkerResponse) => replies.push(reply) }
  vi.stubGlobal('self', scope)
  vi.stubGlobal('OffscreenCanvas', class { getContext() { return {} } })
  let pendingRead = false
  const finish = MaplePickups.prototype.finish
  vi.spyOn(MaplePickups.prototype, 'finish').mockImplementation(function (this: MaplePickups, ...args) {
    const pickups = this as PickupInternals
    vi.spyOn(pickups.tracker, 'offer').mockImplementationOnce(() => {
      pendingRead = true
      pickups.totals.add({ kind: 'mesos', amount: 56, capturedAt: args[0], sequence: 1 })
      return false
    })
    return finish.apply(this, args)
  })
  await import('../src/vision/worker')
  runtime.engine.onIdle!()
  scope.onmessage!({ data: { id: 1, type: 'session', action: 'end', time: Date.now() } })
  await vi.waitFor(() => expect(runtime.engine.waitForIdle).toHaveBeenCalledOnce())
  expect(replies).toEqual([])
  expect(pendingRead).toBe(false)
  finishChat()
  await vi.waitFor(() => expect(replies).toHaveLength(1))
  expect(replies[0]).toMatchObject({ id: 1, result: { loot: { mesos: 56 } } })
  expect(runtime.offerChat).toHaveBeenCalledOnce()
})
