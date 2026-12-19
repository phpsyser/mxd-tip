export function parseBarkLink(link: string) {
  const invalid = () => new Error('请粘贴含设备密钥的完整 HTTPS Bark 推送链接')
  let url: URL
  try { url = new URL(link.trim()) } catch { throw invalid() }
  const key = url.pathname.split('/')[1]
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.port === '0' || /[\\\s]/.test(link.trim()) || !/^[A-Za-z0-9_-]{6,256}$/.test(key)) throw invalid()
  return { endpoint: `${url.origin}/push`, key, link: `${url.origin}/${key}` }
}

export async function pushBark(link: string, title: string, body: string, signal?: AbortSignal) {
  const { endpoint, key } = parseBarkLink(link)
  const timeout = AbortSignal.timeout(6000)
  try {
    const response = await fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device_key: key, title, body, group: 'mxd-tip' }),
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    if (response.status !== 200) throw new Error(`Bark 服务返回 HTTP ${response.status}`)
    let result: unknown
    try { result = await response.json() } catch { throw new Error('Bark 服务返回了无效响应') }
    if (!result || typeof result !== 'object' || !('code' in result) || result.code !== 200) throw new Error('Bark 服务未接受推送，请检查设备密钥及服务配置')
  } catch (error) {
    if (signal?.aborted) throw error
    if (timeout.aborted) throw new Error('Bark 请求超时（6 秒），请检查网络或服务地址')
    if (error instanceof TypeError) throw new Error('无法连接 Bark，请检查网络、HTTPS 证书及服务端跨域设置')
    throw error
  }
}
