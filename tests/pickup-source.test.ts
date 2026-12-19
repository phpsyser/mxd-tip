import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { MaplePickups } from '../src/vision/maple-pickups.js'
import { defaults, type Settings } from '../src/domain/types'

type Placement = { width: number; height: number; rect: { x: number; y: number; width: number; height: number }; uiHeight: number; fixedRows?: true }
type Source = MaplePickups & {
  tracker: { baseline(...args: unknown[]): void; sample(...args: unknown[]): void; reset(...args: unknown[]): void; samplingPaused(at: number): void; gap(...args: unknown[]): void; tick(at: number): void }
  locate(width: number, height: number, at: number, hud: unknown): Placement | null
  placement: Placement | null
  placementSeenAt: number
}
function monitor() { return new MaplePickups() as Source }
beforeAll(() => {
  vi.stubGlobal('ImageData', class {
    data: Uint8ClampedArray; width: number; height: number
    constructor(data: Uint8ClampedArray, width: number, height: number) { this.data = data; this.width = width; this.height = height }
  })
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })
const settings: Settings = { ...defaults, regions: { loot: { x: .5, y: .5, width: .4, height: .1 } } }
const profile = { autoRois: {}, hudRect: { x: 0, y: .9, width: 1, height: .1 } }
const image = () => new ImageData(new Uint8ClampedArray(100 * 100 * 4), 100, 100)

describe('拾取源帧连续性', () => {
  it('首帧只建基线，同一源帧不能投两次票，静止超过 800 ms 后标记采样暂停', () => {
    const pickups = monitor(), frame = image()
    const baseline = vi.spyOn(pickups.tracker, 'baseline'), sample = vi.spyOn(pickups.tracker, 'sample')
    const paused = vi.spyOn(pickups.tracker, 'samplingPaused'), gap = vi.spyOn(pickups.tracker, 'gap')
    pickups.inspect(frame, settings, profile, 1000)
    expect(baseline).toHaveBeenCalledTimes(1); expect(sample).not.toHaveBeenCalled()
    pickups.inspect(frame, settings, profile, 1000)
    expect(sample).not.toHaveBeenCalled()
    pickups.inspect(frame, settings, profile, 1250)
    expect(sample).toHaveBeenCalledTimes(1)
    pickups.inspect(frame, settings, profile, 2250)
    expect(paused).toHaveBeenCalledWith(2250)
    expect(gap).toHaveBeenCalledWith('capture', 1250, 2250)
    expect(pickups.snapshot().items).toEqual([])
  })
  it('改选区域重新建立基线，避免把原有通知当成新拾取', () => {
    const pickups = monitor(), frame = image()
    const baseline = vi.spyOn(pickups.tracker, 'baseline'), sample = vi.spyOn(pickups.tracker, 'sample')
    pickups.inspect(frame, settings, profile, 1000)
    pickups.inspect(frame, { ...settings, regions: { loot: { x: .4, y: .5, width: .4, height: .1 } } }, profile, 1250)
    expect(baseline).toHaveBeenCalledTimes(2); expect(sample).not.toHaveBeenCalled()
  })
  it('短暂定位缺失保留 2400 ms，源尺寸变化立即失效', () => {
    const pickups = monitor()
    const previous: Placement = { width: 100, height: 100, rect: { x: 10, y: 10, width: 40, height: 10 }, uiHeight: 6, fixedRows: true }
    pickups.placement = previous; pickups.placementSeenAt = 1000
    expect(pickups.locate(100, 100, 3400, null)).toBe(previous)
    expect(pickups.locate(100, 100, 3401, null)).toBeNull()
    expect(pickups.locate(200, 100, 1250, null)).toBeNull()
  })
  it('没有新视频帧时仍推进超时，停止识别释放定时器', () => {
    vi.useFakeTimers(); vi.setSystemTime(1000)
    const pickups = monitor(), paused = vi.spyOn(pickups.tracker, 'samplingPaused'), tick = vi.spyOn(pickups.tracker, 'tick')
    pickups.start(1000); pickups.inspect(image(), settings, profile, 1000)
    vi.advanceTimersByTime(1000)
    expect(paused).toHaveBeenCalledTimes(1); expect(tick).toHaveBeenCalledWith(2000)
    pickups.suspend(2000)
    expect(vi.getTimerCount()).toBe(0)
  })
})
