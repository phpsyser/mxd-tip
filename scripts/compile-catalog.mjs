import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { PNG } from 'pngjs'

const root = new URL('../', import.meta.url)
const kind = process.argv[2]
if (!['skills', 'items'].includes(kind)) throw new Error('Choose skills or items')
const cache = new URL('.reference/booklet/api/', root)
const source = await readFile(new URL(`${kind}-source.json`, cache))
const rows = JSON.parse(source)
const images = []
const items = rows.map(row => {
  const id = String(kind === 'skills' ? row.skillID : row.itemid)
  if (!/^\d{1,12}$/.test(id) || kind === 'skills' && !/^\d{1,12}$/.test(String(row.jobID))) throw new Error('Invalid catalog identifier')
  const key = kind === 'skills' ? `${row.jobID}-${id}` : id
  const target = row.icon ? `/catalog/icons/${kind}/${key}.png` : null
  if (row.icon) {
    if (!row.icon.startsWith('/dbsource/') || row.icon.includes('..')) throw new Error(`Unexpected source image: ${row.icon}`)
    images.push({ url: new URL(row.icon, 'https://mxdc.dvg.cn').href, target })
  }
  return {
    key, id, name: kind === 'skills' ? row.skillName : row.name, icon: target,
    category: kind === 'skills' ? row.jobGroup : row.category_label,
    description: kind === 'skills' ? '' : row.desc,
    ...(kind === 'skills' ? { jobId: String(row.jobID), jobName: row.jobName } : {}),
  }
})
await writeFile(new URL(`${kind}-images.json`, cache), JSON.stringify(images, null, 2))
if (process.argv.includes('--prepare')) {
  console.log(`Prepared ${images.length} ${kind} images`)
} else {
  const resources = []
  for (const image of images) {
    const bytes = await readFile(new URL(`public${image.target}`, root))
    const decoded = PNG.sync.read(bytes)
    if (!decoded.width || !decoded.height) throw new Error(`Empty image: ${image.target}`)
    resources.push({ ...image, width: decoded.width, height: decoded.height, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') })
  }
  await mkdir(new URL('public/catalog/', root), { recursive: true })
  await writeFile(new URL(`public/catalog/${kind}.json`, root), JSON.stringify({ version: 1, items }))
  await writeFile(new URL(`docs/validation/catalog-${kind}-assets.json`, root), JSON.stringify({ origin: 'https://mxdc.dvg.cn', generatedAt: new Date().toISOString(), sourceSha256: createHash('sha256').update(source).digest('hex'), entries: items.length, missingIcons: items.filter(item => !item.icon).map(item => ({ key: item.key, id: item.id, name: item.name })), resources }, null, 2))
  console.log(`Compiled ${items.length} ${kind} and verified every PNG`)
}
