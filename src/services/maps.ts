import { z } from 'zod'
import { assetUrl } from './assets'

const image = z.string().startsWith('/').refine(value => !value.startsWith('//'), '图像必须由本站提供')
const integer = z.number().int().nonnegative()
const monster = z.object({ id: integer, name: z.string().min(1), level: integer, spawnCount: integer, icon: image, exp: integer.optional(), tooltip: z.object({ title: z.string(), lines: z.array(z.string()) }).optional() })
export const mapSchema = z.object({ id: integer, name: z.string().min(1), street: z.string(), image: image.nullable(), town: z.boolean(), npcCount: integer, spawnCount: integer, minLevel: integer, maxLevel: integer, monsters: z.array(monster) })
const drop = z.object({ id: integer, name: z.string().min(1), category: z.enum(['equipment', 'scroll']), icon: image.nullable(), sellPrice: integer.nullable().optional(), sources: z.array(z.object({ monsterId: integer, monsterName: z.string(), dropRate: z.number().nonnegative().nullable(), confirmed: z.boolean().optional() })).optional(), tooltip: z.object({ title: z.string(), lines: z.array(z.string()) }) })
const indexSchema = z.object({ version: z.literal(1), items: z.array(mapSchema) })
export const mapDetailSchema = z.object({ version: z.literal(1), mapId: integer, monsters: z.array(monster), drops: z.array(drop) })
export type MapInfo = z.infer<typeof mapSchema>
export type MapDetail = z.infer<typeof mapDetailSchema>
let index: Promise<MapInfo[]> | undefined
const details = new Map<number, Promise<MapDetail>>()
async function json(path: string) {
  const response = await fetch(path)
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error('地图资料暂不可用')
  return response.json()
}
export function mapNameKey(name: string) { return name.normalize('NFKC').replace(/\s+/g, '').trim() }
export function matchingMaps(maps: MapInfo[], name: string) {
  const key = mapNameKey(name)
  return maps.filter(map => mapNameKey(map.name) === key)
}
export async function findMaps(name: string) {
  index ??= json(assetUrl('/catalog/maps.json')).then(value => {
    const parsed = indexSchema.parse(value)
    return parsed.items.map(map => ({ ...map, image: map.image ? assetUrl(map.image) : null, monsters: map.monsters.map(monster => ({ ...monster, icon: assetUrl(monster.icon) })) }))
  }).catch(error => { index = undefined; throw error })
  return matchingMaps(await index, name)
}
export function loadMapDetail(id: number): Promise<MapDetail> {
  const saved = details.get(id)
  if (saved) return saved
  const loading = json(assetUrl(`/catalog/maps/${id}.json`)).then(value => {
    const detail = mapDetailSchema.parse(value)
    if (detail.mapId !== id) throw new Error('地图资料编号不匹配')
    return { ...detail, monsters: detail.monsters.map(monster => ({ ...monster, icon: assetUrl(monster.icon) })), drops: detail.drops.map(drop => ({ ...drop, icon: drop.icon ? assetUrl(drop.icon) : null })) }
  }).catch(error => { details.delete(id); throw error })
  details.set(id, loading)
  if (details.size > 16) details.delete(details.keys().next().value!)
  return loading
}
