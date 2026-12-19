import { beforeAll, describe, expect, it, vi } from 'vitest'
import cv from '@techstark/opencv-js'
import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { ScreenAlerts } from '../src/vision/screen-alerts'

vi.mock('@techstark/opencv-js', async () => {
  const { createRequire } = await import('node:module')
  return { default: createRequire(import.meta.url)('@techstark/opencv-js') }
})

beforeAll(async () => {
  if (!cv.Mat) await new Promise<void>(resolve => { cv.onRuntimeInitialized = resolve })
  // OpenCV uses RGBA bytes; this test host supplies the browser ImageData shape.
  if (!globalThis.ImageData) Object.defineProperty(globalThis, 'ImageData', { value: class {
    data: Uint8ClampedArray; width: number; height: number
    constructor(data: Uint8ClampedArray, width: number, height: number) { this.data = data; this.width = width; this.height = height }
  } })
}, 30_000)
function fixture(name: string) {
  const png = PNG.sync.read(readFileSync(new URL(`./fixtures/${name}.png`, import.meta.url)))
  return new ImageData(new Uint8ClampedArray(png.data), png.width, png.height)
}
describe('参考项目 OpenCV 提醒规则', () => {
  it('识别两种卷轴并排除小地图', () => {
    const detector = new ScreenAlerts(); detector.attach(fixture('scrolls'))
    expect(detector.scrolls().sort()).toEqual(['10%', '60%'])
    expect(detector.scrolls({ x: 90 / 640, y: 120 / 400, width: 110 / 640, height: 100 / 400 })).toEqual(['60%'])
  })
  it('排除背包格子、底部 HUD 与普通同色块', () => {
    const detector = new ScreenAlerts(); detector.attach(fixture('scrolls-negative'))
    expect(detector.scrolls()).toEqual([])
  })
  it('仅中央米黄色弹窗进入 OCR，小弹窗按原版规则放大两倍', () => {
    const detector = new ScreenAlerts(); detector.attach(fixture('game'))
    expect(detector.dialog()).toBeNull()
    detector.attach(fixture('dialog'))
    expect(detector.dialog()).toMatchObject({ width: 520, height: 260 })
  })
})
