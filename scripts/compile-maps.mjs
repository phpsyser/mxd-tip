import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { PNG } from 'pngjs'
import { Window } from 'happy-dom'

const root = new URL('../', import.meta.url)
const cache = new URL('.reference/booklet/api/', root)
const maps = JSON.parse(await readFile(new URL('maps-source.json', cache)))
const items = new Map(JSON.parse(await readFile(new URL('items-source.json', cache))).map(item => [item.itemid, item]))
const mobs = new Map()
const images = new Map()
const image = (source, target) => {
  if (!source) return null
  if (!source.startsWith('/dbsource/') || source.includes('..')) throw Error(`Invalid image: ${source}`)
  const url = new URL(source, 'https://mxdc.dvg.cn').href
  if (images.has(target) && images.get(target).url !== url) throw Error(`Conflicting image: ${target}`)
  images.set(target, { url, target })
  return target
}
const mapRows = maps.map(map => ({
  id: map.mapid, name: map.mapName, street: map.streetName,
  image: image(map.icon, `/catalog/icons/maps/${map.mapid}.png`),
  town: map.town, npcCount: map.npcCount, spawnCount: map.mobCount,
  minLevel: map.minMobLevel, maxLevel: map.maxMobLevel,
  monsters: map.mobs.map(mob => {
    mobs.set(mob.id, mob)
    return { ...mob, icon: image(mob.icon, `/catalog/icons/monsters/${mob.id}.png`) }
  }),
}))
await writeFile(new URL('maps-images.json', cache), JSON.stringify([...images.values()], null, 2))
if (process.argv.includes('--prepare')) {
  console.log(`Prepared ${images.size} map/monster images, ${mobs.size} monster details`)
  process.exit(0)
}

const text = node => node?.textContent.replace(/\s+/g, ' ').trim() ?? ''
const integer = value => {
  if (!/^\d[\d,]*$/.test(value)) throw Error(`Invalid integer: ${value}`)
  const parsed = Number(value.replaceAll(',', ''))
  if (!Number.isSafeInteger(parsed)) throw Error(`Unsafe integer: ${value}`)
  return parsed
}
const parsedMobs = new Map(), pages = []
const cachedOnly = process.argv.includes('--check-cached')
const cached = new Set(await readdir(new URL('monsters/', cache)))
for (const [id, mob] of mobs) {
  if (cachedOnly && !cached.has(`${id}.html`)) continue
  const bytes = await readFile(new URL(`monsters/${id}.html`, cache))
  const window = new Window()
  const template = window.document.createElement('template')
  template.innerHTML = bytes.toString()
  const html = template.content
  const identity = html.querySelector('.booklet-mob-profile-icon')
  if (identity?.getAttribute('data-ui-item-tip-id') !== String(id)) throw Error(`Monster page mismatch: ${id}`)
  const stats = [...html.querySelectorAll('#mob-section-stats .booklet-mob-base-stat')].map(node => [text(node.children[0]), text(node.children[1])])
  const values = Object.fromEntries(stats)
  if (integer(values['等级']) !== mob.level) throw Error(`Monster level mismatch: ${id}`)
  const totalText = text(html.querySelector('.booklet-mob-drop-total'))
  if (!/^\d+ 件$/.test(totalText) && (totalText || html.querySelector('#mob-section-drops'))) throw Error(`Missing drop count: ${id}`)
  const dropRows = [...html.querySelectorAll('#mob-section-drops .booklet-mob-drop-item')].map(node => {
    const nameNode = node.querySelector('.booklet-mob-drop-name')
    const itemId = integer(nameNode?.getAttribute('data-ui-item-tip-id') ?? '')
    const item = items.get(itemId)
    const confirmed = ![...nameNode.querySelectorAll('em')].some(label => text(label) === '待确认')
    const name = [...nameNode.childNodes].filter(child => child.nodeType === 3).map(child => child.textContent).join('').trim()
    if (item && item.name !== name) throw Error(`Drop name mismatch: ${id}/${itemId}: ${name} / ${item.name}`)
    const rate = text(node.querySelector('.booklet-mob-drop-rate'))
    if (rate && !/^\d+(?:\.\d+)?%$/.test(rate)) throw Error(`Invalid drop rate: ${id}/${itemId}: ${rate}`)
    return { id: itemId, name, dropRate: rate ? Number(rate.slice(0, -1)) : null, confirmed,
      category: node.closest('.booklet-mob-drop-group').classList.contains('is-equip') ? 'equipment' : Math.floor(itemId / 10_000) === 204 ? 'scroll' : null }
  })
  if (dropRows.length !== (totalText ? integer(totalText.split(' ')[0]) : 0)) throw Error(`Incomplete drops: ${id}`)
  // Remove only byte-equivalent records. Different published rates remain
  // separate source records instead of choosing an unsupported probability.
  const unique = new Map(dropRows.map(drop => [JSON.stringify(drop), drop]))
  const drops = [...unique.values()]
  const exp = values.EXP === '-' ? undefined : integer(values.EXP)
  parsedMobs.set(id, { ...(exp === undefined ? {} : { exp }), tooltip: { title: mob.name, lines: stats.map(([label, value]) => `${label} ${value}`) }, drops })
  pages.push({ id, url: `https://mxdc.dvg.cn/mob_info.php?id=${id}`, sha256: createHash('sha256').update(bytes).digest('hex'), drops: drops.length, duplicateRows: dropRows.length - drops.length })
  await window.happyDOM.close()
  if (pages.length % 100 === 0) console.log(`Validated ${pages.length} monster pages`)
}
if (cachedOnly) {
  console.log(`Validated ${pages.length}/${mobs.size} downloaded monster pages`)
  process.exit(0)
}

const resources = []
for (const entry of images.values()) {
  const bytes = await readFile(new URL(`public${entry.target}`, root))
  const decoded = PNG.sync.read(bytes)
  if (!decoded.width || !decoded.height) throw Error(`Empty image: ${entry.target}`)
  resources.push({ ...entry, width: decoded.width, height: decoded.height, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') })
}
await mkdir(new URL('public/catalog/maps/', root), { recursive: true })
await mkdir(new URL('public/catalog/map-drops/', root), { recursive: true })
const incompleteMaps = []
for (const map of mapRows) {
  const monsters = map.monsters.map(mob => { const { exp, tooltip } = parsedMobs.get(mob.id); return { ...mob, exp, tooltip } })
  const drops = new Map(), allDrops = new Map(), missingIds = new Set()
  for (const mob of monsters) for (const drop of parsedMobs.get(mob.id).drops) {
    const item = items.get(drop.id)
    // Unconfirmed legacy drops remain visible as such; they cannot confirm OCR.
    if (drop.confirmed) {
      if (item) allDrops.set(item.itemid, item.itemid)
      else missingIds.add(drop.id)
    }
    if (!drop.category) continue
    let entry = drops.get(drop.id)
    if (!entry) {
      entry = { id: drop.id, name: drop.name, category: drop.category,
        icon: item?.icon ? `/catalog/icons/items/${drop.id}.png` : null,
        sellPrice: item && !item.not_sale ? item.price : null, sources: [],
        tooltip: { title: drop.name, lines: item ? [item.category_label, ...(item.level ? [`要求等级 ${item.level}`] : []), ...item.main_stats.map(stat => typeof stat === 'string' ? stat : `${stat.label} ${stat.value}`), ...(item.not_sale ? [] : [`出售价格 ${item.price}`]), ...(item.desc === '暂无描述' ? [] : [item.desc])] : ['来源目录未收录此道具'] } }
      drops.set(drop.id, entry)
    }
    entry.sources.push({ monsterId: mob.id, monsterName: mob.name, dropRate: drop.dropRate, confirmed: drop.confirmed })
    entry.tooltip.lines.push(`${mob.name}${drop.dropRate === null ? '' : ` ${drop.dropRate}%`}${drop.confirmed ? '' : ' · 待确认'}`)
  }
  await writeFile(new URL(`public/catalog/maps/${map.id}.json`, root), JSON.stringify({ version: 1, mapId: map.id, monsters, drops: [...drops.values()] }))
  await writeFile(new URL(`public/catalog/map-drops/${map.id}.json`, root), JSON.stringify({ version: 1, mapId: map.id, complete: missingIds.size === 0, ids: [...allDrops.keys()], ...(missingIds.size ? { missingIds: [...missingIds] } : {}) }))
  if (missingIds.size) incompleteMaps.push({ id: map.id, missingIds: [...missingIds] })
}
await writeFile(new URL('public/catalog/maps.json', root), JSON.stringify({ version: 1, items: mapRows }))
await writeFile(new URL('public/catalog/map-names.json', root), JSON.stringify({ version: 1, items: mapRows.map(map => ({ id: map.id, name: map.name })) }))
await writeFile(new URL('docs/validation/catalog-maps-assets.json', root), JSON.stringify({ generatedAt: new Date().toISOString(), maps: maps.length, monsters: mobs.size, missingMapImages: mapRows.filter(map => !map.image).length, incompleteMaps, pages, resources }, null, 2))
console.log(`Compiled ${maps.length} maps and ${mobs.size} complete monster drop tables`)
