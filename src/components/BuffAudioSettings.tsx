import { useEffect, useRef, useState } from 'react'
import { App, Button, Select, Slider, Switch, Tooltip } from 'antd'
import { FolderOpen, Play, Trash2 } from 'lucide-react'
import type { BuffItem } from '../domain/types'
import type { BuffNoticeKind, SpeechPreferences } from '../domain/buff-audio'
import { audioAccept, importAudio, listAudio, deleteAudio, type AudioInfo } from '../services/custom-audio'
import { matchingVoices, voiceId } from '../services/maple-buff-speech'
import './BuffAudioSettings.css'

export function BuffAudioSettings({ item, speech, otherAudioIds, onChange, onSpeechChange, onPreview }: {
  item: BuffItem; speech: SpeechPreferences; otherAudioIds: string[]; onChange: (item: BuffItem) => Promise<void>; onSpeechChange: (speech: SpeechPreferences) => Promise<void>; onPreview: (kind: BuffNoticeKind) => Promise<void>
}) {
  const { message } = App.useApp()
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]), [clips, setClips] = useState<AudioInfo[]>([]), [busy, setBusy] = useState(false)
  const [volume, setVolume] = useState(speech.volume), [rate, setRate] = useState(speech.rate)
  const file = useRef<HTMLInputElement>(null), uploadKind = useRef<BuffNoticeKind>('nearing')
  const active = useRef(true), upload = useRef<AbortController | null>(null)
  useEffect(() => { active.current = true; return () => { active.current = false; upload.current?.abort() } }, [])
  useEffect(() => {
    if (typeof speechSynthesis === 'undefined') return
    const refresh = () => setVoices(matchingVoices(speechSynthesis.getVoices(), 'zh-CN'))
    refresh(); speechSynthesis.addEventListener('voiceschanged', refresh)
    return () => speechSynthesis.removeEventListener('voiceschanged', refresh)
  }, [])
  useEffect(() => { setVolume(speech.volume); setRate(speech.rate) }, [speech.volume, speech.rate])
  useEffect(() => {
    if (!item.customAudioEnabled) return
    let active = true
    listAudio().then(value => { if (active) setClips(value) }).catch(error => { if (active) void message.error(error.message) })
    return () => { active = false }
  }, [item.customAudioEnabled, message])
  const field = (kind: BuffNoticeKind) => kind === 'nearing' ? 'customAudioId' : 'missingCustomAudioId'
  async function action(work: () => Promise<void>) {
    setBusy(true)
    try { await work() } catch (error) { if (active.current) void message.error((error as Error).message) }
    finally { if (active.current) setBusy(false) }
  }
  async function add(selected: File) {
    const kind = uploadKind.current
    upload.current?.abort(); const controller = upload.current = new AbortController()
    await action(async () => {
      const clip = await importAudio(selected, controller.signal)
      if (!active.current) return
      await onChange({ ...item, customAudioEnabled: true, [field(kind)]: clip.id })
      const clips = await listAudio(); if (active.current) setClips(clips)
    })
  }
  async function remove(kind: BuffNoticeKind) {
    const id = item[field(kind)]
    if (!id || otherAudioIds.includes(id)) return
    await action(async () => { await onChange({ ...item, customAudioId: item.customAudioId === id ? undefined : item.customAudioId, missingCustomAudioId: item.missingCustomAudioId === id ? undefined : item.missingCustomAudioId }); await deleteAudio(id); setClips(await listAudio()) })
  }
  return <div className="buff-audio-settings">
    <div className="buff-audio-heading"><strong>语音设置</strong><Button type="text" size="small" icon={<Play size={13} />} disabled={busy} onClick={() => void action(() => onPreview('nearing'))}>试听</Button></div>
    <label className="buff-audio-mode"><span>使用自定义音频</span><Switch size="small" aria-label="使用自定义音频" disabled={busy} checked={item.customAudioEnabled === true} onChange={customAudioEnabled => void action(() => onChange({ ...item, customAudioEnabled }))} /></label>
    {item.customAudioEnabled ? <><input ref={file} type="file" accept={audioAccept} hidden onChange={event => { const selected = event.target.files?.[0]; event.target.value = ''; if (selected) void add(selected) }} />
      {(['nearing', 'missing'] as const).map(kind => <div className="buff-audio-file" key={kind}><label>{kind === 'nearing' ? '即将结束' : '消失提醒'}</label><Select aria-label={`${kind === 'nearing' ? '即将结束' : '消失提醒'}音频`} value={item[field(kind)]} disabled={busy} placeholder="选择音频" allowClear options={clips.map(clip => ({ value: clip.id, label: `${clip.name} · ${clip.duration.toFixed(1)} 秒` }))} onChange={value => void action(() => onChange({ ...item, [field(kind)]: value }))} /><div><Button size="small" icon={<FolderOpen size={13} />} disabled={busy} onClick={() => { uploadKind.current = kind; file.current?.click() }}>导入</Button><Button type="text" size="small" aria-label={`试听${kind === 'nearing' ? '即将结束' : '消失提醒'}音频`} icon={<Play size={13} />} disabled={busy || !item[field(kind)]} onClick={() => void action(() => onPreview(kind))} /><Tooltip title={otherAudioIds.includes(item[field(kind)] ?? '') ? '其他 BUFF 正在使用此音频' : '删除所选音频'}><Button danger type="text" size="small" aria-label={`删除${kind === 'nearing' ? '即将结束' : '消失提醒'}音频`} icon={<Trash2 size={13} />} disabled={busy || !item[field(kind)] || otherAudioIds.includes(item[field(kind)]!)} onClick={() => void remove(kind)} /></Tooltip></div></div>)}<small className="buff-audio-hint">每个音频不超过 10 秒、2 MB，保存在本机。</small>
    </> : <label className="buff-voice-select"><span>音色</span><Select aria-label="BUFF 提醒音色" value={speech.voice} disabled={busy} options={[{ value: '', label: '自动选择' }, ...voices.map(voice => ({ value: voiceId(voice), label: `${voice.name} · ${voice.localService ? '本地' : '在线'}` }))]} onChange={voice => void action(() => onSpeechChange({ ...speech, voice }))} />{!voices.length && <small className="buff-audio-hint">尚未读取到中文音色</small>}</label>}
    <div className="buff-audio-slider"><label>音量 <span>{volume}%</span></label><Slider ariaLabelForHandle="BUFF 语音音量" value={volume} onChange={setVolume} onChangeComplete={value => void action(() => onSpeechChange({ ...speech, volume: value }))} /></div>
    {!item.customAudioEnabled && <div className="buff-audio-slider"><label>语速 <span>{rate.toFixed(1)}×</span></label><Slider ariaLabelForHandle="BUFF 语音语速" min={.5} max={2} step={.1} value={rate} onChange={setRate} onChangeComplete={value => void action(() => onSpeechChange({ ...speech, rate: value }))} /></div>}
  </div>
}
