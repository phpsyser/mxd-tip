import cvModule from '@techstark/opencv-js'
import type { Mat } from '@techstark/opencv-js'
import type { Pixels } from './pixels'
import { assetUrl } from '../services/assets'

export class TemplateDetector {
  private cv!: typeof cvModule
  private lie!: Mat
  private scaled = new Map<string, Mat>()
  private dimensions = ''
  private small!: Mat
  private scores!: Mat
  async init() {
    this.cv = cvModule
    if (!this.cv.Mat) await new Promise<void>(resolve => { this.cv.onRuntimeInitialized = resolve })
    this.small = new this.cv.Mat(); this.scores = new this.cv.Mat()
    const response = await fetch(assetUrl('/templates/lie-detector.png'))
    if (!response.ok) throw new Error('测谎模板加载失败')
    const image = await createImageBitmap(await response.blob())
    const canvas = new OffscreenCanvas(image.width, image.height), context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0); image.close()
    this.lie = this.gray(context.getImageData(0, 0, canvas.width, canvas.height))
  }
  private gray(image: Pixels) {
    const source = this.cv.matFromImageData(image), result = new this.cv.Mat()
    this.cv.cvtColor(source, result, this.cv.COLOR_RGBA2GRAY); source.delete()
    return result
  }
  lieScore(image: Pixels) {
    const dimensions = `${image.width},${image.height}`
    if (dimensions !== this.dimensions) { this.reset(); this.dimensions = dimensions }
    const cv = this.cv, gray = this.gray(image), small = this.small
    cv.resize(gray, small, new cv.Size(Math.round(image.width / 4), Math.round(image.height / 4)), 0, 0, cv.INTER_AREA)
    gray.delete()
    let best = 0
    for (let jitter = -3; jitter <= 3; jitter++) {
        const scale = 1 + jitter / 100, key = `${image.width},${image.height},${jitter}`
        let template = this.scaled.get(key)
        if (!template) {
          template = new cv.Mat()
          cv.resize(this.lie, template, new cv.Size(Math.max(1, Math.round(this.lie.cols * image.width / 1366 * scale / 4)), Math.max(1, Math.round(this.lie.rows * image.height / 768 * scale / 4))), 0, 0, cv.INTER_AREA)
          this.scaled.set(key, template)
        }
        if (template.cols >= small.cols || template.rows >= small.rows) continue
        const x = Math.max(0, Math.floor(small.cols / 2 - template.cols / 2 - 40)), y = Math.max(0, Math.floor(small.rows / 2 - template.rows / 2 - 40))
        const width = Math.min(small.cols - x, template.cols + 80), height = Math.min(small.rows - y, template.rows + 80)
        const region = small.roi(new cv.Rect(x, y, width, height)), scores = this.scores
        cv.matchTemplate(region, template, scores, cv.TM_CCOEFF_NORMED)
        best = Math.max(best, (cv.minMaxLoc as unknown as (source: Mat) => { maxVal: number })(scores).maxVal)
        region.delete()
      }
    return best
  }
  reset() { for (const mat of this.scaled.values()) mat.delete(); this.scaled.clear() }
}
