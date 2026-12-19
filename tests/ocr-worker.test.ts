import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OcrEngine } from '../src/vendor/maple/services/ocr-engine.js'

type Request = { id: number; type: string; options?: Record<string, unknown>; pixels?: Uint8ClampedArray }
class ModelWorker {
  static instances: ModelWorker[] = []
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: unknown
  requests: Request[] = []
  terminated = false
  respond = true
  constructor() { ModelWorker.instances.push(this) }
  postMessage(request: Request) {
    this.requests.push(request)
    if (request.type === 'init' || this.respond) queueMicrotask(() => this.onmessage?.({ data: { id: request.id, result: request.type === 'init' ? null : { text: '448303', confidence: .99 } } }))
  }
  terminate() { this.terminated = true }
}
const models = { detection: { name: 'det', url: '/models/detection.tar' }, recognition: { name: 'rec', url: '/models/recognition.tar' } }
const image = () => ({ width: 4, height: 2, data: new Uint8ClampedArray(32).fill(125) })
beforeEach(() => { ModelWorker.instances = []; vi.stubGlobal('Worker', ModelWorker) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('独立模型线程宿主', () => {
  it('共享初始化只加载一次，转移裁剪副本不会取走识别器保留的源像素', async () => {
    const engine = new OcrEngine(models)
    await Promise.all([engine.warmup(), engine.warmup()])
    expect(ModelWorker.instances).toHaveLength(1)
    const source = image()
    expect(await engine.recognize(source, { textDetUnclipRatio: 1.8 })).toMatchObject({ text: '448303' })
    const request = ModelWorker.instances[0].requests[1]
    expect(request.pixels!.buffer).not.toBe(source.data.buffer)
    expect(request.pixels).toEqual(source.data)
    expect(request.options).toEqual({ textDetLimitSideLen: 4, textRecScoreThresh: .35, textDetUnclipRatio: 1.8 })
    engine.dispose()
  })
  it('辅助任务使用原版独立参数，推理忙时不会再排入第二份图像', async () => {
    const engine = new OcrEngine(models); await engine.warmup()
    await engine.recognizeAuxiliary(image(), { textRecScoreThresh: .7 })
    const worker = ModelWorker.instances[0]
    expect(worker.requests[1].options).toEqual({ textRecScoreThresh: .7 })
    worker.respond = false
    const work = engine.recognize(image())
    await Promise.resolve()
    expect(await engine.recognize(image())).toBeNull()
    expect(await engine.recognizeAuxiliary(image())).toBeNull()
    const rejected = expect(work).rejects.toThrow('OCR engine was reset')
    engine.dispose(); await rejected
    expect(worker.terminated).toBe(true)
  })
  it('12 秒推理超时终止独立线程，释放待处理任务', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const engine = new OcrEngine(models); await engine.warmup()
    const worker = ModelWorker.instances[0]; worker.respond = false
    const work = engine.recognize(image())
    const rejected = expect(work).rejects.toMatchObject({ name: 'OcrPredictionTimeoutError' })
    await vi.advanceTimersByTimeAsync(12_000); await rejected
    expect(worker.terminated).toBe(true)
    expect(engine.auxiliaryReady).toBe(false)
    expect(engine.busy).toBe(false)
  })
})
