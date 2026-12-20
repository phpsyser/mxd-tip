import { z } from 'zod'
import type { AlertEvent, LanTarget } from '../domain/types'

const ip = z.ipv4().regex(/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/)
export const lanTarget = z.object({
  ip, stableId: z.string().regex(/^[0-9a-f]{32}$/), hostName: z.string().trim().min(1).max(64),
})
const identity = lanTarget.omit({ ip: true }).extend({
  service: z.literal('nono-alert'), protocol: z.literal(1), capabilities: z.array(z.string()).refine(values => values.includes('alerts')),
})
const reply = z.object({ requestId: z.string(), accepted: z.literal(true), duplicate: z.boolean() })
const options: RequestInit = { credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer' }
const origin = (address: string) => `http://${address}:8766`
let sourceId: string | undefined

export async function findReceivers(input: string, signal: AbortSignal, found: (device: LanTarget) => void) {
  const address = input.trim()
  const subnet = address.endsWith('.0/24')
  if (!ip.safeParse(subnet ? address.slice(0, -3) : address).success) {
    throw new Error('请输入私有 IPv4 地址或 /24 网段，例如 192.168.1.0/24')
  }
  const prefix = address.slice(0, address.lastIndexOf('.') + 1)
  const total = subnet ? 254 : 1
  let next = 1, count = 0
  async function check() {
    while (next <= total) {
      signal.throwIfAborted()
      const host = subnet ? prefix + next : address
      next++
      try {
        const response = await fetch(`${origin(host)}/v1/identity`, {
          ...options, signal: AbortSignal.any([signal, AbortSignal.timeout(subnet ? 1200 : 15000)]),
        })
        if (!response.ok || !response.headers.get('content-type')?.startsWith('application/json')) continue
        const result = identity.safeParse(await response.json())
        if (result.success && !signal.aborted) {
          found({ ip: host, hostName: result.data.hostName, stableId: result.data.stableId })
          count++
        }
      } catch (error) {
        signal.throwIfAborted()
        if (!(error instanceof TypeError || error instanceof SyntaxError || (error instanceof DOMException && error.name === 'TimeoutError'))) throw error
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(total, 12) }, check))
  return count
}

export async function pushLan(target: LanTarget, event: AlertEvent | { kind: 'test' }, signal: AbortSignal) {
  const requestId = crypto.randomUUID()
  const packet = {
    requestId, eventId: event.kind === 'test' ? crypto.randomUUID() : event.id,
    sourceId: sourceId ??= crypto.randomUUID(), targetId: target.stableId, kind: event.kind,
    occurredAt: event.kind === 'test' ? Date.now() : event.time,
    payload: event.kind === 'scroll' ? { scrollPercent: event.scrollPercent } : {},
  }
  const timeout = AbortSignal.timeout(6000)
  try {
    const response = await fetch(`${origin(target.ip)}/v1/alerts`, {
      ...options, method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(packet), signal: AbortSignal.any([signal, timeout]),
    })
    if (response.status === 409) throw new Error('该 IP 的接收设备已改变，请重新查找')
    if (response.status !== 200) throw new Error(`接收端返回 HTTP ${response.status}`)
    const result = reply.safeParse(await response.json())
    if (!result.success || result.data.requestId !== requestId) throw new Error('接收端未确认本次提醒')
  } catch (error) {
    if (signal.aborted) throw error
    if (timeout.aborted) throw new Error('接收端响应超时，请检查主控是否在线')
    if (error instanceof TypeError) throw new Error('连接失败，请检查本地网络权限、主控地址和防火墙')
    if (error instanceof SyntaxError) throw new Error('接收端返回了无效响应')
    throw error
  }
}
