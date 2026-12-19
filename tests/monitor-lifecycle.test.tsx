import { emptyLoot } from '../src/domain/loot'
// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMonitor, type Monitor } from '../src/hooks/useMonitor'
import { defaults, type SessionResult } from '../src/domain/types'

const fake = vi.hoisted(() => ({
  workers: [] as Array<{ init: ReturnType<typeof vi.fn>; session: ReturnType<typeof vi.fn>; interrupt: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }>,
  init: vi.fn<() => Promise<void>>(),
  order: [] as string[],
}))
vi.mock('../src/services/audio-context', () => ({ unlockAudio: async () => {} }))
vi.mock('../src/services/notifications', () => ({ NotificationDelivery: class { audio = { busy: false, enqueue: vi.fn(), checkPlayback: vi.fn() }; send = vi.fn(); stop = vi.fn(); reconcile = vi.fn() } }))
vi.mock('../src/services/custom-audio', () => ({ releaseAudioCache: vi.fn() }))
vi.mock('../src/services/buff-audio', () => ({ BuffAudio: class { queue = { reconcile: vi.fn(), preview: vi.fn() }; update = vi.fn(); stop = vi.fn(); setSuspended = vi.fn() } }))
vi.mock('../src/services/vision-client', () => ({ VisionClient: class {
  init = fake.init
  cancelStart = vi.fn()
  session = vi.fn(async (action: string) => { fake.order.push(action); return { statistics: null, loot: emptyLoot, consumption: [] } })
  interrupt = vi.fn(async () => ({ statistics: null, loot: emptyLoot, consumption: [] }))
  close = vi.fn(() => fake.order.push('close'))
  constructor() { fake.workers.push(this) }
} }))

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
const result: SessionResult = { statistics: null, loot: emptyLoot, consumption: [{ id: 'potion', name: '药水', current: 207, consumed: 12 }] }
let monitor: Monitor, root: Root
let track: { onended: (() => void) | null; onmute: (() => void) | null; stop: ReturnType<typeof vi.fn>; muted: boolean; readyState: string }
let selected: MediaStream, getDisplayMedia: ReturnType<typeof vi.fn>
function Harness() { monitor = useMonitor(defaults); return null }
beforeEach(async () => {
  fake.workers = []; fake.order = []; fake.init.mockReset().mockResolvedValue(undefined)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('isSecureContext', true)
  track = { onended: null, onmute: null, stop: vi.fn(), muted: false, readyState: 'live' }
  selected = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream
  getDisplayMedia = vi.fn(async () => selected)
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getDisplayMedia } })
  vi.spyOn(HTMLVideoElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLVideoElement.prototype, 'pause').mockImplementation(() => {})
  Object.defineProperty(HTMLVideoElement.prototype, 'srcObject', { configurable: true, writable: true, value: null })
  Object.defineProperty(HTMLVideoElement.prototype, 'requestVideoFrameCallback', { configurable: true, value: vi.fn(() => 1) })
  Object.defineProperty(HTMLVideoElement.prototype, 'cancelVideoFrameCallback', { configurable: true, value: vi.fn() })
  const container = document.createElement('div'); document.body.append(container); root = createRoot(container)
  await act(async () => root.render(<Harness />))
})
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('共享与会话控制生命周期', () => {
  it('开始尚未返回时断开，等待开始与结束完成后才释放；重复断开只结束一次', async () => {
    await act(async () => monitor.connect())
    expect(monitor.state, monitor.error ?? '').toBe('connected')
    const worker = fake.workers[0], started = deferred<SessionResult>()
    worker.session.mockImplementation((action: string) => { fake.order.push(action); return action === 'start' ? started.promise : Promise.resolve(result) })
    let start!: Promise<void>, first!: Promise<void>, second!: Promise<void>
    act(() => { start = monitor.start(); first = monitor.stop(); second = monitor.stop() })
    expect(first).toBe(second)
    expect(worker.close).not.toHaveBeenCalled()
    await act(async () => { started.resolve(result); await Promise.all([start, first, second]) })
    expect(fake.order).toEqual(['start', 'end', 'close'])
    expect(monitor.recording).toBe('ended')
    expect(monitor.consumption).toEqual(result.consumption)
    expect(monitor.state).toBe('idle')
    expect(track.stop).toHaveBeenCalledTimes(1)
  })
  it('媒体结束和用户断开同时发生只收尾一次', async () => {
    await act(async () => monitor.connect()); await act(async () => monitor.start())
    const worker = fake.workers[0], end = deferred<SessionResult>()
    worker.session.mockImplementation((action: string) => { fake.order.push(action); return end.promise })
    let stopped!: Promise<void>
    act(() => { track.onended?.(); stopped = monitor.stop() })
    await act(async () => { end.resolve(result); await stopped })
    expect(fake.order).toEqual(['start', 'end', 'close'])
    expect(monitor.error).toContain('窗口共享已结束')
  })
  it('初始化途中共享结束，完成初始化也不会重新进入已连接状态', async () => {
    const init = deferred<void>(); fake.init.mockReturnValue(init.promise)
    let connected!: Promise<void>
    await act(async () => { connected = monitor.connect(); await Promise.resolve() })
    expect(fake.workers).toHaveLength(1)
    await act(async () => { track.onended?.(); await monitor.stop() })
    await act(async () => { init.resolve(); await connected })
    expect(monitor.state).toBe('idle')
    expect(fake.workers[0].close).toHaveBeenCalledTimes(1)
  })
  it('选择窗口时卸载，后来选中的媒体立即释放且不创建识别线程', async () => {
    const selection = deferred<MediaStream>(); getDisplayMedia.mockReturnValue(selection.promise)
    let connected!: Promise<void>
    act(() => { connected = monitor.connect() })
    await act(async () => root.unmount())
    await act(async () => { selection.resolve(selected); await connected })
    expect(track.stop).toHaveBeenCalledOnce()
    expect(fake.workers).toHaveLength(0)
  })
  it('重复连接请求只打开一个窗口选择器', async () => {
    const selection = deferred<MediaStream>(); getDisplayMedia.mockReturnValue(selection.promise)
    let first!: Promise<void>
    act(() => { first = monitor.connect(); void monitor.connect() })
    expect(getDisplayMedia).toHaveBeenCalledOnce()
    await act(async () => { selection.resolve(selected); await first })
    expect(monitor.state).toBe('connected')
    expect(fake.workers).toHaveLength(1)
  })
})
