import { useState } from 'react'
import { App, Button, Input, InputNumber, Popover, Switch, Tooltip } from 'antd'
import { CircleHelp, Settings, Trash2, X } from 'lucide-react'
import type { BuffItem, Reading } from '../domain/types'
import type { BuffNoticeKind, SpeechPreferences } from '../domain/buff-audio'
import { BuffAudioSettings } from './BuffAudioSettings'
import './BuffSettings.css'

export function BuffSettings({ item, reading, speech, otherAudioIds, onChange, onRemove, onSpeechChange, onPreview }: { item: BuffItem; reading: Reading | null; speech: SpeechPreferences; otherAudioIds: string[]; onChange: (next: BuffItem) => Promise<void>; onRemove: () => Promise<void>; onSpeechChange: (speech: SpeechPreferences) => Promise<void>; onPreview: (kind: BuffNoticeKind) => Promise<void> }) {
  const [open, setOpen] = useState(false), [pending, setPending] = useState(false)
  const { message } = App.useApp()
  const seconds = reading?.buffSeconds[item.id], present = reading?.buffs[item.id]
  const status = !item.enabled ? '已停用' : seconds != null ? `剩余 ${Math.ceil(seconds)} 秒` : present ? '生效中' : present === false ? '已消失' : '等待图标'
  const manual = item.manualTimer ?? { enabled: false, seconds: 120 }
  async function update(next: BuffItem) {
    setPending(true)
    try { await onChange(next) } catch (error) { void message.error((error as Error).message) }
    finally { setPending(false) }
  }
  const content = <section className="buff-settings" role="dialog" aria-label="BUFF 设置" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false) } }}>
    <header><Settings size={16} /><strong>BUFF 设置</strong><Button type="text" aria-label="关闭 BUFF 设置" icon={<X size={16} />} onClick={() => setOpen(false)} /></header>
    <div className="buff-settings-body"><div className="buff-settings-identity"><img src={item.image} alt="" /><div><label htmlFor={`buff-name-${item.id}`}>名称</label><small role="status">{pending ? '保存中…' : status}</small><Input id={`buff-name-${item.id}`} defaultValue={item.name} maxLength={80} disabled={pending} onBlur={event => { const name = event.target.value.trim(); if (name && name !== item.name) void update({ ...item, name }); else event.target.value = item.name }} onPressEnter={event => event.currentTarget.blur()} /></div></div>
      <h3>提醒设置</h3><div className="buff-settings-form">
        <div><label>启用监控</label><Switch size="small" aria-label="启用 BUFF 监控" disabled={pending} checked={item.enabled} onChange={enabled => void update({ ...item, enabled })} /></div>
        <div><label htmlFor={`buff-threshold-${item.id}`}>即将结束</label><InputNumber id={`buff-threshold-${item.id}`} aria-label="提前提醒秒数" min={1} max={59} precision={0} value={item.threshold} disabled={pending || !item.reminders.nearing} onChange={value => { if (value !== null) void update({ ...item, threshold: value }) }} suffix="秒" /><Switch size="small" aria-label="即将结束提醒" disabled={pending} checked={item.reminders.nearing} onChange={nearing => void update({ ...item, reminders: { ...item.reminders, nearing } })} /></div>
        <div><label htmlFor={`buff-missing-${item.id}`}>消失提醒 <Tooltip title="只对已确认出现过的图标生效。持续确认消失达到设定时间后提醒一次；识别中断会重新计时。"><CircleHelp size={13} /></Tooltip></label><InputNumber id={`buff-missing-${item.id}`} aria-label="消失提醒延迟" min={1} max={86400} precision={0} value={item.reminders.missingDelaySeconds} disabled={pending} onChange={value => { if (value !== null) void update({ ...item, reminders: { ...item.reminders, missingDelaySeconds: value } }) }} suffix="秒" /><Switch size="small" aria-label="消失提醒" disabled={pending} checked={item.reminders.missing} onChange={missing => void update({ ...item, reminders: { ...item.reminders, missing } })} /></div>
        <div><label htmlFor={`buff-manual-${item.id}`}>手动周期 <Tooltip title="首次识别到可信倒计时后启用周期。原版计时器会用后续可信读数校准，到期按设定时长继续循环。"><CircleHelp size={13} /></Tooltip></label><InputNumber id={`buff-manual-${item.id}`} aria-label="BUFF 手动周期秒数" min={1} max={86400} precision={0} value={manual.seconds} disabled={pending} onChange={value => { if (value !== null) void update({ ...item, manualTimer: { ...manual, seconds: value } }) }} suffix="秒" /><Switch size="small" aria-label="手动周期" disabled={pending} checked={manual.enabled} onChange={enabled => void update({ ...item, manualTimer: { ...manual, enabled } })} /></div>
      </div><div className="buff-sound-setting"><label>声音提醒</label><Switch size="small" aria-label="BUFF 声音提醒" disabled={pending} checked={item.reminders.speech} onChange={speech => void update({ ...item, reminders: { ...item.reminders, speech } })} /></div>
      {item.reminders.speech && <BuffAudioSettings item={item} speech={speech} otherAudioIds={otherAudioIds} onChange={onChange} onSpeechChange={onSpeechChange} onPreview={onPreview} />}
      <Button className="buff-remove" type="text" danger icon={<Trash2 size={14} />} disabled={pending} onClick={() => void onRemove()}>删除此 BUFF</Button>
    </div>
  </section>
  return <Popover trigger="click" placement="bottomRight" arrow={false} destroyOnHidden open={open} onOpenChange={setOpen} classNames={{ root: 'buff-settings-popover' }} content={content}><Tooltip title={`${item.name} · ${status}`}><button className={`buff-icon ${present && item.enabled ? 'visible' : ''}`} aria-label={`${item.name} · BUFF 设置`}><img src={item.image} alt="" /><span className="buff-status" />{seconds != null && item.enabled && <span className="buff-seconds">{Math.ceil(seconds)}</span>}</button></Tooltip></Popover>
}
