import cv from '@techstark/opencv-js'
import type { Mat } from '@techstark/opencv-js'
import type { Rect } from '../domain/types'

// Exact OpenCV operations and thresholds from mxd-automation/screen_alerts.py.
// Scratch matrices are owned by this worker and reused between frames.
export class ScreenAlerts {
  private rgb = new cv.Mat()
  private hsv = new cv.Mat()
  private mask = new cv.Mat()
  private dense = new cv.Mat()
  private candidates = new cv.Mat()
  private lower = new cv.Mat()
  private upper = new cv.Mat()

  attach(frame: ImageData) {
    const rgba = cv.matFromImageData(frame)
    cv.cvtColor(rgba, this.rgb, cv.COLOR_RGBA2RGB)
    rgba.delete()
  }
  private range(source: Mat, low: number[], high: number[], target: Mat) {
    this.lower.create(source.rows, source.cols, source.type())
    this.upper.create(source.rows, source.cols, source.type())
    this.lower.setTo(new cv.Scalar(...low))
    this.upper.setTo(new cv.Scalar(...high))
    cv.inRange(source, this.lower, this.upper, target)
  }
  private near(source: Mat, color: number[], target: Mat) {
    this.range(source, color.map(n => Math.max(0, n - 15)), color.map(n => Math.min(255, n + 15)), target)
  }
  private contours(mask: Mat) {
    const contours = new cv.MatVector(), hierarchy = new cv.Mat()
    cv.findContours(mask, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)
    const boxes = []
    for (let i = 0; i < contours.size(); i++) {
      const contour = contours.get(i)
      boxes.push({ ...cv.boundingRect(contour), area: cv.contourArea(contour) })
      contour.delete()
    }
    contours.delete(); hierarchy.delete()
    return boxes
  }
  dialog(): ImageData | null {
    const width = this.rgb.cols, height = this.rgb.rows
    if (height < 120 || width < 160) return null
    const x0 = Math.floor(width / 6), y0 = Math.floor(height / 5)
    const view = this.rgb.roi(new cv.Rect(x0, y0, Math.floor(5 * width / 6) - x0, Math.floor(4 * height / 5) - y0))
    try {
      cv.cvtColor(view, this.hsv, cv.COLOR_RGB2HSV)
      this.range(this.hsv, [7, 18, 165], [36, 155, 255], this.mask)
      for (const box of this.contours(this.mask).sort((a, b) => b.area - a.area)) {
        const { x, y, width: w, height: h } = box
        if (w < Math.max(100, width * .09) || w / h < 1.2 || w / h > 4.5) continue
        if (Math.abs(x + w / 2 - view.cols / 2) > width * .12 || Math.abs(y + h / 2 - view.rows / 2) > height * .14) continue
        const rect = new cv.Rect(x, y, w, h), mask = this.mask.roi(rect)
        const fill = cv.countNonZero(mask); mask.delete()
        if (fill < .52 * w * h) continue
        const dialog = view.roi(rect), scaled = new cv.Mat(), rgba = new cv.Mat()
        try {
          if (w < 400) cv.resize(dialog, scaled, new cv.Size(w * 2, h * 2), 0, 0, cv.INTER_CUBIC)
          cv.cvtColor(w < 400 ? scaled : dialog, rgba, cv.COLOR_RGB2RGBA)
          return new ImageData(new Uint8ClampedArray(rgba.data), rgba.cols, rgba.rows)
        } finally { dialog.delete(); scaled.delete(); rgba.delete() }
      }
      return null
    } finally { view.delete() }
  }
  scrolls(minimap?: Rect): string[] {
    const width = this.rgb.cols, height = Math.floor(this.rgb.rows * .9)
    if (!height) return []
    const field = this.rgb.roi(new cv.Rect(0, 0, width, height)), found: string[] = []
    try {
      for (const [kind, body, edge] of [['60%', [170, 85, 51], [221, 170, 136]], ['10%', [187, 136, 51], [255, 204, 119]]] as const) {
        this.near(field, [...body], this.mask)
        if (minimap) {
          const x = Math.round(minimap.x * width), y = Math.round(minimap.y * this.rgb.rows)
          const w = Math.min(width - x, Math.round(minimap.width * width)), h = Math.min(height - y, Math.round(minimap.height * this.rgb.rows))
          if (w > 0 && h > 0) { const area = this.mask.roi(new cv.Rect(x, y, w, h)); area.setTo(new cv.Scalar(0)); area.delete() }
        }
        cv.boxFilter(this.mask, this.dense, -1, new cv.Size(11, 11))
        cv.threshold(this.dense, this.candidates, 64, 255, cv.THRESH_BINARY)
        for (const box of this.contours(this.candidates)) {
          if (box.width > 36 || box.height > 26) continue
          if (this.rolled(field, box.x + Math.floor(box.width / 2), box.y + Math.floor(box.height / 2), [...edge])) { found.push(kind); break }
        }
      }
      return found
    } finally { field.delete() }
  }
  private rolled(field: Mat, cx: number, cy: number, color: number[]) {
    for (const radius of [13, 10, 16, 20]) {
      const half = Math.round(radius * 1.2), x = cx - half, y = cy - radius, w = half * 2, h = radius * 2
      if (x < 3 || y < 3 || cx + half + 3 > field.cols || cy + radius + 3 > field.rows) continue
      const patch = field.roi(new cv.Rect(x, y, w, h)), rim = new cv.Mat(), black = new cv.Mat()
      try {
        this.near(patch, color, rim)
        const cut = Math.round(.62 * radius)
        let top = 0, bottom = 0, middle = 0, tx = 0, bx = 0, topBlack = 0, bottomBlack = 0
        for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) if (rim.data[row * w + col]) {
          if (row < cut) { top++; tx += col } else if (row >= h - cut) { bottom++; bx += col } else middle++
        }
        if (Math.min(top, bottom) < .055 * radius ** 2 || tx / top - bx / bottom <= .18 * radius || tx / top - bx / bottom >= 1.2 * radius || middle > .55 * (top + bottom)) continue
        this.range(patch, [0, 0, 0], [48, 48, 48], black)
        for (let row = 0; row < cut; row++) for (let col = 0; col < w; col++) {
          topBlack += +(black.data[row * w + col] !== 0)
          bottomBlack += +(black.data[(h - 1 - row) * w + col] !== 0)
        }
        const ratio = cv.countNonZero(black) / (w * h)
        if (Math.min(topBlack, bottomBlack) < .085 * radius ** 2 || ratio <= .045 || ratio >= .38) continue
        return !this.inPanel(field, x, y, w, h)
      } finally { patch.delete(); rim.delete(); black.delete() }
    }
    return false
  }
  private inPanel(field: Mat, x: number, y: number, w: number, h: number) {
    const x0 = Math.max(0, x - w), y0 = Math.max(0, y - h)
    const roi = field.roi(new cv.Rect(x0, y0, Math.min(field.cols, x + 2 * w) - x0, Math.min(field.rows, y + 2 * h) - y0))
    const hsv = new cv.Mat(), light = new cv.Mat(), gray = new cv.Mat(), edges = new cv.Mat(), horizontal = new cv.Mat(), vertical = new cv.Mat()
    const hk = cv.Mat.ones(1, w + 3, cv.CV_8U), vk = cv.Mat.ones(h + 3, 1, cv.CV_8U)
    try {
      cv.cvtColor(roi, hsv, cv.COLOR_RGB2HSV)
      this.range(hsv, [0, 0, 170], [180, 40, 255], light)
      if (cv.countNonZero(light) > .53 * roi.rows * roi.cols) return true
      cv.cvtColor(roi, gray, cv.COLOR_RGB2GRAY); cv.Canny(gray, edges, 50, 120)
      const area = edges.roi(new cv.Rect(Math.min(x, w) - 2, Math.min(y, h) - 2, w + 4, h + 4))
      area.setTo(new cv.Scalar(0)); area.delete()
      cv.morphologyEx(edges, horizontal, cv.MORPH_OPEN, hk); cv.morphologyEx(edges, vertical, cv.MORPH_OPEN, vk)
      return cv.countNonZero(horizontal) >= 2 * w && cv.countNonZero(vertical) >= 2 * h
    } finally { for (const mat of [roi, hsv, light, gray, edges, horizontal, vertical, hk, vk]) mat.delete() }
  }
}
