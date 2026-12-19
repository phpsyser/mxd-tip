import { copyFile, mkdir, readFile } from 'node:fs/promises'
await mkdir(new URL('../public/runtime/', import.meta.url), { recursive: true })
for (const name of ['ort-wasm-simd-threaded.jsep.wasm', 'ort-wasm-simd-threaded.jsep.mjs']) {
  const source = new URL(`../node_modules/onnxruntime-web/dist/${name}`, import.meta.url)
  const target = new URL(`../public/runtime/${name}`, import.meta.url)
  const original = await readFile(source)
  const current = await readFile(target).catch(error => { if (error.code === 'ENOENT') return null; throw error })
  if (!current?.equals(original)) await copyFile(source, target)
}
