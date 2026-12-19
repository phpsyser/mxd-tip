import { audioContext } from './audio-context'
import { decodeAudio } from './custom-audio'
import { matchingVoices, voiceId, chineseVoiceKind } from './maple-buff-speech'

export type SpeechSentence = { text: string; locale: string; preferences: { voices: Record<string, string>; volume: number; rate: number }; customAudioId?: string }
export type SpeechCallbacks = { valid: () => boolean; started: () => void; completed: () => void; failed: (reason: string) => void; cancelled: () => void; preparing?: (value: boolean) => void }
export class BuffPlayback {
  private inspect?: () => void
  checkPlayback() { this.inspect?.() }
  play(sentence: SpeechSentence, callbacks: SpeechCallbacks): () => void {
    let ended = false, started = false, sourceStarted = false, utterance: SpeechSynthesisUtterance | undefined, source: AudioBufferSourceNode | undefined, gain: GainNode | undefined
    let idleAt: number | undefined
    let startTimer: ReturnType<typeof setTimeout> | undefined, finishTimer: ReturnType<typeof setTimeout> | undefined, speechProbe: ReturnType<typeof setInterval> | undefined
    const cleanup = () => {
      clearTimeout(startTimer); clearTimeout(finishTimer); clearInterval(speechProbe); this.inspect = undefined
      if (utterance) { utterance.onstart = null; utterance.onend = null; utterance.onerror = null }
      if (source) { source.onended = null; if (sourceStarted) source.stop(); source.disconnect() }
      gain?.disconnect()
    }
    const finish = (error?: string) => {
      if (ended) return
      if (!error && !started) error = '声音未开始播放，请检查所选音色或音频'
      ended = true; cleanup(); callbacks.preparing?.(false)
      if (error) { if (utterance) speechSynthesis.cancel(); callbacks.failed(error) } else callbacks.completed()
    }
    const cancel = () => { if (ended) return; ended = true; cleanup(); if (utterance) speechSynthesis.cancel(); callbacks.preparing?.(false) }
    const valid = () => {
      if (ended) return false
      if (started || callbacks.valid()) return true
      cancel(); callbacks.cancelled(); return false
    }
    const start = () => { if (started || !valid()) return; clearTimeout(startTimer); started = true; callbacks.preparing?.(false); callbacks.started() }
    void (async () => {
      await Promise.resolve()
      if (!valid()) return
      callbacks.preparing?.(true)
      startTimer = setTimeout(() => finish('声音启动超时，请检查所选音色或音频'), 5000)
      if (sentence.customAudioId !== undefined) {
        if (!sentence.customAudioId) throw new Error('请先选择自定义音频')
        const buffer = await decodeAudio(sentence.customAudioId)
        if (!valid()) return
        const context = audioContext()
        if (context.state !== 'running') throw new Error('声音尚未启用，请点击试听')
        source = context.createBufferSource(); source.buffer = buffer
        gain = context.createGain(); gain.gain.value = sentence.preferences.volume
        source.connect(gain).connect(context.destination); source.onended = () => finish()
        source.start(); sourceStarted = true; start()
      } else {
        if (typeof speechSynthesis === 'undefined') throw new Error('当前浏览器不支持系统语音')
        const options = matchingVoices(speechSynthesis.getVoices(), 'zh-CN')
        const preferred = sentence.preferences.voices['zh-CN']
        const voice = preferred ? options.find(option => voiceId(option) === preferred) : options.find(option => chineseVoiceKind(option) === 'mandarin')
        if (!voice) throw new Error(preferred ? '所选音色不可用，请重新选择' : '尚无可用的中文音色，请检查系统语音设置')
        utterance = new SpeechSynthesisUtterance(sentence.text)
        utterance.voice = voice; utterance.lang = voice.lang; utterance.rate = sentence.preferences.rate; utterance.volume = sentence.preferences.volume
        utterance.onstart = start; utterance.onend = () => finish(); utterance.onerror = event => finish(`语音播放失败：${event.error}`)
        const observeSpeechState = () => {
          if (!ended && !started && speechSynthesis.speaking) start()
        }
        speechProbe = setInterval(observeSpeechState, 20)
        observeSpeechState()
        this.inspect = () => {
          if (!started || ended || speechSynthesis.speaking || speechSynthesis.pending) { idleAt = undefined; return }
          idleAt ??= Date.now()
          if (Date.now() - idleAt >= 1000) finish('系统语音未返回播放结束状态')
        }
        speechSynthesis.speak(utterance)
      }
      if (!ended) finishTimer = setTimeout(() => finish('声音播放超时'), 30_000)
    })().catch(error => finish(error instanceof Error ? error.message : String(error)))
    return cancel
  }
}
