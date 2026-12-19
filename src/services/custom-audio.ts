import { openDB } from 'idb'
import { audioContext } from './notifications'

export const audioAccept = '.mp3,.wav,.m4a,.ogg,.webm'
export type AudioClip = { id: string; name: string; size: number; duration: number; blob: Blob }
export type AudioInfo = Omit<AudioClip, 'blob'>
let database: ReturnType<typeof openDB> | undefined
const db = () => database ??= openDB('fjweb-audio', 1, { upgrade(database) { database.createObjectStore('clips', { keyPath: 'id' }) } })
const decoded = new Map<string, AudioBuffer>()
function cache(id: string, buffer: AudioBuffer) {
  decoded.delete(id); decoded.set(id, buffer)
  if (decoded.size > 4) decoded.delete(decoded.keys().next().value!)
}
export async function listAudio(): Promise<AudioInfo[]> {
  const clips: AudioClip[] = await (await db()).getAll('clips')
  return clips.map(({ id, name, size, duration }) => ({ id, name, size, duration }))
}
export async function importAudio(file: File, signal?: AbortSignal): Promise<AudioInfo> {
  signal?.throwIfAborted()
  if (!file.size || file.size > 2 * 1024 * 1024) throw new Error('音频文件需大于 0 字节且不超过 2 MB')
  if (!/\.(mp3|wav|m4a|ogg|webm)$/i.test(file.name)) throw new Error('请选择 MP3、WAV、M4A、OGG 或 WebM 音频')
  const data = await file.arrayBuffer(), buffer = await audioContext().decodeAudioData(data.slice(0))
  if (buffer.duration <= 0 || buffer.duration > 10) throw new Error('音频长度不能超过 10 秒')
  const id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map(value => value.toString(16).padStart(2, '0')).join('')
  signal?.throwIfAborted()
  const database = await db(), transaction = database.transaction('clips', 'readwrite')
  const clips: AudioClip[] = await transaction.store.getAll()
  if (!clips.some(clip => clip.id === id) && clips.reduce((sum, clip) => sum + clip.size, 0) + file.size > 20 * 1024 * 1024) {
    await transaction.done
    throw new Error('音频库总容量不能超过 20 MB，请先删除不再使用的音频')
  }
  const clip = { id, name: file.name.slice(0, 160), size: file.size, duration: buffer.duration, blob: file }
  await transaction.store.put(clip); await transaction.done; cache(id, buffer)
  return { id, name: clip.name, size: clip.size, duration: clip.duration }
}
export async function decodeAudio(id: string): Promise<AudioBuffer> {
  const saved = decoded.get(id)
  if (saved) { cache(id, saved); return saved }
  const clip: AudioClip | undefined = await (await db()).get('clips', id)
  if (!clip) throw new Error('自定义音频已不存在，请重新选择')
  const buffer = await audioContext().decodeAudioData(await clip.blob.arrayBuffer())
  cache(id, buffer); return buffer
}
export async function deleteAudio(id: string) { await (await db()).delete('clips', id); decoded.delete(id) }
export function releaseAudioCache() { decoded.clear() }
