import type { ChatUpdate, Reading, Settings, SessionResult, WorkerRequest, WorkerResponse, WorkerResult } from '../domain/types'
import type { Loot, LootEdit } from '../domain/loot'
import type { Journey } from '../domain/journey'

export class VisionClient {
  private worker: Worker
  private nextId = 0
  private settings: Settings | null = null
  private inspecting = false
  private closed = false
  private pending = new Map<number, { resolve: (value: WorkerResult) => void; reject: (error: Error) => void; timer?: ReturnType<typeof setTimeout> }>()
  constructor(onProgress: (text: string) => void, onChat?: (update: ChatUpdate) => void, onJourney?: (journey: Journey | null) => void) {
    this.worker = new Worker(new URL('../vision/worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const { id, result, error, progress } = event.data
      if (event.data.journey !== undefined) onJourney?.(event.data.journey)
      if (event.data.chat) { onChat?.(event.data.chat); return }
      if (progress) { onProgress(progress); return }
      const task = this.pending.get(id)
      if (!task) return
      clearTimeout(task.timer); this.pending.delete(id)
      if (error) task.reject(new Error(error)); else task.resolve(result ?? null)
    }
    this.worker.onerror = event => { event.preventDefault(); this.close(new Error(`识别线程错误：${event.message}`)) }
  }
  private request(request: WorkerRequest, transfer: Transferable[] = []) {
    if (this.closed) return Promise.reject(new Error('识别已停止'))
    return new Promise<WorkerResult>((resolve, reject) => {
      const timer = request.type === 'session' && request.action === 'start' ? undefined : setTimeout(() => this.close(new Error('识别超时，请重新选择窗口')), request.type === 'init' ? 90_000 : 30_000)
      this.pending.set(request.id, { resolve, reject, timer })
      try { this.worker.postMessage(request, transfer) }
      catch (error) { clearTimeout(timer); this.pending.delete(request.id); reject(error) }
    })
  }
  async init() { await this.request({ id: ++this.nextId, type: 'init' }) }
  async reset() { await this.request({ id: ++this.nextId, type: 'reset' }) }
  async setLootPrice(groupKey: string, price: number | null) { return await this.request({ id: ++this.nextId, type: 'loot-price', groupKey, price }) as Loot }
  async beginLootEdit(sequence: number) { return await this.request({ id: ++this.nextId, type: 'loot-edit-begin', sequence }) as LootEdit }
  async commitLootEdit(token: string, quantity: number) { return await this.request({ id: ++this.nextId, type: 'loot-edit-commit', token, quantity }) as Loot }
  async cancelLootEdit(token: string) { await this.request({ id: ++this.nextId, type: 'loot-edit-cancel', token }) }
  async interrupt() { return await this.request({ id: ++this.nextId, type: 'interrupt', time: Date.now() }) as SessionResult }
  cancelStart() { this.worker.postMessage({ id: ++this.nextId, type: 'cancel-start' } satisfies WorkerRequest) }
  async session(action: 'start' | 'pause' | 'end', sampleFinal = true) {
    return await this.request({ id: ++this.nextId, type: 'session', action, sampleFinal, time: Date.now() }) as SessionResult
  }
  async setConsumed(itemId: string, consumed: number) {
    return await this.request({ id: ++this.nextId, type: 'consumption', itemId, consumed, time: Date.now() }) as SessionResult
  }
  async configure(settings: Settings) {
    if (this.settings === settings) return
    await this.request({ id: ++this.nextId, type: 'configure', settings })
    this.settings = settings
  }
  async inspect(frame: ImageBitmap, settings: Settings, capturedAt = Date.now()): Promise<Reading> {
    if (this.inspecting) { frame.close(); throw new Error('识别帧不可并发提交') }
    this.inspecting = true
    try {
      await this.configure(settings)
      return await this.request({ id: ++this.nextId, type: 'frame', frame, time: capturedAt }, [frame]) as Reading
    } finally { frame.close(); this.inspecting = false }
  }
  async calibrate(frame: ImageBitmap, settings: Settings) {
    try {
      await this.configure(settings)
      return await this.request({ id: ++this.nextId, type: 'calibrate', frame }, [frame]) as number
    } finally { frame.close() }
  }
  close(error = new Error('识别已停止')) {
    if (this.closed) return
    this.closed = true
    this.worker.terminate()
    for (const task of this.pending.values()) { clearTimeout(task.timer); task.reject(error) }
    this.pending.clear()
  }
}
