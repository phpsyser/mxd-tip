export async function itemPixels(item, maxSize) {
  const response = await fetch(item.image)
  if (!response.ok) throw new Error(`图标读取失败：${item.name}`)
  const bitmap = await createImageBitmap(await response.blob())
  try {
    const scale = maxSize ? Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height)) : 1
    const context = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale))).getContext('2d', { willReadFrequently: true })
    context.drawImage(bitmap, 0, 0, context.canvas.width, context.canvas.height)
    return context.getImageData(0, 0, context.canvas.width, context.canvas.height)
  } finally { bitmap.close() }
}
