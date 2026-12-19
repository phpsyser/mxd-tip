import { PaddleOCR } from '../vendor/paddleocr/index.mjs'

let engine
async function handle(request) {
  const send = data => self.postMessage({ id: request.id, ...data })
  try {
    if (request.type === 'init') {
      const models = request.models
      engine = await PaddleOCR.create({
        worker: false, initialize: false, lang: 'ch',
        textDetectionModelName: models.detection.name,
        textDetectionModelAsset: { url: new URL(models.detection.url, self.location.origin).href },
        textRecognitionModelName: models.recognition.name,
        textRecognitionModelAsset: { url: new URL(models.recognition.url, self.location.origin).href },
        textDetectionBatchSize: 1, textRecognitionBatchSize: 1,
        ortOptions: { backend: 'wasm', wasmPaths: {
          mjs: new URL(`${import.meta.env.BASE_URL}runtime/ort-wasm-simd-threaded.jsep.mjs`, self.location.origin).href,
          wasm: new URL(`${import.meta.env.BASE_URL}runtime/ort-wasm-simd-threaded.jsep.wasm`, self.location.origin).href,
        }, numThreads: 1, simd: true, proxy: false },
      })
      const timer = setInterval(() => send({ progress: !engine.cv ? '初始化 OCR OpenCV…' : !engine.ort ? '初始化 ONNX Runtime…' : '加载模型并创建推理会话…' }), 2000)
      try { await engine.initialize() } finally { clearInterval(timer) }
      send({ result: null }); return
    }
    const startedAt = performance.now()
    const image = new ImageData(request.pixels, request.width, request.height)
    const [result] = await engine.predict(image, request.options)
    if (!result) { send({ result: null }); return }
    const accepted = result.items.filter(item => item.score >= request.scoreThreshold)
    send({ result: {
      text: accepted.map(item => item.text).join(' '),
      items: accepted.map(item => ({ text: item.text, confidence: item.score, polygon: item.poly })),
      confidence: accepted.length ? accepted.reduce((sum, item) => sum + item.score, 0) / accepted.length : 0,
      durationMs: result.metrics.totalMs || performance.now() - startedAt,
      detectedItems: result.items.length, acceptedItems: accepted.length,
      bestConfidence: result.items.reduce((best, item) => Math.max(best, item.score), 0),
    } })
  } catch (error) { send({ error: error instanceof Error ? error.message : String(error) }) }
}
let queue = Promise.resolve()
self.onmessage = ({ data }) => { queue = queue.then(() => handle(data)) }
