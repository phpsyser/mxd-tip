import { z } from 'zod'
import type { CatalogFailure, PickupCatalogItem, PickupCatalogMatch } from '../vendor/maple/pickups/types'
import { mapNameKey } from './maps'
import { assetUrl } from './assets'

const rowSchema = z.object({ id: z.number().int().positive(), name: z.string().min(1), nameEn: z.string().optional(), sellPrice: z.number().int().nonnegative().nullable(), hasIcon: z.boolean() })
const itemsSchema = z.object({ version: z.literal(1), items: z.array(rowSchema) })
const namesSchema = z.object({ version: z.literal(1), items: z.array(z.object({ id: z.number().int().nonnegative(), name: z.string().min(1) })) })
const dropsSchema = z.object({ version: z.literal(1), mapId: z.number().int().nonnegative(), complete: z.boolean(), ids: z.array(z.number().int().positive()) })
type Row = z.infer<typeof rowSchema>
type Preset = PickupCatalogItem['preset']
type Search = { rows: Row[]; complete: true; pages: 1; limited: false }
const nameKey = (name: string) => name.normalize('NFKC').replace(/[’‘]/g, "'").trim().toLowerCase()
let items: Promise<{ rows: Row[]; ids: Map<number, Row>; names: string[][] }> | undefined
let maps: Promise<Map<string, number[]>> | undefined
const searches = new Map<string, Promise<Search>>()
const drops = new Map<number, Promise<Row[]>>()

class CatalogError extends Error {
  readonly failure: CatalogFailure
  constructor(failure: CatalogFailure) { super(`${failure.stage}: ${failure.reason}`); this.failure = failure }
}
export function failureOf(error: unknown, stage: CatalogFailure['stage']): CatalogFailure {
  return error instanceof CatalogError ? error.failure : { stage, reason: 'invalid-data' }
}
async function read<T>(path: string, schema: z.ZodType<T>, stage: CatalogFailure['stage']): Promise<T> {
  let response: Response
  try { response = await fetch(assetUrl(path), { signal: AbortSignal.timeout(20_000) }) }
  catch (error) { throw new CatalogError({ stage, reason: error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network' }) }
  if (!response.ok) throw new CatalogError({ stage, reason: 'http', httpStatus: response.status })
  if (!response.headers.get('content-type')?.includes('application/json')) throw new CatalogError({ stage, reason: 'invalid-data' })
  return schema.parse(await response.json())
}
function loadItems() {
  items ??= read('/catalog/pickup-items.json', itemsSchema, 'item-search').then(({ items: rows }) => {
    const ids = new Map(rows.map(row => [row.id, row]))
    if (ids.size !== rows.length) throw new CatalogError({ stage: 'item-search', reason: 'invalid-data' })
    return { rows, ids, names: rows.map(row => [row.name, ...(row.nameEn ? [row.nameEn] : [])].map(nameKey)) }
  }).catch(error => { items = undefined; throw error })
  return items
}
export function search(_preset: Preset, query: string): Promise<Search> {
  const key = nameKey(query), saved = searches.get(key)
  if (saved) return saved
  const loading = loadItems().then(({ rows, names }): Search => ({ rows: rows.filter((_, i) => names[i].some(name => name.includes(key))), complete: true, pages: 1, limited: false })).catch(error => { searches.delete(key); throw error })
  searches.set(key, loading)
  if (searches.size > 128) searches.delete(searches.keys().next().value!)
  return loading
}
export async function mapDrops(_preset: Preset, name: string): Promise<Row[]> {
  maps ??= read('/catalog/map-names.json', namesSchema, 'map-search').then(({ items }) => {
    const byName = new Map<string, number[]>()
    for (const map of items) {
      const key = mapNameKey(map.name), list = byName.get(key)
      if (list) list.push(map.id)
      else byName.set(key, [map.id])
    }
    return byName
  }).catch(error => { maps = undefined; throw error })
  const ids = (await maps).get(mapNameKey(name))
  if (ids?.length !== 1) return []
  const id = ids[0], saved = drops.get(id)
  if (saved) return saved
  const loading = Promise.all([read(`/catalog/map-drops/${id}.json`, dropsSchema, 'map-drops'), loadItems()]).then(([table, catalog]) => {
    if (table.mapId !== id) throw new CatalogError({ stage: 'map-drops', reason: 'invalid-data' })
    if (!table.complete) throw new CatalogError({ stage: 'map-drops', reason: 'incomplete-page' })
    return table.ids.map(itemId => {
      const item = catalog.ids.get(itemId)
      if (!item) throw new CatalogError({ stage: 'map-drops', reason: 'incomplete-page' })
      return item
    })
  }).catch(error => { drops.delete(id); throw error })
  drops.set(id, loading)
  if (drops.size > 16) drops.delete(drops.keys().next().value!)
  return loading
}
export function catalogItem(preset: Preset, row: Row): PickupCatalogItem {
  return { preset, id: row.id, sellPrice: row.sellPrice }
}
export function ambiguousItems(preset: Preset, name: string, rows: Row[], exact: boolean): PickupCatalogMatch {
  const candidateIds = [...new Set(rows.map(row => row.id))].sort((a, b) => a - b)
  const icon = candidateIds.find(id => rows.some(row => row.id === id && row.hasIcon))
  return { name, exact, status: 'ambiguous', candidateIds, ...(icon === undefined ? {} : { displayIcon: { preset, id: icon } }) }
}
