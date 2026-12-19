import type { Rect } from '../domain/types'
export type Pixels = { width: number; height: number; data: Uint8ClampedArray }
export function crop(image: Pixels, region: Rect): ImageData {
  const x = Math.round(region.x * image.width), y = Math.round(region.y * image.height)
  const width = Math.min(image.width - x, Math.max(1, Math.round(region.width * image.width)))
  const height = Math.min(image.height - y, Math.max(1, Math.round(region.height * image.height)))
  const data = new Uint8ClampedArray(width * height * 4)
  for (let row = 0; row < height; row++) data.set(image.data.subarray(((y + row) * image.width + x) * 4, ((y + row) * image.width + x + width) * 4), row * width * 4)
  return new ImageData(data, width, height)
}
export function components(mask: Uint8Array, width: number, height: number) {
  const visited = new Uint8Array(mask.length), queue = new Int32Array(mask.length)
  const result: Array<{ x: number; y: number; width: number; height: number; area: number; cx: number; cy: number }> = []
  for (let seed = 0; seed < mask.length; seed++) {
    if (!mask[seed] || visited[seed]) continue
    let head = 0, tail = 1, sx = 0, sy = 0, left = width, right = 0, top = height, bottom = 0
    queue[0] = seed; visited[seed] = 1
    while (head < tail) {
      const index = queue[head++], x = index % width, y = Math.floor(index / width)
      sx += x; sy += y; left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, next = ny * width + nx
        if (nx >= 0 && nx < width && ny >= 0 && ny < height && mask[next] && !visited[next]) { visited[next] = 1; queue[tail++] = next }
      }
    }
    result.push({ x: left, y: top, width: right - left + 1, height: bottom - top + 1, area: tail, cx: sx / tail, cy: sy / tail })
  }
  return result
}
export function findDots(image: Pixels) {
  const mask = new Uint8Array(image.width * image.height)
  for (let i = 0; i < mask.length; i++) mask[i] = +(image.data[i * 4] >= 200 && image.data[i * 4 + 1] >= 195 && image.data[i * 4 + 2] <= 175)
  return components(mask, image.width, image.height).filter(c => c.area >= 10 && Math.max(c.width, c.height) <= 14 && Math.max(c.width, c.height) <= Math.min(c.width, c.height) * 1.5)
}
export function backgroundChanged(a: Pixels, b: Pixels) {
  if (a.width !== b.width || a.height !== b.height) return true
  let changed = 0
  for (let i = 0; i < a.data.length; i += 4) if (Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2])) > 60) changed++
  return changed / (a.width * a.height) > .22
}
