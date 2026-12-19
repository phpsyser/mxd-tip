// Worker host adapter. The model and preprocessing are unchanged; inference is
// isolated so synchronous WASM cannot block the frame/reminder worker.
let shared
export class OcrEngine {
  constructor(models) {
    this.models = models; this.worker = null; this.initializing = null; this.ready = false
    this.busyToken = null; this.generation = 0; this.nextId = 0; this.pending = new Map()
  }
  get busy() { return this.busyToken !== null }
  get auxiliaryReady() { return this.ready && !this.busy }
  async warmup() {
    if (this.ready) return
    if (!this.initializing) this.initializing = this.initialize()
    await this.initializing
  }
  async initialize() {
    const generation = this.generation
    const worker = new Worker(new URL('../../../vision/ocr.worker.js', import.meta.url), { type: 'module' })
    this.worker = worker
    worker.onmessage = ({ data }) => {
      if (generation !== this.generation) return
      if (data.progress) { self.postMessage({ id: 0, progress: data.progress }); return }
      const pending = this.pending.get(data.id)
      if (!pending) return
      clearTimeout(pending.timer); this.pending.delete(data.id)
      if (data.error) pending.reject(new Error(data.error)); else pending.resolve(data.result)
    }
    worker.onerror = event => { event.preventDefault(); this.dispose(new Error(`OCR 推理线程错误：${event.message}`)) }
    await this.request({ type: 'init', models: this.models })
    if (generation === this.generation) this.ready = true
  }
  request(payload, transfer = []) {
    const worker = this.worker
    if (!worker) return Promise.reject(new Error('OCR 推理线程未初始化'))
    const id = ++this.nextId
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const error = new Error(payload.type === 'init' ? 'OCR 模型初始化超时' : 'OCR prediction timed out after 12000ms')
        error.name = payload.type === 'init' ? 'OcrInitializationTimeoutError' : 'OcrPredictionTimeoutError'
        this.dispose(error)
      }, payload.type === 'init' ? 90_000 : 12_000)
      this.pending.set(id, { resolve, reject, timer })
      try { worker.postMessage({ ...payload, id }, transfer) }
      catch (error) { clearTimeout(timer); this.pending.delete(id); reject(error) }
    })
  }
  async predict(image, options, auxiliary) {
    if (this.busy || auxiliary && !this.ready) return null
    const token = Symbol('prediction'), generation = this.generation
    this.busyToken = token
    try {
      await this.warmup()
      if (generation !== this.generation) return null
      // The recognizer retains the source for consensus and diagnostics.
      // Transfer one bounded crop copy; never detach its retained evidence.
      const pixels = new Uint8ClampedArray(image.data)
      const params = auxiliary ? options : { textDetLimitSideLen: Math.max(image.width, image.height), textRecScoreThresh: .35, ...options }
      const scoreThreshold = options.textRecScoreThresh ?? options.text_rec_score_thresh ?? .35
      const result = await this.request({ type: 'predict', width: image.width, height: image.height, pixels, options: params, scoreThreshold }, [pixels.buffer])
      return generation === this.generation ? result : null
    } finally { if (this.busyToken === token) this.busyToken = null }
  }
  recognize(image, options = {}) { return this.predict(image, options, false) }
  recognizeAuxiliary(image, options = {}) { return this.predict(image, options, true) }
  dispose(error = new Error('OCR engine was reset')) {
    this.generation++; this.worker?.terminate(); this.worker = null
    this.ready = false; this.initializing = null; this.busyToken = null
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(error) }
    this.pending.clear()
  }
  recover() { this.dispose() }
}
export function getSharedOcrEngine(models) { shared ??= new OcrEngine(models); return shared }
