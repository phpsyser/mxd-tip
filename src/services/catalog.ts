import { z } from 'zod'
import { assetUrl } from './assets'

const entry = z.object({
  key: z.string().min(1), id: z.string().min(1), name: z.string().min(1),
  icon: z.string().startsWith('/catalog/icons/').nullable(),
  category: z.string(), description: z.string(),
  jobId: z.string().optional(), jobName: z.string().optional(),
})
const schema = z.object({ version: z.literal(1), items: z.array(entry) })
export type CatalogEntry = z.infer<typeof entry>
export type CatalogKind = 'skills' | 'items'
const catalogs = new Map<CatalogKind, Promise<CatalogEntry[]>>()

// Catalog files and icons are same-origin deployment assets.
export function loadCatalog(kind: CatalogKind): Promise<CatalogEntry[]> {
  const saved = catalogs.get(kind)
  if (saved) return saved
  const loading = fetch(assetUrl(`/catalog/${kind}.json`)).then(async response => {
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error('在线图标暂不可用')
    const catalog = schema.safeParse(await response.json())
    if (!catalog.success) throw new Error('图标目录格式不正确')
    return catalog.data.items.map(item => ({ ...item, icon: item.icon ? assetUrl(item.icon) : null }))
  }).catch(error => { catalogs.delete(kind); throw error })
  catalogs.set(kind, loading)
  return loading
}

export async function imageDataUrl(blob: Blob): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(blob.type)) throw new Error('请选择 PNG、JPEG 或 WebP 图片')
  if (!blob.size || blob.size > 10 * 1024 * 1024) throw new Error('图片大小必须在 1 字节至 10 MB 之间')
  const bitmap = await createImageBitmap(blob)
  try {
    if (bitmap.width < 4 || bitmap.height < 4) throw new Error('图标宽高不能小于 4 像素')
    // Same aspect-preserving normalization as the original buffs/images.ts.
    const ratio = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
    const context = canvas.getContext('2d')!
    context.drawImage(bitmap, 0, 0, bitmap.width, bitmap.height, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  }
  finally { bitmap.close() }
}
