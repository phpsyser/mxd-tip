import { useState, type CSSProperties } from 'react'
import { App, Button, InputNumber, Popover, Tooltip } from 'antd'
import { Check, Pencil, Plus, RefreshCw, ScanLine, Trash2, X } from 'lucide-react'
import type { Consumption, Reading, TrackedItem } from '../domain/types'
import { number } from '../domain/statistics'
import { ItemEditor } from './ItemEditor'
import './ConsumableStrip.css'

const states: Record<string, string> = { locating: '定位中', unmatched: '未找到图标', ambiguous: '图标待确认', unreadable: '数量未识别', confirming: '确认中', confirmed: '识别正常' }
type Props = { items: TrackedItem[]; reading: Reading | null; consumption: Consumption[]; connected: boolean; recorded: boolean; onChange: (items: TrackedItem[]) => Promise<void>; onCalibrate: (id: string) => void; onConsumed: (id: string, count: number) => Promise<void> }

function ConsumableItem({ item, items, reading, consumption, connected, recorded, onChange, onCalibrate, onConsumed }: Props & { item: TrackedItem }) {
  const { message } = App.useApp()
  const [open, setOpen] = useState(false), [editing, setEditing] = useState(false), [draft, setDraft] = useState<number | null>(null), [saving, setSaving] = useState(false)
  const row = consumption.find(row => row.id === item.id), consumed = row?.consumed ?? 0
  const quantity = reading?.consumables[item.id] ?? row?.current ?? null
  const state = reading?.consumableStates[item.id]
  const abnormal = connected && ['unmatched', 'ambiguous', 'unreadable'].includes(state ?? '')
  const tone = abnormal ? 'warn' : state === 'confirmed' && connected ? 'ok' : 'neutral'
  const status = !connected ? '未连接' : state ? states[state] : '等待识别'
  function edit() { setDraft(consumed); setEditing(true) }
  async function save() {
    if (draft === null || !Number.isSafeInteger(draft) || draft < 0) return
    setSaving(true)
    try { await onConsumed(item.id, draft); setEditing(false) }
    catch (error) { void message.error((error as Error).message) }
    finally { setSaving(false) }
  }
  async function replace(next: TrackedItem) { await onChange(items.map(value => value.id === item.id ? next : value)) }
  const content = <section className="medicine-popover" role="dialog" aria-label={`${item.name}设置`} onKeyDown={event => {
    if (event.key === 'Escape') { event.stopPropagation(); if (editing) setEditing(false); else setOpen(false) }
  }}>
    <header><img src={item.image} alt="" /><strong>{item.name}</strong><Button type="text" aria-label="关闭消耗品设置" icon={<X size={16} />} onClick={() => setOpen(false)} /></header>
    <div className="medicine-popover-body"><dl className="medicine-detail"><div className={`medicine-stat ${consumed ? 'is-spent' : ''} ${editing ? 'is-editing' : ''}`}>
      <dt className="medicine-stat-head"><span>已用</span>{recorded && connected && !editing && <button className="medicine-edit-trigger" aria-label="修改已用数量" onClick={edit}><Pencil size={11} /></button>}</dt>
      <dd className={editing ? 'medicine-edit-row' : 'medicine-value-wrap'}>{editing ? <><InputNumber autoFocus aria-label="已用数量" value={draft} min={0} max={Number.MAX_SAFE_INTEGER} precision={0} controls={false} disabled={saving} onChange={setDraft} onPressEnter={() => void save()} /><button className="medicine-edit-btn is-save" aria-label="保存已用数量" disabled={saving || draft === null} onClick={() => void save()}><Check size={13} /></button><button className="medicine-edit-btn" aria-label="取消修改" disabled={saving} onClick={() => setEditing(false)}><X size={13} /></button></> : recorded && connected ? <button className="medicine-value-btn" title="修改已用数量" onClick={edit}>{number(consumed)}</button> : number(consumed)}</dd>
    </div><div className="medicine-stat"><dt>剩余</dt><dd>{number(quantity)}</dd></div></dl>
      <p className="medicine-status" data-tone={tone}><i className="state-dot" />{status}</p>
      <label className="medicine-threshold">余量提醒<InputNumber aria-label="消耗品余量提醒" min={0} max={999999} precision={0} value={item.threshold} onChange={value => { if (value !== null) void onChange(items.map(row => row.id === item.id ? { ...row, threshold: value } : row)) }} /></label>
    </div>
    <footer className="medicine-footer"><div className="medicine-footer-actions"><ItemEditor kind="consumable" items={items.filter(row => row.id !== item.id)} onAdd={replace}><button className="medicine-action-btn"><RefreshCw size={13} />更换物品</button></ItemEditor><button className="medicine-calibrate" onClick={() => { setOpen(false); onCalibrate(item.id) }}><ScanLine size={13} />校准快捷栏</button></div><button className="medicine-remove" aria-label="移除消耗品" onClick={() => void onChange(items.filter(row => row.id !== item.id))}><Trash2 size={13} /></button></footer>
  </section>
  return <li className="medicine-row"><Popover trigger="click" open={open} onOpenChange={value => { setOpen(value); if (!value) setEditing(false) }} destroyOnHidden placement="bottomRight" arrow={false} classNames={{ root: 'medicine-popover-root' }} content={content}><Tooltip title={`${item.name} · 已用 ${consumed} · 剩余 ${number(quantity)} · ${status}`}><button className={`metric-item ${recorded && consumed > 0 ? 'spent' : ''} ${abnormal ? 'attention' : ''}`} aria-label={`${item.name} · 消耗品设置`} aria-haspopup="dialog"><img className="medicine-icon" src={item.image} alt="" />{recorded && consumed > 0 && <span className="medicine-badge">−{consumed > 1000 ? `${Math.floor(consumed / 100) / 10}k` : consumed}</span>}</button></Tooltip></Popover></li>
}

export function ConsumableStrip(props: Props) {
  const count = props.items.length, canAdd = count < 12
  return <section className="medicines" aria-label="快捷栏消耗品" style={{ '--slots': Math.max(1, count + Number(canAdd)), '--count': count } as CSSProperties}><div className="medicine-track">
    {count > 0 && <ul className="medicine-rows">{props.items.map(item => <ConsumableItem key={item.id} {...props} item={item} />)}</ul>}
    {canAdd && <ItemEditor kind="consumable" items={props.items} onAdd={item => props.onChange([...props.items, item])}><button className="medicines-add" aria-label="添加消耗品"><Plus /></button></ItemEditor>}
    {!count && <span className="medicines-empty">暂未添加快捷栏药品</span>}
  </div></section>
}
