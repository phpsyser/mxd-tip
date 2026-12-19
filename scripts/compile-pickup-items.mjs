import { readFile, writeFile, mkdir } from 'node:fs/promises'
const root = new URL('../', import.meta.url)
const rows = JSON.parse(await readFile(new URL('.reference/booklet/api/items-source.json', root)))
const items = rows.map(item => {
  if (!Number.isSafeInteger(item.itemid) || item.itemid <= 0 || !item.name.trim() || !Number.isSafeInteger(item.price) || item.price < 0 || typeof item.not_sale !== 'boolean') throw Error(`Invalid pickup item: ${item.itemid}`)
  return { id: item.itemid, name: item.name, ...(item.name_us ? { nameEn: item.name_us } : {}), sellPrice: item.not_sale ? null : item.price, hasIcon: Boolean(item.icon) }
})
await mkdir(new URL('public/catalog/', root), { recursive: true })
await writeFile(new URL('public/catalog/pickup-items.json', root), JSON.stringify({ version: 1, items }))
await mkdir(new URL('src/generated/', root), { recursive: true })
await writeFile(new URL('src/generated/missing-item-icons.json', root), JSON.stringify(items.filter(item => !item.hasIcon).map(item => item.id)))
console.log(`Compiled ${items.length} pickup names and NPC prices`)
