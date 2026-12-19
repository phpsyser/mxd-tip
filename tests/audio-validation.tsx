import { useEffect, useRef, useState } from 'react'
import { BuffPlayback } from '../src/services/buff-playback'
import { decodeAudio, deleteAudio, importAudio, listAudio, releaseAudioCache } from '../src/services/custom-audio'
import { unlockAudio } from '../src/services/audio-context'
import { chineseVoiceKind, matchingVoices, voiceId } from '../src/services/maple-buff-speech'

export type AudioCheck = { name: string; passed: boolean; detail?: string; events?: Array<{ event: string; at: number }> }
function silentWav(seconds: number) {
  const length = Math.round(seconds * 8000) * 2, data = new ArrayBuffer(44 + length), view = new DataView(data)
  const word = (offset: number, text: string) => [...text].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)))
  word(0, 'RIFF'); view.setUint32(4, 36 + length, true); word(8, 'WAVE'); word(12, 'fmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
  view.setUint32(24, 8000, true); view.setUint32(28, 16000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true)
  word(36, 'data'); view.setUint32(40, length, true)
  return new File([data], 'validation-silence.wav', { type: 'audio/wav' })
}
export function AudioValidation({ onChecks }: { onChecks: (checks: AudioCheck[]) => void }) {
  const [running, setRunning] = useState(false), [status, setStatus] = useState('尚未验证'), [checks, setChecks] = useState<AudioCheck[]>([])
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]), [selected, setSelected] = useState('')
  const cancel = useRef<(() => void) | undefined>(undefined)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    const update = () => setVoices(matchingVoices(speechSynthesis.getVoices(), 'zh-CN'))
    update(); speechSynthesis.addEventListener('voiceschanged', update)
    return () => { mounted.current = false; speechSynthesis.removeEventListener('voiceschanged', update); cancel.current?.(); releaseAudioCache() }
  }, [])
  const playback = (events: NonNullable<AudioCheck['events']>, customAudioId?: string) => new Promise<void>((resolve, reject) => {
    let started = false
    const log = (event: string) => events.push({ event, at: Date.now() })
    log('requested')
    cancel.current = new BuffPlayback().play({ text: 'BUFF提醒试听', locale: 'zh-CN', customAudioId, preferences: { voices: selected ? { 'zh-CN': selected } : {}, volume: .3, rate: 1.5 } }, {
      valid: () => mounted.current,
      started() { started = true; log('started') },
      completed() { log('completed'); if (started) resolve(); else reject(new Error('未收到播放开始回调')) },
      failed(reason) { log(`failed: ${reason}`); reject(new Error(reason)) },
      cancelled() { log('cancelled'); reject(new Error('已取消')) },
    })
  })
  function nativeProbe() {
    const voice = selected ? voices.find(voice => voiceId(voice) === selected) : voices.find(voice => chineseVoiceKind(voice) === 'mandarin')
    if (!voice) { setStatus('所选中文音色不可用'); return }
    const events: NonNullable<AudioCheck['events']> = [{ event: 'requested', at: Date.now() }]
    const utterance = new SpeechSynthesisUtterance('这是一条浏览器原生语音测试。')
    utterance.voice = voice; utterance.lang = voice.lang; utterance.rate = 1; utterance.volume = .3
    const detail = JSON.stringify({ voice: voice.name, localService: voice.localService, userActivation: navigator.userActivation.isActive })
    let started = false, ended = false
    const timer = setTimeout(() => finish('播放超时'), 10000)
    const cleanup = () => { clearTimeout(timer); utterance.onstart = null; utterance.onend = null; utterance.onerror = null }
    const finish = (error?: string) => {
      if (ended) return
      ended = true; cleanup()
      if (error) speechSynthesis.cancel()
      const check = { name: `浏览器原生语音：${voice.name}`, passed: started && !error, detail: `${detail} · ${error ?? (started ? '已开始并结束' : '结束前没有开始事件')}`, events }
      const next = [...checks.filter(row => row.name !== check.name), check]
      setChecks(next); onChecks(next); setRunning(false); setStatus(check.passed ? '原生语音检查通过' : '原生语音检查失败')
    }
    cancel.current = () => { ended = true; cleanup(); speechSynthesis.cancel() }
    utterance.onstart = event => { started = true; events.push({ event: `started (trusted=${event.isTrusted})`, at: Date.now() }) }
    utterance.onend = event => { events.push({ event: `ended (elapsed=${event.elapsedTime})`, at: Date.now() }); finish() }
    utterance.onerror = event => { events.push({ event: `error: ${event.error}`, at: Date.now() }); finish(event.error) }
    setRunning(true); setStatus('正在直接调用浏览器原生语音…')
    try { speechSynthesis.resume(); speechSynthesis.speak(utterance) }
    catch (error) { finish(error instanceof Error ? error.message : String(error)) }
  }
  async function validate(system: boolean) {
    setRunning(true); setStatus(system ? '正在试听系统语音…' : '正在验证本机音频…')
    const results: AudioCheck[] = []
    const events: NonNullable<AudioCheck['events']> = []
    const voice = voices.find(voice => voiceId(voice) === selected)
    let currentCheck = system ? `系统中文音色开始并完成播报：${voice?.name ?? '自动选择'}` : '本地 WAV 导入并读取时长'
    const detail = system ? JSON.stringify({ selected: selected || 'auto', voice: voice?.name, lang: voice?.lang, localService: voice?.localService }) : undefined
    try {
      await unlockAudio()
      if (system) { await playback(events); results.push({ name: currentCheck, passed: true, detail, events }) }
      else {
        const previous = new Set((await listAudio()).map(clip => clip.id))
        const clip = await importAudio(silentWav(.2))
        try {
          const buffer = await decodeAudio(clip.id), cached = await decodeAudio(clip.id)
          results.push({ name: '本地 WAV 导入并读取时长', passed: Math.abs(clip.duration - .2) < .01 && buffer.duration > 0 })
          results.push({ name: '同一音频复用解码缓存', passed: cached === buffer })
          currentCheck = '自定义音频播放完成并释放节点'
          await playback(events, clip.id)
          results.push({ name: '自定义音频播放完成并释放节点', passed: true })
          let rejected = false
          try { await importAudio(silentWav(11)) } catch (error) { rejected = (error as Error).message.includes('10 秒') }
          results.push({ name: '超过 10 秒的音频被拒绝', passed: rejected })
        } finally { if (!previous.has(clip.id)) await deleteAudio(clip.id); releaseAudioCache() }
      }
      if (mounted.current) setStatus('音频验证完成')
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      results.push({ name: currentCheck, passed: false, detail: [detail, reason].filter(Boolean).join(' · '), events })
      if (mounted.current) setStatus(`失败：${reason}`)
    } finally {
      if (mounted.current) {
        const next = [...checks.filter(row => !results.some(result => result.name === row.name)), ...results]
        setChecks(next); onChecks(next); setRunning(false)
      }
    }
  }
  return <section aria-label="音频验证"><h2>本机音频验证</h2><p>本地音频检查使用程序生成的 0.2 秒静音 WAV，验证后删除测试文件。系统试听会播放中文短句。</p><label>系统音色 <select value={selected} disabled={running} onChange={event => setSelected(event.target.value)}><option value="">自动选择普通话音色</option>{voices.map(voice => <option key={voiceId(voice)} value={voiceId(voice)}>{voice.name} · {voice.lang} · {voice.localService ? '本地' : '在线'}</option>)}</select></label><p><button disabled={running} onClick={() => void validate(false)}>验证本机音频</button>{' '}<button disabled={running} onClick={() => void validate(true)}>试听系统语音</button>{' '}<button disabled={running} onClick={nativeProbe}>测试浏览器原生语音</button></p><p role="status">{status}</p>{checks.map(check => <p key={check.name}>{check.passed ? '通过' : '失败'}：{check.name}{check.detail && <small> · {check.detail}</small>}{check.events && <code> · {check.events.map(event => `${event.event}@${event.at}`).join(' → ')}</code>}</p>)}</section>
}
