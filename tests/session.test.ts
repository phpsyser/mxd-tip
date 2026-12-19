import { describe, expect, it, vi } from 'vitest'
import { MapleSession } from '../src/vision/maple-session.js'
import { recentEfficiency } from '../src/domain/experience'
import { deriveJourneyRatePoints } from '../src/vendor/maple/core/session-journey.js'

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
    expExactCandidate: { value, level, levelSourceAt: at, confidence: 1, percentagePrecision: 2, sourceAt: at, deliveredAt: at, barConsistency: 'match' },
    expExactEvidence: { value, level, levelSourceAt: at, confidence: 1, percentagePrecision: 2, sourceAt: at, deliveredAt: at, confirmation: 'consensus' },
    diagnostics: { hudConfidence: 1, processingMs: 1 },
  }
}
function start(session: MapleSession, at: number, absolute = 500_000) {
  session.observe(reading(at - 500, absolute))
  const confirm = session.prepareStart(at)
  session.observe(reading(at, absolute))
  session.control('start', at, confirm(at).baseline)
}
describe('原版经验统计链路', () => {
  it('过期预览、重复源帧、回退的数字不能确认起点，计时以确认帧为准', () => {
    const session = new MapleSession()
    session.observe(reading(1000, 500_000))
    const confirm = session.prepareStart(4000)
    session.observe(reading(4100, 501_000))
    expect(confirm(4100).status).toBe('pending')
    expect(confirm(4150).status).toBe('ignored')
    session.observe(reading(4200, 500_000))
    expect(confirm(4200).status).toBe('pending')
    session.observe(reading(4300, 500_500))
    const { baseline } = confirm(4500)
    expect(baseline).toMatchObject({ capturedAt: 4300, level: 45, exp: { absolute: 500_500 } })
    session.control('start', 4300, baseline)
    expect(session.snapshot(5000)).toMatchObject({ elapsed: 700, gained: 0 })
  })
  it('近期效率预热时显示均值，随后根据最近一分钟计算，升级趋势保留更长窗口', () => {
    const session = new MapleSession()
    start(session, 1000)
    for (let second = 1; second <= 120; second++) {
      const at = 1000 + second * 1000
      session.observe(reading(at, 500_000 + second * 100 + Math.max(0, second - 60) * 100))
      if (second === 5) {
        const stats = session.snapshot(at)!
        expect(stats.chart?.recent.status).toBe('warming')
        expect(recentEfficiency(stats.chart?.recent, stats.view.realtime.value).value).toBe(360_000)
        expect(stats.view.realtime.etaRateSource).toBe('average')
      }
      if (second === 10) expect(session.snapshot(at)?.chart?.recent).toMatchObject({ value: 360_000, status: 'ready' })
    }
    const stats = session.snapshot(121000)!
    expect(stats).toMatchObject({ gained: 18_000, average: 540_000 })
    expect(stats.chart?.recent).toMatchObject({ value: 720_000, status: 'ready', windowMs: 60_000 })
    expect(stats.view.realtime).toMatchObject({ etaRate: 720_000, etaRateSource: 'realtime', etaMs: 2_410_000 })
    expect(stats.view.average.etaMs).toBeCloseTo(3_213_333.333)
    const journey = session.takeJourneyUpdate()!
    expect(deriveJourneyRatePoints(journey.points, undefined, undefined, journey.version).at(-1)?.value).toBe(540_000)
    expect(recentEfficiency(session.snapshot(140000)?.chart?.recent, stats.average).value).toBeNull()
  })
  it('升级后累计上一级剩余经验和新等级经验', () => {
    const session = new MapleSession()
    start(session, 1000, 999_000)
    for (let second = 2; second <= 6; second++) session.observe(reading(second * 1000, 1000, 46))
    expect(session.snapshot(6000)).toMatchObject({ levels: 1, gained: 2000 })
  })
  it('旅程只发布变更，暂停事件与新会话不会沿用旧视图', () => {
    const session = new MapleSession()
    expect(session.takeJourneyUpdate()).toBeNull()
    expect(session.takeJourneyUpdate()).toBeUndefined()
    start(session, 1000)
    const first = session.takeJourneyUpdate()
    expect(first?.sessionId).toBeTruthy()
    expect(session.takeJourneyUpdate()).toBeUndefined()
    session.control('pause', 2000)
    expect(session.takeJourneyUpdate()?.events.at(-1)?.type).toBe('pause')
    session.control('end', 2000); start(session, 3000)
    expect(session.takeJourneyUpdate()?.sessionId).not.toBe(first?.sessionId)
  })
  it('获得经验仅按确认端点计算，同一源帧不会重复入账', () => {
    const session = new MapleSession()
    start(session, 2000)
    session.observe(reading(3000, 501_000))
    session.observe(reading(4000, 501_000))
    expect(session.snapshot(4000)?.gained).toBe(1000)
    session.observe(reading(4000, 501_000))
    expect(session.snapshot(4000)?.gained).toBe(1000)
    expect(session.snapshot(4000)?.elapsed).toBe(2000)
  })
  it('暂停期间经验不计入，恢复时建立新的统计段', () => {
    const session = new MapleSession()
    start(session, 2000)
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
    start(session, 1000)
    session.observe(reading(2000, 501000)); session.observe(reading(3000, 501000))
    session.interrupt(3000)
    expect(session.snapshot(9000)?.elapsed).toBe(2000)
    session.observe(reading(10000, 520000)); session.observe(reading(11000, 520000))
    expect(session.snapshot(11000)?.elapsed).toBe(3000)
    session.observe(reading(12000, 520000))
    expect(session.snapshot(12000)?.gained).toBe(1000)
    session.interrupt(12000); session.control('pause', 12000); session.control('end', 13000)
    expect(session.snapshot(14000)?.elapsed).toBe(4000)
  })
  it('结束后的统计冻结，新记录独立计数', () => {
    const session = new MapleSession()
    start(session, 2000)
    session.observe(reading(3000, 501_000)); session.observe(reading(4000, 501_000)); session.control('end', 4000)
    session.observe(reading(5000, 502_000)); session.observe(reading(6000, 502_000))
    expect(session.snapshot(6000)?.gained).toBe(1000)
    expect(session.snapshot(6000)?.elapsed).toBe(2000)
    start(session, 6000, 502_000)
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
