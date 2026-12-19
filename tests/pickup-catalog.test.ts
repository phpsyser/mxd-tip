import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Real public item names/prices, with small explicit map tables for each case.
const items = JSON.parse(await readFile('public/catalog/pickup-items.json', 'utf8'))
let routes: Record<string, unknown>
beforeEach(() => {
  vi.resetModules()
  routes = {
    '/catalog/pickup-items.json': items,
    '/catalog/map-names.json': { version: 1, items: [{ id: 1, name: '训练场Ⅲ' }, { id: 2, name: '同名地图' }, { id: 3, name: '同名地图' }] },
    '/catalog/map-drops/1.json': { version: 1, mapId: 1, complete: true, ids: [4000020] },
  }
  vi.stubGlobal('fetch', vi.fn(async (path: string) => path in routes ? Response.json(routes[path]) : new Response('', { status: 404 })))
})
afterEach(() => vi.unstubAllGlobals())

describe('原版拾取目录匹配与本站静态传输', () => {
  it('真实野猪尖牙精确匹配与 NPC 估值，多个查询只读取一次目录', async () => {
    const { pickupCatalog } = await import('../src/services/maple-pickup-catalog.js')
    const catalog = pickupCatalog('mxdc')
    const [first, second] = await Promise.all([catalog.lookup('野猪尖牙', null), catalog.lookup('火野猪尖牙', null)])
    expect(first).toMatchObject({ name: '野猪尖牙', exact: true, status: 'matched', item: { id: 4000020, sellPrice: 17 } })
    expect(second).toMatchObject({ name: '火野猪尖牙', item: { id: 4000024, sellPrice: 25 } })
    expect(vi.mocked(fetch).mock.calls.filter(([path]) => path === '/catalog/pickup-items.json')).toHaveLength(1)
  })
  it('真实同名道具保留歧义，不选择一个编号冒充确认', async () => {
    const { pickupCatalog } = await import('../src/services/maple-pickup-catalog.js')
    const byName = new Map<string, number[]>()
    for (const item of items.items) byName.set(item.name, [...byName.get(item.name) ?? [], item.id])
    const [name, ids] = [...byName].find(([, ids]) => ids.length > 1)!
    const result = await pickupCatalog('mxdc').lookup(name, null)
    expect(result.status).toBe('ambiguous')
    expect(result.candidateIds?.sort((a, b) => a - b)).toEqual(ids.sort((a, b) => a - b))
    expect(result.item).toBeUndefined()
  })
  it('完整地图掉落可确认物品，同名地图不能自动选择', async () => {
    const { pickupCatalog } = await import('../src/services/maple-pickup-catalog.js')
    const catalog = pickupCatalog('mxdc')
    expect(await catalog.lookup('野猪尖牙', '训练场 III')).toMatchObject({ status: 'map-confirmed', item: { id: 4000020 } })
    expect(await catalog.mapItems!('同名地图')).toEqual([])
    expect(vi.mocked(fetch).mock.calls.some(([path]) => String(path).includes('/map-drops/2'))).toBe(false)
  })
  it('未知名称不造记录，缺失掉落数据保留明确错误', async () => {
    const { pickupCatalog } = await import('../src/services/maple-pickup-catalog.js')
    const catalog = pickupCatalog('mxdc')
    expect(await catalog.lookup('完全不存在的测试道具名', null)).toMatchObject({ name: null, status: 'not-found' })
    delete routes['/catalog/map-drops/1.json']
    const result = await catalog.lookup('野猪尖牙', '训练场Ⅲ')
    expect(result).toMatchObject({ status: 'matched', failure: { stage: 'map-drops', reason: 'http', httpStatus: 404 } })
  })
  it('损坏的目录不能作为完整查询确认识别', async () => {
    routes['/catalog/pickup-items.json'] = { version: 1, items: [{ id: 1, name: '野猪尖牙' }] }
    const { pickupCatalog } = await import('../src/services/maple-pickup-catalog.js')
    expect(await pickupCatalog('mxdc').lookup('野猪尖牙', null)).toMatchObject({ name: null, status: 'lookup-failed', failure: { stage: 'item-search', reason: 'invalid-data' } })
  })
  it('来源缺失道具时不使用不完整地图表推断唯一候选', async () => {
    routes['/catalog/map-drops/1.json'] = { version: 1, mapId: 1, complete: false, ids: [4000020] }
    const { pickupCatalog } = await import('../src/services/maple-pickup-catalog.js')
    expect(await pickupCatalog('mxdc').lookup('野猪尖牙', '训练场Ⅲ')).toMatchObject({ status: 'matched', failure: { stage: 'map-drops', reason: 'incomplete-page' } })
  })
})
