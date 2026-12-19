import { describe, expect, it, vi } from 'vitest'
import { MapleSession } from '../src/vision/maple-session.js'

// These tests supply completed OCR evidence and exercise the original validator,
// game-state and session engines. They do not initialize the model runtime.
vi.mock('../src/vendor/maple/services/ocr-engine.js', () => ({ getSharedOcrEngine: () => { throw new Error('Unexpected OCR in session test') } }))

function reading(at: number, absolute: number, level = 45, required = 1_000_000) {
  const value = { absolute, ratio: absolute / required, requiredExp: required }
  const metric = <T>(value: T | null) => ({ value, confidence: 1, capturedAt: at, source: 'ocr', availability: value === null ? 'unavailable' : 'available', confirmation: 'consensus' })
  return {
    capturedAt: at,
    level: metric(level), exp: metric(value), hp: metric({ current: 972, max: 1380, ratio: 972 / 1380 }), mp: metric({ current: 2949, max: 2949, ratio: 1 }),
    mesos: metric<number>(null), mapName: metric('北部森林训练场 III'), jobName: metric('法师（冰、雷）'),
    expExactEvidence: { value, level, levelSourceAt: at, confidence: 1, percentagePrecision: 2, sourceAt: at, deliveredAt: at, confirmation: 'consensus' },
    diagnostics: { hudConfidence: 1, processingMs: 1 },
  }
}
describe('原版经验统计链路', () => {
  it('旅程只发布变更，暂停事件与新会话不会沿用旧视图', () => {
    const session = new MapleSession()
    expect(session.takeJourneyUpdate()).toBeNull()
    expect(session.takeJourneyUpdate()).toBeUndefined()
    session.observe(reading(1000, 500000)); session.control('start', 1000)
    const first = session.takeJourneyUpdate()
    expect(first?.sessionId).toBeTruthy()
    expect(session.takeJourneyUpdate()).toBeUndefined()
    session.control('pause', 2000)
    expect(session.takeJourneyUpdate()?.events.at(-1)?.type).toBe('pause')
    session.control('end', 2000); session.control('start', 3000)
    expect(session.takeJourneyUpdate()?.sessionId).not.toBe(first?.sessionId)
  })
  it('获得经验仅按确认端点计算，同一源帧不会重复入账', () => {
    const session = new MapleSession()
    session.observe(reading(1000, 500_000))
    session.observe(reading(2000, 500_000))
    session.control('start', 2000)
    session.observe(reading(3000, 501_000))
    session.observe(reading(4000, 501_000))
    expect(session.snapshot(4000)?.gained).toBe(1000)
    session.observe(reading(4000, 501_000))
    expect(session.snapshot(4000)?.gained).toBe(1000)
    expect(session.snapshot(4000)?.elapsed).toBe(2000)
  })
  it('暂停期间经验不计入，恢复时建立新的统计段', () => {
    const session = new MapleSession()
    session.observe(reading(1000, 500_000)); session.observe(reading(2000, 500_000)); session.control('start', 2000)
    session.observe(reading(3000, 501_000)); session.observe(reading(4000, 501_000))
    session.control('pause', 4000)
    session.observe(reading(5000, 510_000)); session.observe(reading(6000, 510_000))
    session.control('start', 6000)
    session.observe(reading(7000, 510_000)); session.observe(reading(8000, 510_000))
    session.observe(reading(9000, 511_000)); session.observe(reading(10000, 511_000))
    expect(session.snapshot(10000)?.gained).toBe(2000)
    expect(session.snapshot(10000)?.elapsed).toBe(6000)
  })
  it('共享中断期间冻结有效时长，恢复画面不把中断期间经验入账', () => {
    const session = new MapleSession()
    session.observe(reading(1000, 500000)); session.control('start', 1000)
    session.observe(reading(2000, 501000)); session.observe(reading(3000, 501000))
    session.interrupt(3000)
    expect(session.snapshot(9000)?.elapsed).toBe(2000)
    session.observe(reading(10000, 520000)); session.observe(reading(11000, 520000))
    expect(session.snapshot(11000)?.elapsed).toBe(3000)
    expect(session.snapshot(11000)?.gained).toBe(1000)
    session.interrupt(12000); session.control('pause', 12000); session.control('end', 13000)
    expect(session.snapshot(14000)?.elapsed).toBe(4000)
  })
  it('结束后的统计冻结，新记录独立计数', () => {
    const session = new MapleSession()
    session.observe(reading(1000, 500_000)); session.observe(reading(2000, 500_000)); session.control('start', 2000)
    session.observe(reading(3000, 501_000)); session.observe(reading(4000, 501_000)); session.control('end', 4000)
    session.observe(reading(5000, 502_000)); session.observe(reading(6000, 502_000))
    expect(session.snapshot(6000)?.gained).toBe(1000)
    expect(session.snapshot(6000)?.elapsed).toBe(2000)
    session.control('start', 6000)
    session.observe(reading(7000, 503_000)); session.observe(reading(8000, 503_000))
    expect(session.snapshot(8000)?.gained).toBe(1000)
  })
  it('置信度不足的 OCR 不覆盖已确认的血蓝读数', () => {
    const session = new MapleSession()
    session.observe(reading(1000, 500_000))
    const next = reading(2000, 500_000); next.hp.confidence = .2; next.hp.value = { current: 1, max: 9, ratio: 1 / 9 }
    expect(session.observe(next).hp).toMatchObject({ current: 972, max: 1380 })
  })
})
