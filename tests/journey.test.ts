import { describe, expect, it } from 'vitest'
import { buildChartModel } from '../src/vision/maple-journey.js'
import { constrainJourneyRange } from '../src/vendor/maple/ui/journey-chart-navigation.js'
import { journeyIntervals } from '../src/vendor/maple/ui/journey-chart-presentation.js'
import type { Journey, JourneyPoint } from '../src/domain/journey'
const point = (at: number, continuity: JourneyPoint['continuity'] = 'contiguous'): JourneyPoint => ({ capturedAt: at, activeDurationMs: at, expGained: at, expAbsolute: at, expRatio: .5, level: 45, mapName: '地图', approximate: false, continuity, anchor: false })
const journey = (points: JourneyPoint[]): Journey => ({ sessionId: 'test', version: 3, startedAt: 0, updatedAt: points.at(-1)!.capturedAt, bucketSizeMs: 10000, points, events: [] })
describe('全程升级趋势原版数据契约', () => {
  it('断点插入空值，重复时间仍保持 uPlot 所需严格递增顺序', () => {
    const points = [point(1000, 'baseline'), point(1000, 'discontinuous'), point(2000)]
    const chart = buildChartModel(points, points.map(source => ({ source, value: 10, approximate: false })), journey(points), 2000, false, 3000)
    expect(chart.entries.filter(entry => entry.value === null)).toHaveLength(1)
    expect(chart.data[0].every((x, i, values) => i === 0 || x > values[i - 1])).toBe(true)
  })
  it('待确认的经验不延长尾线；暂停和恢复间保留缺口', () => {
    const points = [point(1000), point(2000)]
    const value = { ...journey(points), pendingExpSince: 2000 }
    const rates = points.map(source => ({ source, value: 10, approximate: false }))
    expect(buildChartModel(points, rates, value, 5000, true, 5000).entries.some(entry => entry.tail)).toBe(false)
    const intervals = journeyIntervals(points, rates, [{ type: 'pause', capturedAt: 2500 }, { type: 'resume', capturedAt: 4000 }], 5000)
    expect(intervals.gaps).toEqual([{ from: 2500, to: 4000, label: null }])
    expect(constrainJourneyRange({ min: 1000, max: 1100 }, { min: 0, max: 300 })).toEqual({ min: 200, max: 300 })
  })
})
