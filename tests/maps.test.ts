import { describe, expect, it } from 'vitest'
import { matchingMaps, mapDetailSchema, mapSchema } from '../src/services/maps'
const map = { id: 100, name: '北部森林训练场Ⅲ', street: '密林', image: '/catalog/maps/100.png', town: false, npcCount: 0, spawnCount: 10, minLevel: 20, maxLevel: 25, monsters: [] }
describe('同源地图目录', () => {
  it('统一罗马数字，但不把不同编号或相似地名误配为同一地图', () => {
    expect(matchingMaps([map], '北部森林训练场 III')).toEqual([map])
    expect(matchingMaps([map], '北部森林训练场Ⅱ')).toEqual([])
    expect(matchingMaps([map, { ...map, id: 200 }], map.name)).toHaveLength(2)
  })
  it('拒绝外部图像和无效怪物、掉落结构', () => {
    expect(mapSchema.safeParse({ ...map, image: '//example.com/map.png' }).success).toBe(false)
    expect(mapDetailSchema.safeParse({ version: 1, mapId: 100, monsters: [], drops: [{ id: 1, name: '装备' }] }).success).toBe(false)
  })
})
