import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MapleEngine } from '../src/vision/maple-engine'
import { defaults } from '../src/domain/types'

const recognition = vi.hoisted(() => ({ read: vi.fn(async (context: { capturedAt: number; onExpCompleted: (value: unknown) => void }) => ({ capturedAt: context.capturedAt, diagnostics: {} })), reset: vi.fn() }))
vi.mock('../src/vendor/maple/presets/mxdc/index.js', () => ({ default: { id: 'mxdc', version: 14, layoutVersion: 1, hud: { fallback: {} }, createRecognizer: () => ({ recognize: recognition.read, resetContinuity: recognition.reset, requestMetrics: vi.fn(), beginSession: vi.fn(), waitForIdle: async () => {}, dispose: vi.fn() }) } }))
vi.mock('../src/vendor/maple/presets/mxdc/layout-locator.js', () => ({ validateMxdcLayout: () => ({ regions: {} }) }))
vi.mock('../src/vendor/maple/services/ocr-engine.js', () => ({ getSharedOcrEngine: vi.fn() }))
const frame = { width: 1366, height: 768 } as ImageData
beforeEach(() => { recognition.read.mockClear(); recognition.reset.mockClear(); vi.stubGlobal('Worker', class { postMessage() {} terminate() {} }) })
afterEach(() => vi.unstubAllGlobals())
describe('主 OCR 与事件采样分离', () => {
  it('经验完成时直接发布，同一源帧和中断前的迟到结果不能覆盖新读数', async () => {
    const engine = new MapleEngine(), publish = vi.fn()
    engine.onCompletion = publish
    await engine.recognize(frame, defaults, 1000)
    const complete = recognition.read.mock.calls[0][0].onExpCompleted
    const result = { capturedAt: 1000, exp: { value: { absolute: 448303, ratio: .957 } }, expExactCandidate: { sourceAt: 1000 } }
    complete(result)
    complete(result)
    expect(publish).toHaveBeenCalledOnce()
    expect(await engine.recognize(frame, defaults, 1300)).toMatchObject(result)
    engine.interrupt()
    await engine.recognize(frame, defaults, 1400)
    complete({ ...result, capturedAt: 1350 })
    expect(publish).toHaveBeenCalledOnce()
  })
  it('事件频率 4 或 30 FPS 时，主识别仍使用原版默认 1 秒节奏', async () => {
    for (const captureFps of [4, 30] as const) {
      recognition.read.mockClear()
      const engine = new MapleEngine(), settings = { ...defaults, captureFps }
      const first = await engine.recognize(frame, settings, 1000)
      for (const at of [1250, 1500, 1750, 1999]) expect(await engine.recognize(frame, settings, at)).toBe(first)
      expect(recognition.read).toHaveBeenCalledOnce()
      expect((await engine.recognize(frame, settings, 2000)).capturedAt).toBe(2000)
      expect(recognition.read).toHaveBeenCalledTimes(2)
      expect(recognition.read.mock.calls[1][0]).toMatchObject({ samplingIntervalMs: 1000, profile: { recognition: { captureFps: 2, metricRecognitionIntervalsMs: { exp: 1000, hp: 2000, mp: 2000 } } } })
    }
  })
  it('开始、恢复共享或调整识别项立即重新采样，不复用中断前的读数', async () => {
    const engine = new MapleEngine()
    await engine.recognize(frame, defaults, 1000)
    engine.startSession(1100, false)
    expect((await engine.recognize(frame, defaults, 1100)).capturedAt).toBe(1100)
    engine.interrupt()
    expect((await engine.recognize(frame, defaults, 1200)).capturedAt).toBe(1200)
    expect((await engine.recognize(frame, { ...defaults, vitalsEnabled: false }, 1300)).capturedAt).toBe(1300)
    expect(recognition.read).toHaveBeenCalledTimes(4)
  })
})
