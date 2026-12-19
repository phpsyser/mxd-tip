import { readFile, writeFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'

const root = new URL('../', import.meta.url)
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const originals = JSON.parse(await readFile(new URL('.reference/module-list.json', root), 'utf8'))
const files = []
for (const source of originals) {
  const target = `src/vendor/maple/${source.replace(/\.ts$/, '.js')}`
  files.push({ target, sha256: hash(await readFile(new URL(target, root))), source, sourceSha256: hash(await readFile(new URL(`.reference/source/${source}`, root))) })
}
for (const relative of ['src/vendor/paddleocr/index.mjs', 'src/vendor/maple/services/ocr-engine.js', 'src/vision/ocr.worker.js', 'src/vision/worker.ts', 'src/vision/maple-engine.js', 'src/services/buff-playback.ts', 'src/vendor/maple/services/performance-diagnostics.js', 'src/vendor/maple/services/ocr-resource-manifest.js', 'src/vendor/maple/services/debug-capture.js', 'src/vendor/maple/presets/mxdc/layout-worker-client.js', 'public/models/detection.tar', 'public/models/recognition.tar', 'public/templates/lie-detector.png']) {
  files.push({ target: relative, sha256: hash(await readFile(new URL(relative, root))), hostAdapter: relative.startsWith('src/') })
}
for (const [target, source] of [['src/services/maple-pickup-catalog.js', 'services/pickup-catalog.ts'], ['src/services/pickup-data.ts', 'services/pickup-catalog.ts'], ['src/services/catalog.ts', 'buffs/images.ts'], ['src/vision/maple-consumables.js', 'consumables/monitor.ts'], ['src/vision/maple-pickups.js', 'pickups/monitor.ts'], ['src/vision/maple-extras.js', 'buffs/monitor.ts'], ['src/vision/maple-chat-monitor.js', 'chat/monitor.ts'], ['src/vision/maple-journey.js', 'components/LevelingJourney.vue']]) {
  files.push({ target, source, hostAdapter: true, sha256: hash(await readFile(new URL(target, root))), sourceSha256: hash(await readFile(new URL(`.reference/source/${source}`, root))) })
}
files.push({ target: 'src/vision/maple-buff-rules.js', sha256: hash(await readFile(new URL('src/vision/maple-buff-rules.js', root))), sources: await Promise.all(['buffs/types.ts', 'buffs/reminders.ts', 'buffs/manual-timer.ts'].map(async source => ({ source, sha256: hash(await readFile(new URL(`.reference/source/${source}`, root))) }))) })
files.push({ target: 'src/services/maple-buff-speech.js', sha256: hash(await readFile(new URL('src/services/maple-buff-speech.js', root))), sources: await Promise.all(['buffs/types.ts', 'buffs/reminders.ts', 'buffs/system-voices.ts', 'buffs/speech-text.ts', 'i18n/buffs.ts'].map(async source => ({ source, sha256: hash(await readFile(new URL(`.reference/source/${source}`, root))) }))) })
files.push({ target: 'src/components/MapCard.original.css', sha256: hash(await readFile(new URL('src/components/MapCard.original.css', root))), source: 'https://fj.need.run/assets/DashboardPanel-BM4D2-PJ.css', sourceSha256: hash(await readFile(new URL('.reference/styles/267b05e6fa2ef800.css', root))) })
files.push({ target: 'src/components/MapDossier.original.css', sha256: hash(await readFile(new URL('src/components/MapDossier.original.css', root))), source: 'https://fj.need.run/assets/rank-CR3ImnGG.css', sourceSha256: hash(await readFile(new URL('.reference/styles/127a748d6278f0c9.css', root))) })
files.push({ target: 'src/components/ConsumableStrip.original.css', sha256: hash(await readFile(new URL('src/components/ConsumableStrip.original.css', root))), source: 'components/ConsumablePanel.vue', sourceSha256: hash(await readFile(new URL('.reference/source/components/ConsumablePanel.vue', root))) })
files.push({ target: 'src/domain/maple-loot.js', sha256: hash(await readFile(new URL('src/domain/maple-loot.js', root))), source: 'ui/session-items.ts', sourceSha256: hash(await readFile(new URL('.reference/source/ui/session-items.ts', root))) })
files.push({ target: 'src/components/PickupCard.original.css', sha256: hash(await readFile(new URL('src/components/PickupCard.original.css', root))), sources: await Promise.all(['.reference/source/components/PickupStats.vue', '.reference/source/components/LootTable.vue', '.reference/styles/255e5520a65af2cf.css'].map(async file => ({ source: file, sha256: hash(await readFile(new URL(file, root))) }))) })
for (const [target, source] of [['public/images/chat-megaphone.png', 'https://fj.need.run/stream-assets/chat-megaphone.png'], ['public/images/map.png', 'https://maplestory.io/api/GMS/214/item/2030000/icon']]) {
  files.push({ target, source, sha256: hash(await readFile(new URL(target, root))) })
}
const sourceMaps = []
for (const file of await readdir(new URL('.reference/', root))) if (file.endsWith('.map')) {
  sourceMaps.push({ file, sha256: hash(await readFile(new URL(`.reference/${file}`, root))) })
}
await writeFile(new URL('docs/recognition-provenance.json', root), JSON.stringify({
  generatedAt: new Date().toISOString(),
  originalSite: 'https://fj.need.run/', preset: 'mxdc', presetVersion: 14,
  alertSource: 'H:/nono/mxd-automation/src/perception/screen_alerts.py',
  sdkOriginalSha256: hash(await readFile(new URL('.reference/paddleocr-patched.mjs', root))),
  sourceMaps, files,
}, null, 2) + '\n')
console.log(`Wrote integrity records for ${files.length} resources.`)
