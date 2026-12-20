import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaults, type AlertEvent, type AlertKind, type Settings } from '../src/domain/types'
import { NotificationDelivery, notificationPermission, showDesktopNotification } from '../src/services/notifications'

vi.mock('../src/services/custom-audio', () => ({ decodeAudio: vi.fn() }))
const voice = { voiceURI: 'local-zh', name: '中文', lang: 'zh-CN', localService: true } as SpeechSynthesisVoice
const event = (kind: AlertKind): AlertEvent => ({ id: kind, kind, message: `${kind} 提醒内容`, time: 1 })
const spoken: SpeechSynthesisUtterance[] = []
let settings: Settings, delivery: NotificationDelivery
const failed = vi.fn<(reason: string) => void>(), busy = vi.fn<(busy: boolean) => void>()
const desktop = vi.fn<(title: string, options: NotificationOptions, notification: Notification) => void>(), fetch = vi.fn<typeof globalThis.fetch>()
let synthesis: { speaking: boolean; pending: boolean; getVoices: () => SpeechSynthesisVoice[]; speak: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn> }
async function flush() { for (let i = 0; i < 15; i++) await Promise.resolve() }
function finish() { synthesis.speaking = false; spoken.at(-1)?.onend?.({} as SpeechSynthesisEvent) }
beforeEach(() => {
  settings = structuredClone(defaults); spoken.length = 0; failed.mockReset(); busy.mockReset(); desktop.mockReset()
  vi.stubGlobal('Notification', class {
    static permission = 'granted'
    close = vi.fn()
    constructor(title: string, options: NotificationOptions) { desktop(title, options, this as unknown as Notification) }
  })
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; constructor(text: string) { this.text = text } })
  synthesis = { speaking: false, pending: false, getVoices: () => [voice], speak: vi.fn(sentence => { spoken.push(sentence); synthesis.speaking = true; sentence.onstart?.({}) }), cancel: vi.fn(() => { synthesis.speaking = false }) }
  vi.stubGlobal('speechSynthesis', synthesis)
  fetch.mockReset().mockResolvedValue(new Response('{"code":200}'))
  vi.stubGlobal('fetch', fetch)
  delivery = new NotificationDelivery(() => settings, failed, busy)
})
afterEach(() => { delivery.stop(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('独立提醒渠道', () => {
  it('测谎使用 nono 文案及直接映射音量；优先打断普通语音', async () => {
    settings.volume = 70
    delivery.send(event('scroll')); await flush()
    delivery.send(event('fall')); delivery.send(event('lie')); await flush()
    expect(spoken.map(row => row.text)).toEqual(['卷轴提醒', '测谎来了'])
    expect(spoken[1].volume).toBe(.7); expect(spoken[1].rate).toBe(1)
    expect(synthesis.cancel).toHaveBeenCalledOnce()
    expect(busy.mock.calls.every(call => call[0])).toBe(true)
    finish(); await flush(); expect(spoken.at(-1)?.text).toBe('掉台提醒')
    finish(); expect(busy).toHaveBeenLastCalledWith(false)
  })
  it('普通同类事件合并，BUFF 声音交给已有队列，静音事件不播报', async () => {
    delivery.send(event('scroll')); delivery.send(event('scroll')); delivery.send(event('buff')); delivery.send({ ...event('fall'), sound: false })
    await flush(); finish(); await flush()
    expect(spoken.map(row => row.text)).toEqual(['卷轴提醒'])
  })
  it('关闭声音或停止共享立即取消当前与待播语音', async () => {
    delivery.send(event('lie')); delivery.send(event('scroll')); await flush()
    settings.sound = false; delivery.reconcile()
    expect(synthesis.cancel).toHaveBeenCalledOnce(); expect(delivery.audio.busy).toBe(false)
    finish(); await flush(); expect(spoken).toHaveLength(1)
    settings.sound = true; delivery.send(event('lie')); await flush(); delivery.stop()
    expect(synthesis.cancel).toHaveBeenCalledTimes(2)
  })
  it('试听仅播放声音，不发送系统通知或 Bark；允许在总声音开关关闭时试听', async () => {
    settings.sound = false; settings.notifications = true; settings.bark = { enabled: true, link: 'https://bark.example.test/test-device-key' }
    delivery.audio.enqueue(event('lie'), true); await flush()
    expect(spoken[0].text).toBe('测谎来了'); expect(desktop).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled()
  })
  it('桌面通知未授权或构造失败仍发送 Bark 和语音，错误留在提醒渠道', async () => {
    settings.notifications = true; settings.bark = { enabled: true, link: 'https://bark.example.test/test-device-key' }
    Object.defineProperty(Notification, 'permission', { value: 'denied' })
    expect(() => delivery.send(event('lie'))).not.toThrow(); await flush()
    expect(spoken).toHaveLength(1); expect(fetch).toHaveBeenCalledOnce(); expect(failed).toHaveBeenCalledWith(expect.stringContaining('未获授权'))
    vi.stubGlobal('Notification', class { static permission = 'granted'; constructor() { throw new Error('OS refused') } })
    fetch.mockResolvedValue(new Response('{"code":200}'))
    expect(() => delivery.send(event('lie'))).not.toThrow(); await flush()
    expect(fetch).toHaveBeenCalledTimes(2); expect(failed).toHaveBeenCalledWith(expect.stringContaining('OS refused'))
  })
  it('测谎请求持续显示、按类型替换，点击返回网页并关闭通知', () => {
    settings.sound = false; settings.notifications = true
    const focus = vi.fn(); vi.stubGlobal('window', { focus })
    delivery.send(event('lie'))
    const notification = desktop.mock.calls[0][2]
    expect(desktop.mock.calls[0][1]).toMatchObject({ requireInteraction: true, silent: true, tag: 'mxd-tip-lie', icon: `${import.meta.env.BASE_URL}images/maple-leaf.png` })
    notification.onclick?.(new Event('click')); expect(focus).toHaveBeenCalledOnce(); expect(notification.close).toHaveBeenCalledOnce()
    delivery.send(event('lie')); expect(notification.close).toHaveBeenCalledTimes(2)
    delivery.stop(); expect(desktop.mock.calls[1][2].close).toHaveBeenCalledOnce()
  })
  it('缺少通知 API 时报告不可用，不阻止其他提醒', async () => {
    vi.stubGlobal('Notification', undefined); settings.notifications = true
    expect(notificationPermission()).toBe('unsupported')
    expect(() => showDesktopNotification(event('lie'))).toThrow('不支持')
    expect(() => delivery.send(event('lie'))).not.toThrow(); await flush()
    expect(spoken).toHaveLength(1); expect(failed).toHaveBeenCalledWith(expect.stringContaining('不支持'))
  })
  it('Bark 独立于声音和桌面开关，只发送四类异常；关闭或修改配置中止在途请求', async () => {
    settings.sound = false; settings.bark = { enabled: true, link: 'https://bark.example.test/test-device-key' }
    fetch.mockImplementation((_url, init) => new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason))))
    delivery.send(event('buff')); delivery.send(event('consumable')); expect(fetch).not.toHaveBeenCalled()
    delivery.send(event('lie')); const signal = fetch.mock.calls[0][1]!.signal!
    settings.bark = { ...settings.bark, link: 'https://bark.example.test/another-device' }; delivery.reconcile()
    expect(signal.aborted).toBe(true); await flush(); expect(failed).not.toHaveBeenCalled()
    delivery.send(event('scroll')); const second = fetch.mock.calls[1][1]!.signal!
    settings.bark = { ...settings.bark, enabled: false }; delivery.reconcile()
    expect(second.aborted).toBe(true)
    delivery.send(event('lie')); expect(fetch).toHaveBeenCalledTimes(2)
  })
  it('局域网推送与 Bark 独立，停用一个不取消另一个，停用的类别不发送', async () => {
    settings.sound = false
    settings.bark = { enabled: true, link: 'https://bark.example.test/test-device-key' }
    settings.lan = { enabled: true, target: { ip: '192.168.1.4', hostName: '电脑 A', stableId: 'a'.repeat(32) } }
    fetch.mockImplementation((_url, init) => new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason))))
    for (const kind of ['fall', 'buff', 'consumable'] as const) delivery.send(event(kind))
    expect(fetch).not.toHaveBeenCalled()
    delivery.send(event('lie'))
    expect(fetch.mock.calls.map(call => call[0])).toEqual(['https://bark.example.test/push', 'http://192.168.1.4:8766/v1/alerts'])
    settings.lan = { enabled: false, target: null }; delivery.reconcile()
    expect(fetch.mock.calls[1][1]?.signal?.aborted).toBe(true)
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(false)
    delivery.stop(); await flush()
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true)
    expect(failed).not.toHaveBeenCalled()
  })
  it('Bark 失败仍显示系统通知并播放语音', async () => {
    settings.notifications = true; settings.bark = { enabled: true, link: 'https://bark.example.test/test-device-key' }
    fetch.mockRejectedValue(new TypeError('offline'))
    delivery.send(event('lie')); await flush()
    expect(spoken).toHaveLength(1); expect(desktop).toHaveBeenCalledOnce(); expect(failed).toHaveBeenCalledWith(expect.stringContaining('Bark：无法连接'))
  })
})
