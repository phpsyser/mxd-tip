import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
const directory = new URL('../.reference/', import.meta.url)
const modules = ['index-DPkLeByL', 'remote-D7aflnhq', 'experience-readout-BwMKnzov', 'capture-consumers-C6-AhGYt', 'roman-numerals-FApvp8tI', 'LiveView-DiAl7r84', 'DashboardPanel-D_1wk4Es', 'LocalRuntime-hPxUP_I4', 'buffs-D3UFIdv0']
for (const module of modules) {
  const response = await fetch(`https://fj.need.run/assets/${module}.js.map`)
  if (!response.ok) throw new Error(`${module}: ${response.status}`)
  const map = await response.json()
  await writeFile(new URL(`${module}.js.map`, directory), JSON.stringify(map))
  let count = 0
  for (let index = 0; index < map.sources.length; index++) {
    const source = map.sources[index]
    if (!source.startsWith('../../src/') || !map.sourcesContent?.[index]) continue
    const file = new URL(`source/${source.slice(10)}`, directory)
    await mkdir(path.dirname(file.pathname.replace(/^\/([A-Za-z]:)/, '$1')), { recursive: true })
    await writeFile(file, map.sourcesContent[index]); count++
  }
  console.log(module, count)
}
const sdkMap = JSON.parse(await readFile(new URL('sdk.js.map', directory), 'utf8'))
await writeFile(new URL('paddleocr-patched.mjs', directory), sdkMap.sourcesContent.at(-1))
