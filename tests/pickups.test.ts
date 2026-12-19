import { afterEach, describe, expect, it, vi } from 'vitest'
import { MaplePickups } from '../src/vision/maple-pickups.js'
import { groupPickupItems, pickupValuation } from '../src/domain/maple-loot'

vi.mock('@techstark/opencv-js', () => ({ default: {} }))

type PickupEvent = { kind: 'item'; name: string; quantity: number | null; capturedAt: number; sequence: number; truncated: boolean }
type Internals = {
  totals: { add(event: PickupEvent): void; recent: unknown[] }
  tracker: {
    waitForCurrent(): Promise<void>
    waitForCatalog(at: number): Promise<void>
    offer(engine: unknown, at: number, options: unknown): boolean
    reset(at: number): void
  }
}
function monitor() { return new MaplePickups() as MaplePickups & Internals }
function event(sequence: number, quantity: number | null = 1): PickupEvent {
  return { kind: 'item', name: '蜗牛壳', quantity, capturedAt: sequence * 1000, sequence, truncated: false }
}
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('原版拾取累计与会话收尾适配', () => {
  it('累计数量不受近期事件列表上限影响，边界保留总数，新记录清空', () => {
    const pickups = monitor()
    for (let sequence = 1; sequence <= 600; sequence++) pickups.totals.add(event(sequence))
    pickups.totals.add(event(601, null))
    expect(pickups.totals.recent).toHaveLength(20)
    expect(pickups.snapshot().items).toEqual([expect.objectContaining({ name: '蜗牛壳', quantity: 600, unknownQuantity: 1, firstAt: 1000 })])
    pickups.boundary(700_000)
    expect(pickups.snapshot().items[0].quantity).toBe(600)
    pickups.reset()
    expect(pickups.snapshot().items).toEqual([])
  })

  it('暂停或结束等待当前 OCR 完成，再提交已捕获的待处理任务', async () => {
    const pickups = monitor(), engine = { auxiliaryReady: true }, order: string[] = []
    let complete!: () => void
    const current = new Promise<void>(resolve => { complete = () => { pickups.totals.add(event(1)); order.push('current'); resolve() } })
    const wait = vi.spyOn(pickups.tracker, 'waitForCurrent').mockReturnValueOnce(current).mockResolvedValue(undefined)
    const offer = vi.spyOn(pickups.tracker, 'offer').mockImplementationOnce(() => { pickups.totals.add(event(2)); order.push('pending'); return true }).mockReturnValue(false)
    vi.spyOn(pickups.tracker, 'waitForCatalog').mockResolvedValue(undefined)
    const reset = vi.spyOn(pickups.tracker, 'reset')
    const finish = pickups.finish(3000, engine, async () => {})
    expect(reset).not.toHaveBeenCalled()
    complete()
    expect((await finish).items[0].quantity).toBe(2)
    expect(order).toEqual(['current', 'pending'])
    expect(wait).toHaveBeenCalledTimes(2)
    expect(offer).toHaveBeenCalledWith(engine, expect.any(Number), { finishing: true })
    expect(reset).toHaveBeenCalledWith(3000)
  })

  it('当前 OCR 超时不阻塞结束，2 秒后断开追踪边界', async () => {
    vi.useFakeTimers()
    const pickups = monitor()
    vi.spyOn(pickups.tracker, 'waitForCurrent').mockReturnValue(new Promise(() => {}))
    const offer = vi.spyOn(pickups.tracker, 'offer')
    const reset = vi.spyOn(pickups.tracker, 'reset')
    const finish = pickups.finish(3000, { auxiliaryReady: true }, async () => {})
    await vi.advanceTimersByTimeAsync(1999)
    expect(reset).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect((await finish).items).toEqual([])
    expect(offer).not.toHaveBeenCalled()
    expect(reset).toHaveBeenCalledWith(3000)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('主识别尚未空闲时不抢占模型，完成后才开始拾取收尾', async () => {
    const pickups = monitor(), engine = { auxiliaryReady: false }
    let release!: () => void
    const core = new Promise<void>(resolve => { release = () => { engine.auxiliaryReady = true; resolve() } })
    vi.spyOn(pickups.tracker, 'waitForCurrent').mockResolvedValue(undefined)
    vi.spyOn(pickups.tracker, 'waitForCatalog').mockResolvedValue(undefined)
    const offer = vi.spyOn(pickups.tracker, 'offer').mockReturnValue(false)
    const finish = pickups.finish(1000, engine, () => core)
    await Promise.resolve()
    expect(offer).not.toHaveBeenCalled()
    release(); await finish
    expect(offer).toHaveBeenCalledOnce()
  })
  it('编辑期间的新增拾取继续保留，未知数量只清除编辑时那部分', () => {
    const pickups = monitor()
    pickups.totals.add(event(1, 10)); pickups.totals.add(event(2, null))
    const edit = pickups.beginQuantityEdit(1)
    pickups.totals.add(event(3, 4)); pickups.totals.add(event(4, null))
    expect(pickups.commitQuantityEdit(edit.token, 20).items[0]).toMatchObject({ quantity: 24, unknownQuantity: 1 })
    expect(() => pickups.commitQuantityEdit(edit.token, 40)).toThrow('已变化')
  })
  it('单价修正沿用原版估值，新拾取继承价格，清空价格恢复待估', () => {
    const pickups = monitor()
    pickups.totals.add(event(1, 10))
    const key = groupPickupItems(pickups.snapshot().items, 'mxdc')[0].key
    pickups.setPrice(key, 125); pickups.totals.add(event(2, 4))
    expect(pickupValuation(pickups.snapshot().items, 250, 'mxdc')).toEqual({ sales: 1750n, pending: 0, total: 2000n })
    pickups.setPrice(key, null)
    expect(pickupValuation(pickups.snapshot().items, null, 'mxdc')).toEqual({ sales: 0n, pending: 1, total: null })
  })
  it('新会话、取消、无效数量均不能错误应用旧编辑', () => {
    const pickups = monitor(); pickups.totals.add(event(1, 10))
    const first = pickups.beginQuantityEdit(1)
    expect(() => pickups.commitQuantityEdit(first.token, -1)).toThrow('非负整数')
    expect(() => pickups.setPrice('anything', 1.5)).toThrow('非负整数')
    pickups.cancelQuantityEdit(first.token)
    expect(() => pickups.commitQuantityEdit(first.token, 5)).toThrow('已变化')
    const second = pickups.beginQuantityEdit(1)
    pickups.reset(); pickups.totals.add(event(1, 1))
    expect(() => pickups.commitQuantityEdit(second.token, 50)).toThrow('已变化')
    expect(pickups.snapshot().items[0].quantity).toBe(1)
  })
  it('没有变化的拾取账本不重复跨线程发送；价格与数量修改会产生新快照', () => {
    const pickups = monitor()
    expect(pickups.takeUpdate(pickups.snapshot())).toBeDefined()
    expect(pickups.takeUpdate(pickups.snapshot())).toBeUndefined()
    pickups.totals.add(event(1, 3))
    expect(pickups.takeUpdate(pickups.snapshot())?.items[0].quantity).toBe(3)
    expect(pickups.takeUpdate(pickups.snapshot())).toBeUndefined()
    const key = groupPickupItems(pickups.snapshot().items, 'mxdc')[0].key
    pickups.setPrice(key, 200)
    expect(pickups.takeUpdate(pickups.snapshot())?.items[0].customPrice).toBe(200)
    const edit = pickups.beginQuantityEdit(1); pickups.commitQuantityEdit(edit.token, 8)
    expect(pickups.takeUpdate(pickups.snapshot())?.items[0].quantity).toBe(8)
    expect(() => pickups.setPrice('missing', 50)).toThrow('已变化')
  })
})
