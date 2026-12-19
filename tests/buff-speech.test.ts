import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BuffAudio } from '../src/services/buff-audio'
import { AlertAudio } from '../src/services/alert-audio'
import { defaults, defaultBuffReminders, type Settings } from '../src/domain/types'
import type { BuffAudioUpdate, BuffNotice, BuffObservation } from '../src/domain/buff-audio'

vi.mock('../src/services/custom-audio', () => ({ decodeAudio: vi.fn() }))
vi.mock('../src/services/audio-context', () => ({ audioContext: vi.fn() }))
const voice = { voiceURI: 'local-zh', name: '中文', lang: 'zh-CN', localService: true } as SpeechSynthesisVoice
const spoken: SpeechSynthesisUtterance[] = []
let audio: BuffAudio, settings: Settings, failure: ReturnType<typeof vi.fn<(reason: string) => void>>, synthesis: { speaking: boolean; pending: boolean; getVoices: ReturnType<typeof vi.fn>; speak: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn> }
const definition = (id: string) => ({ id, name: id, image: '/fixture.png', threshold: 10, enabled: true, reminders: { ...defaultBuffReminders } })
const observation = (id: string): BuffObservation => ({ id, presence: 'present', seconds: 8, upperSeconds: 8, capturedAt: 1000, cycle: 1, reason: 'fixture', validUntil: 3000, numberValidUntil: 3000, estimatedEndAt: 9000 })
const notice = (id: string, order: number): BuffNotice => ({ id, name: id, order, cycle: 1, kind: 'nearing', speech: true, visual: true, at: 1000 })
const update = (notices = [notice('A', 0), notice('B', 1)]): BuffAudioUpdate => ({ observations: [observation('A'), observation('B')], raw: [observation('A'), observation('B')], notices })
async function flush() { for (let i = 0; i < 12; i++) await Promise.resolve() }
function finish() { synthesis.speaking = false; spoken.at(-1)?.onend?.({} as SpeechSynthesisEvent) }
beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(1000)
  spoken.length = 0; settings = { ...defaults, buffs: [definition('A'), definition('B')] }; failure = vi.fn()
  vi.stubGlobal('MessageChannel', class {
    port1 = { onmessage: null as (() => void) | null, close() {} }
    port2 = { postMessage: () => queueMicrotask(() => this.port1.onmessage?.()), close() {} }
  })
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; constructor(text: string) { this.text = text } })
  synthesis = { speaking: false, pending: false, getVoices: vi.fn(() => [voice]), speak: vi.fn((sentence: SpeechSynthesisUtterance) => { spoken.push(sentence); synthesis.speaking = true; sentence.onstart?.({} as SpeechSynthesisEvent) }), cancel: vi.fn(() => { synthesis.speaking = false }) }
  vi.stubGlobal('speechSynthesis', synthesis)
  audio = new BuffAudio(() => settings, failure)
})
afterEach(() => { audio.stop(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('原版 BUFF 语音队列与浏览器播放适配', () => {
  it('测谎打断 BUFF，播报期间不抢占测谎，结束后可继续新 BUFF 提醒', async () => {
    const alerts = new AlertAudio(() => settings, failure, busy => audio.setSuspended(busy))
    try {
      audio.update(update([notice('A', 0)])); await flush()
      alerts.enqueue({ id: 'lie', kind: 'lie', message: '测谎', time: 1000 }); await flush()
      audio.update(update([notice('B', 1)])); await flush()
      expect(spoken.map(row => row.text)).toEqual(['A即将结束', '测谎来了'])
      finish(); await flush(); audio.update(update([notice('B', 1)])); await flush()
      expect(spoken.map(row => row.text)).toEqual(['A即将结束', '测谎来了', 'B即将结束'])
      expect(failure).not.toHaveBeenCalled()
    } finally { alerts.stop() }
  })
  it('按 BUFF 顺序串行播报；同一周期重复事件只进入一次队列', async () => {
    audio.update(update([notice('B', 1), notice('A', 0)])); await flush()
    expect(spoken.map(row => row.text)).toEqual(['A即将结束'])
    audio.update(update()); await flush(); expect(spoken).toHaveLength(1)
    finish(); await flush(); expect(spoken.map(row => row.text)).toEqual(['A即将结束', 'B即将结束'])
    finish(); await flush(); audio.update(update()); await flush()
    expect(spoken).toHaveLength(2); expect(failure).not.toHaveBeenCalled()
  })
  it('排队期间 BUFF 已补充到新周期时，撤销旧提醒', async () => {
    audio.update(update()); await flush()
    const changed = update([]); changed.observations[1] = { ...observation('B'), cycle: 2, seconds: 120, upperSeconds: 120 }
    audio.update(changed); finish(); await flush()
    expect(spoken).toHaveLength(1)
  })
  it('证据过期时暂停待播项，新证据确认后恢复', async () => {
    audio.update(update()); await flush()
    vi.mocked(Date.now).mockReturnValue(4000)
    finish(); await flush(); expect(spoken).toHaveLength(1)
    const fresh = update([])
    fresh.observations = fresh.observations.map(row => ({ ...row, capturedAt: 4000, validUntil: 6000, numberValidUntil: 6000, seconds: 5, upperSeconds: 5 }))
    audio.update(fresh); await flush(); expect(spoken).toHaveLength(2)
  })
  it('关闭声音撤销待播项，停止共享立即取消正在播放的声音', async () => {
    audio.update(update()); await flush()
    settings = { ...settings, sound: false }; audio.queue.reconcile()
    finish(); await flush(); expect(spoken).toHaveLength(1)
    settings = { ...settings, sound: true }; audio.stop(); audio.update(update()); await flush()
    audio.stop(); expect(synthesis.cancel).toHaveBeenCalled()
    finish(); await flush(); expect(spoken).toHaveLength(2)
  })
  it('选定音色丢失会报告错误，不切换到其他音色', async () => {
    settings = { ...settings, speech: { ...settings.speech, voice: 'missing' } }
    audio.update(update([notice('A', 0)])); await flush()
    expect(failure).toHaveBeenCalledWith('所选音色不可用，请重新选择')
    expect(spoken).toHaveLength(0)
  })
  it('系统语音未开始就结束时报告失败，不记为播放成功', async () => {
    synthesis.speak.mockImplementation(sentence => { spoken.push(sentence); sentence.onend?.({} as SpeechSynthesisEvent) })
    audio.update(update([notice('A', 0)])); await flush()
    expect(failure).toHaveBeenCalledWith('声音未开始播放，请检查所选音色或音频')
    expect(spoken).toHaveLength(1)
  })
  it('浏览器缺少 onstart 但 speaking 已置位时确认播放开始', async () => {
    synthesis.speak.mockImplementation(sentence => {
      spoken.push(sentence); synthesis.speaking = true
      setTimeout(() => { synthesis.speaking = false; sentence.onend?.({} as SpeechSynthesisEvent) }, 50)
    })
    audio.update(update([notice('A', 0)])); await new Promise(resolve => setTimeout(resolve, 100))
    expect(failure).not.toHaveBeenCalled()
    expect(spoken).toHaveLength(1)
  })
  it('自定义音频未选择时报告错误，不改用系统语音', async () => {
    settings = { ...settings, buffs: [{ ...definition('A'), customAudioEnabled: true }] }
    audio.update(update([notice('A', 0)])); await flush()
    expect(failure).toHaveBeenCalledWith('请先选择自定义音频')
    expect(spoken).toHaveLength(0)
  })
})
