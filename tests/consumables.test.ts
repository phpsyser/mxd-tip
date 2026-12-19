import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { MapleConsumables } from '../src/vision/maple-consumables.js'
import { defaults } from '../src/domain/types'

const evidence = vi.hoisted(() => ({ value: 500 as number | null, candidate: 500 as number | null, icon: true }))
vi.mock('../src/vision/item-pixels.js', () => ({ itemPixels: async () => ({ width: 32, height: 32, data: new Uint8ClampedArray(32 * 32 * 4).fill(255) }) }))
vi.mock('../src/vendor/maple/consumables/vision.js', async importOriginal => ({ ...await importOriginal<object>(), croppedIconError: () => evidence.icon ? 0 : 100, iconError: () => evidence.icon ? 0 : 100 }))
vi.mock('../src/vendor/maple/consumables/digits.js', async importOriginal => ({ ...await importOriginal<object>(), inspectCounter: () => ({ value: evidence.value, candidate: evidence.candidate, box: { x: 1, y: 20, width: 30, height: 12 } }) }))

beforeAll(() => {
  class Pixels {
    data: Uint8ClampedArray; width: number; height: number
    constructor(data: Uint8ClampedArray | number, width: number, height?: number) {
      this.width = typeof data === 'number' ? data : width
      this.height = typeof data === 'number' ? width : height!
      this.data = typeof data === 'number' ? new Uint8ClampedArray(data * width * 4) : data
    }
  }
  vi.stubGlobal('ImageData', Pixels)
  vi.stubGlobal('OffscreenCanvas', class {
    width: number; height: number
    constructor(width: number, height: number) { this.width = width; this.height = height }
    getContext() { return { canvas: this, putImageData() {}, fillRect() {}, drawImage() {}, getImageData: () => new Pixels(this.width, this.height) } }
  })
})
beforeEach(() => { evidence.value = 500; evidence.candidate = 500; evidence.icon = true })
const settings = { ...defaults, consumables: [{ id: 'local-potion', name: '药水', image: 'fixture', threshold: 10, region: { x: 0, y: 0, width: 1, height: 1 }, signature: Array<number>(120).fill(127) }] }
function frame(value: number) {
  const pixels = new Uint8ClampedArray(40 * 40 * 4).fill(value % 256)
  pixels.fill(evidence.icon ? 127 : 255, 0, 40 * 24 * 4)
  return new ImageData(pixels, 40, 40)
}
async function sample(monitor: MapleConsumables, at: number, count: number, readable = true) {
  evidence.value = readable ? count : null; evidence.candidate = readable ? count : null
  return (await monitor.inspect(frame(count), settings, at))['local-potion']
}
async function confirm(monitor: MapleConsumables, at: number, count: number) { await sample(monitor, at, count); return sample(monitor, at + 250, count) }

describe('原版快捷栏确认与消耗账本的 Worker 适配', () => {
  it('手动修正消费保留当前余量基线，后续识别继续累计', async () => {
    const monitor = new MapleConsumables()
    expect(() => monitor.setConsumed(settings.consumables[0], 10, 0)).toThrow('请先开始记录')
    monitor.control('start', 1000)
    await confirm(monitor, 1000, 500); await confirm(monitor, 1500, 499)
    monitor.setConsumed(settings.consumables[0], 10, 1800)
    expect(monitor.consumption[0]).toMatchObject({ current: 499, consumed: 10 })
    await confirm(monitor, 2000, 498)
    expect(monitor.consumption[0].consumed).toBe(11)
    monitor.control('end', 2400)
    monitor.setConsumed(settings.consumables[0], 0, 2500)
    expect(monitor.consumption[0].consumed).toBe(0)
    expect(() => monitor.setConsumed(settings.consumables[0], -1, 2600)).toThrow('非负整数')
    expect(() => monitor.setConsumed(settings.consumables[0], .5, 2600)).toThrow('非负整数')
  })
  it('独立两帧确认后入账，补充药水和重复源帧不增加消耗', async () => {
    const monitor = new MapleConsumables(); monitor.control('start', 1000)
    expect((await sample(monitor, 1000, 500)).value).toBeNull()
    expect((await sample(monitor, 1250, 500)).state).toBe('confirmed')
    await confirm(monitor, 1500, 499); await sample(monitor, 1750, 499)
    expect(monitor.consumption[0].consumed).toBe(1)
    await confirm(monitor, 2000, 500); await confirm(monitor, 2500, 498)
    expect(monitor.consumption[0].consumed).toBe(3)
  })
  it('异常大跳变持续确认一秒后只重建基线，不记作大量消耗', async () => {
    const monitor = new MapleConsumables(); monitor.control('start', 1000)
    await confirm(monitor, 1000, 500)
    expect((await confirm(monitor, 1500, 9)).state).toBe('confirming')
    for (const at of [2000, 2250, 2500, 2750]) await sample(monitor, at, 9)
    expect(monitor.consumption[0]).toMatchObject({ current: 9, consumed: 0 })
    await confirm(monitor, 3000, 8)
    expect(monitor.consumption[0].consumed).toBe(1)
  })
  it('暂停、恢复与源帧间断不会跨边界计费，新记录清空旧账本', async () => {
    const monitor = new MapleConsumables(); monitor.control('start', 1000)
    await confirm(monitor, 1000, 500); await confirm(monitor, 1500, 499)
    monitor.control('pause', 1800); await confirm(monitor, 2000, 490)
    monitor.control('start', 2400); await confirm(monitor, 2500, 490); await confirm(monitor, 3000, 489)
    expect(monitor.consumption[0].consumed).toBe(2)
    await confirm(monitor, 6000, 480)
    expect(monitor.consumption[0].consumed).toBe(2)
    monitor.control('end', 6400); await confirm(monitor, 6500, 479)
    expect(monitor.consumption[0].consumed).toBe(2)
    monitor.control('start', 7000); await confirm(monitor, 7000, 479)
    expect(monitor.consumption[0].consumed).toBe(0)
  })
  it('短截数字和图标丢失不会误计消耗', async () => {
    const monitor = new MapleConsumables(); monitor.control('start', 1000)
    await confirm(monitor, 1000, 500)
    expect((await confirm(monitor, 1500, 50)).state).toBe('confirming')
    expect(monitor.consumption[0].consumed).toBe(0)
    evidence.icon = false; await sample(monitor, 2000, 48)
    evidence.icon = true; await confirm(monitor, 2250, 480)
    expect(monitor.consumption[0].consumed).toBe(0)
  })
  it('OCR 补读须由两个不同源帧给出高置信相同数字', async () => {
    const monitor = new MapleConsumables(); monitor.control('start', 1000)
    await sample(monitor, 1000, 123, false)
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000)
    const engine = { auxiliaryReady: true, recognizeAuxiliary: vi.fn(async () => ({ text: '123', confidence: .99 })) }
    await monitor.offer(engine)
    now.mockReturnValue(2000)
    await monitor.offer(engine)
    expect(engine.recognizeAuxiliary).toHaveBeenCalledTimes(1)
    await sample(monitor, 2000, 123, false); await monitor.offer(engine)
    await sample(monitor, 2250, 123, false)
    expect((await sample(monitor, 2500, 123, false)).value).toBe(123)
    expect(monitor.consumption[0].current).toBe(123)
    now.mockRestore()
  })
  it('会话边界拒绝旧 OCR 返回值', async () => {
    const monitor = new MapleConsumables(); monitor.control('start', 1000)
    await sample(monitor, 1000, 123, false)
    let resolve!: (value: { text: string; confidence: number }) => void
    const work = monitor.offer({ auxiliaryReady: true, recognizeAuxiliary: () => new Promise(r => { resolve = r }) })
    monitor.control('pause', 1500)
    resolve({ text: '123', confidence: 1 }); await work
    expect(monitor.consumption).toEqual([])
    expect((await sample(monitor, 2000, 123, false)).value).toBeNull()
  })
  it('重绑快捷格清除旧身份确认，缺少签名不会猜测绑定', async () => {
    const monitor = new MapleConsumables(); monitor.control('start', 1000)
    await confirm(monitor, 1000, 500); await confirm(monitor, 1500, 499)
    const unbound = { ...settings, consumables: settings.consumables.map(item => ({ ...item, signature: undefined })) }
    expect((await monitor.inspect(frame(499), unbound, 2000))['local-potion'].state).toBe('unmatched')
    evidence.value = 490; evidence.candidate = 490
    expect((await monitor.inspect(frame(490), settings, 2250))['local-potion'].state).toBe('confirming')
    expect((await monitor.inspect(frame(490), settings, 2500))['local-potion'].value).toBe(490)
    expect(monitor.consumption[0].consumed).toBe(1)
  })
})
