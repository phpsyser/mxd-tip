import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

const assets = {
  'models/detection.tar': 'ff6ab415b0a6e0c488550f2fb5d5046f1719848df220b2dc21b56402a65bc05d',
  'models/recognition.tar': 'd267ab077a44a0eedb1ea8f8c542d263f211de8e9d7a029bf9fcfff7e5a88fb1',
  'runtime/ort-wasm-simd-threaded.jsep.mjs': '3d68fa7af88c48894d4b0c8629de12018ab73b77519bc0b05dc8d908ad82749f',
  'runtime/ort-wasm-simd-threaded.jsep.wasm': 'db816fadbab47a755170c08f933961e231412ac17f5981f9a62e519708a44dea',
}
for (const [file, expected] of Object.entries(assets)) {
  const data = await readFile(new URL(`../public/${file}`, import.meta.url))
  const actual = createHash('sha256').update(data).digest('hex')
  if (actual !== expected) throw new Error(`Asset integrity mismatch: ${file}\nExpected ${expected}\nReceived ${actual}`)
  console.log(`Verified ${file}`)
}
