import { describe, expect, it } from 'vitest'
import { BuffReminderRules, ManualBuffTimers } from '../src/vision/maple-buff-rules.js'

const definition = { id: 'buff', name: '魔法盾', order: 0, enabled: true, reminders: { threshold: 10, nearing: true, missing: true, missingDelaySeconds: 2, speech: true }, manualTimer: { enabled: true, seconds: 120 } }
const observation = (now: number, presence = 'present', cycle = 1, seconds: number | null = 9) => ({ id: 'buff', presence, cycle, capturedAt: now, validUntil: now + 1500, seconds, upperSeconds: seconds, numberValidUntil: now + 1500 })

describe('原版 BUFF 提醒规则', () => {
  it('即将结束每周期一次，刷新周期后重新提醒', () => {
    const rules = new BuffReminderRules()
    expect(rules.evaluate([observation(1000)], [definition], undefined, 1000)).toMatchObject([{ kind: 'nearing', speech: true }])
    expect(rules.evaluate([observation(1500)], [definition], undefined, 1500)).toEqual([])
    expect(rules.evaluate([observation(2000, 'present', 2)], [definition], undefined, 2000)).toHaveLength(1)
  })
  it('图标从未出现时不触发消失提醒；已见图标必须持续消失满延迟', () => {
    const rules = new BuffReminderRules()
    expect(rules.evaluate([observation(1000, 'missing')], [definition], undefined, 1000)).toEqual([])
    rules.evaluate([observation(2000, 'present', 1, 30)], [definition], undefined, 2000)
    for (const now of [2500, 3000, 3500, 4000]) expect(rules.evaluate([observation(now, 'missing')], [definition], undefined, now)).toEqual([])
    expect(rules.evaluate([observation(4500, 'missing')], [definition], undefined, 4500)).toMatchObject([{ kind: 'missing' }])
    expect(rules.evaluate([observation(5000, 'missing')], [definition], undefined, 5000)).toEqual([])
  })
  it('中断采样不会把过期证据算作持续消失，未确认续时不发临期提醒', () => {
    const rules = new BuffReminderRules()
    rules.evaluate([observation(1000, 'present', 1, 30)], [definition], undefined, 1000)
    rules.evaluate([observation(1500, 'missing')], [definition], undefined, 1500)
    expect(rules.evaluate([observation(5000, 'missing')], [definition], undefined, 5000)).toEqual([])
    expect(rules.evaluate([{ ...observation(5500), timeReason: 'renewal-confirming' }], [definition], undefined, 5500)).toEqual([])
    expect(rules.evaluate([observation(6000)], [{ ...definition, enabled: false }], undefined, 6000)).toEqual([])
  })
  it('手动周期只由可信游戏倒计时启动，并按设置延续周期', () => {
    const timers = new ManualBuffTimers(undefined)
    expect(timers.apply([definition], [], 1000)).toEqual([])
    const accepted = { ...observation(2000, 'present', 1, 20), numberEvidenceAt: 2000, estimatedEndAt: 22000 }
    expect(timers.apply([definition], [accepted], 2000)[0]).toMatchObject({ timerSource: 'manual', seconds: 20 })
    expect(timers.apply([definition], [], 23000)[0]).toMatchObject({ timerSource: 'manual', seconds: 119 })
    expect(timers.apply([{ ...definition, enabled: false }], [], 24000)).toEqual([])
  })
})
