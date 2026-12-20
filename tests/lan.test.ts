import { afterEach, describe, expect, it, vi } from 'vitest'
import { findReceivers, pushLan } from '../src/services/lan'

const target = { ip: '192.168.1.12', stableId: '1'.repeat(32), hostName: '主控 A' }
const identity = { ...target, service: 'nono-alert', protocol: 1, capabilities: ['alerts'] }
const signal = new AbortController().signal
afterEach(() => vi.unstubAllGlobals())

describe('局域网提醒', () => {
  it('只查指定私网的身份接口，忽略其他服务与不匹配的协议', async () => {
    const found = vi.fn(), fetch = vi.fn(async (url: string) => {
      if (url === 'http://192.168.1.12:8766/v1/identity') return Response.json(identity)
      if (url.includes('.13:')) return Response.json({ ...identity, protocol: 2 })
      if (url.includes('.14:')) return Response.json({ ...identity, service: 'other' })
      throw new TypeError('offline')
    })
    vi.stubGlobal('fetch', fetch)
    expect(await findReceivers('192.168.1.0/24', signal, found)).toBe(1)
    expect(found).toHaveBeenCalledWith(target)
    const expected = Array.from({ length: 254 }, (_, i) => `http://192.168.1.${i + 1}:8766/v1/identity`)
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(expected)
    fetch.mockClear()
    await findReceivers(target.ip, signal, found)
    expect(fetch).toHaveBeenCalledOnce()
  })
  it('拒绝公网、非 /24 网段和自定义 URL，停止后不再查找', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    for (const input of ['8.8.8.8', '172.32.0.0/24', '192.168.1.0/16', '10.0.0.1:8766', 'http://10.0.0.1']) {
      await expect(findReceivers(input, signal, vi.fn())).rejects.toThrow('私有')
    }
    await expect(findReceivers('10.0.0.0/24', AbortSignal.abort(), vi.fn())).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetch).not.toHaveBeenCalled()
  })
  it('只向已选择的主控发事件，发送卷轴概率并核对本次请求回执', async () => {
    const fetch = vi.fn(async (_url: string, init: RequestInit) =>
      Response.json({ requestId: JSON.parse(String(init.body)).requestId, accepted: true, duplicate: false }))
    vi.stubGlobal('fetch', fetch)
    const event = { id: crypto.randomUUID(), kind: 'scroll', message: '本机文字', scrollPercent: 60, time: Date.now() } as const
    await pushLan(target, event, signal)
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('http://192.168.1.12:8766/v1/alerts')
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' })
    expect(JSON.parse(String(init.body))).toEqual({
      requestId: expect.any(String), sourceId: expect.any(String), targetId: target.stableId,
      eventId: event.id, kind: 'scroll', occurredAt: event.time, payload: { scrollPercent: 60 },
    })
    fetch.mockResolvedValueOnce(Response.json({ requestId: 'wrong', accepted: true, duplicate: false }))
    await expect(pushLan(target, { kind: 'test' }, signal)).rejects.toThrow('未确认')
    fetch.mockResolvedValueOnce(new Response(null, { status: 409 }))
    await expect(pushLan(target, event, signal)).rejects.toThrow('已改变')
  })
})
