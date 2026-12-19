import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseBarkLink, pushBark } from '../src/services/bark'

const link = 'https://bark.example.test/test-device-key'
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('Bark 链接与浏览器推送', () => {
  it('接受 App 完整示例链接和自建 HTTPS 服务，只保存设备链接', () => {
    expect(parseBarkLink(` ${link}/标题/正文?sound=alarm `)).toEqual({ endpoint: 'https://bark.example.test/push', key: 'test-device-key', link })
    expect(parseBarkLink('https://bark.example.test:8443/test-device-key/').endpoint).toBe('https://bark.example.test:8443/push')
  })
  it.each(['', 'secret', 'http://bark.example.test/test-device-key', 'https://bark.example.test/', 'https://bark.example.test/short', 'https://user:password@bark.example.test/test-device-key', 'https://bark.example.test:0/test-device-key', 'https://bark.example.test/test%2Fkey', 'https://bark.example.test/test key', 'https://bark.example.test\\test-device-key'])('拒绝无效或不安全的链接：%s', value => {
    expect(() => parseBarkLink(value)).toThrow('完整 HTTPS Bark')
  })
  it('密钥仅进入 JSON 正文，禁用凭据、重定向和 Referer，验证业务成功', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 200 })))
    vi.stubGlobal('fetch', fetch)
    await pushBark(link, '测谎提醒', '测谎来了')
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('https://bark.example.test/push')
    expect(init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' })
    expect(init.mode).not.toBe('no-cors')
    expect(JSON.parse(init.body)).toEqual({ device_key: 'test-device-key', title: '测谎提醒', body: '测谎来了', group: 'mxd-tip' })
  })
  it.each([
    [503, '{"code":200}', 'HTTP 503'],
    [200, '{"code":400,"message":"secret"}', '未接受推送'],
    [200, '{}', '未接受推送'],
    [200, 'not-json', '无效响应'],
  ])('HTTP %s / %s 不误报成功，也不显示响应中的敏感内容', async (status, body, message) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status })))
    await expect(pushBark(link, '测试', '测试')).rejects.toThrow(message)
  })
  it('跨域或网络失败给出可操作错误，不回显密钥', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('private URL')))
    await expect(pushBark(link, '测试', '测试')).rejects.toThrow('跨域设置')
  })
  it('6 秒超时取消请求；停止共享信号也可以取消', async () => {
    const timeout = new AbortController()
    const createTimeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal)
    vi.stubGlobal('fetch', vi.fn((_url, init: RequestInit) => new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason), { once: true }))))
    const pending = pushBark(link, '测试', '测试')
    const failed = expect(pending).rejects.toThrow('超时')
    timeout.abort(new DOMException('Timed out', 'TimeoutError')); await failed
    expect(createTimeout).toHaveBeenCalledWith(6000)
    createTimeout.mockReturnValue(new AbortController().signal)
    const stop = new AbortController(), stopped = pushBark(link, '测试', '测试', stop.signal)
    const cancelled = expect(stopped).rejects.toMatchObject({ name: 'AbortError' })
    stop.abort(); await cancelled
  })
})
