export const number = (n: number | null | undefined) => n == null ? '—' : Math.round(n).toLocaleString('zh-CN')
export const duration = (ms: number) => {
  const seconds = Math.floor(ms / 1000)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
}
