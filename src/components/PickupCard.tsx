import { memo, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Alert, App, Button, InputNumber, Modal, Tooltip } from 'antd'
import { Check, Clock3, EyeOff, Info, Package, Pencil, Settings, X } from 'lucide-react'
import type { Loot, LootItem } from '../domain/loot'
import { badgeQuantity, groupPickupItems, pickupAmount, pickupValuation, type LootGroup } from '../domain/maple-loot'
import type { Monitor } from '../hooks/useMonitor'
import { itemIcon } from '../services/item-icon'
import { assetUrl } from '../services/assets'
import './PickupCard.css'

type Props = {
  loot: Loot; netMesos: number | null; startMesos: number | null
  perHour: number | null; unit: 'hour' | 'minute'
  connected: boolean; recording: Monitor['recording']; enabled: boolean; balanceEnabled: boolean; hidden: boolean
  onHide: () => void
  onSettings: () => void; onCalibrate: () => void
  onPrice: Monitor['setLootPrice']; onEdit: Monitor['beginLootEdit']
}
const format = new Intl.NumberFormat('zh-CN'), compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })
const amount = (value: number | bigint | null) => value === null ? '—' : format.format(value)
const nameOf = (item: LootItem) => item.repair?.name ?? (item.namePending ? '名称待确认' : item.name)
function ItemIcon({ item }: { item: LootItem }) {
  const icon = item.repair?.catalog ?? item.catalog ?? item.displayIcon
  const source = item.repair?.image ?? (icon ? itemIcon(icon.id) : null)
  return source ? <img className="loot-item-icon" src={source} alt="" loading="lazy" decoding="async" /> : <span className="loot-item-icon unknown" aria-hidden="true">?</span>
}
export const PickupCard = memo(function PickupCard({ loot, netMesos, startMesos, perHour, unit, connected, recording, enabled, balanceEnabled, hidden, onHide, onSettings, onCalibrate, onPrice, onEdit }: Props) {
  const [open, setOpen] = useState(false), [tab, setTab] = useState<'items' | 'recent'>('items')
  const [calibrate, setCalibrate] = useState(false)
  const [editing, setEditing] = useState<LootGroup | null>(null)
  const [priceEditing, setPriceEditing] = useState(false)
  const tabId = useId()
  const groups = useMemo(() => groupPickupItems(loot.items.map((item, index) => ({ ...item, source: { original: item, index } })), 'mxdc'), [loot.items])
  const items = useMemo(() => groups.filter(item => item.quantity || item.unknownQuantity).sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name, 'zh-CN')), [groups])
  const valuation = useMemo(() => pickupValuation(loot.items, netMesos, 'mxdc'), [loot.items, netMesos])
  const hasLoot = netMesos !== null || loot.items.length > 0
  const editable = connected && recording !== 'idle'
  const recent = loot.recent[0]
  const awaiting = connected && recording === 'recording' && enabled && !items.length && !loot.recent.length && !loot.mesos
  useEffect(() => { setCalibrate(false); if (!awaiting) return; const timer = setTimeout(() => setCalibrate(true), 60_000); return () => clearTimeout(timer) }, [awaiting])
  useEffect(() => { if (!connected) setEditing(null) }, [connected])
  const show = (next: typeof tab) => { setTab(next); setOpen(true) }
  const empty = !enabled ? '拾取统计已关闭' : !connected && !hasLoot ? '连接并开始记录后，拾取会显示在这里。' : recording === 'recording' ? '等待拾取' : recording === 'idle' ? '等待开始记录' : '暂无物品拾取'
  const details = `金币净变化 ${amount(netMesos)} · 物品售出估值 ${amount(valuation.sales)} · 待估物品种类 ${valuation.pending}`
  return <>
    {!hidden && <section className="panel metric-card loot-card pickup-ui" aria-label="战利品">
      <header className="metric-header"><div className="metric-title"><img src={assetUrl('/images/mesos.png')} alt="" /><div><h2>战利品{!connected && recording !== 'idle' && <small className="loot-disconnected">共享已断开</small>}</h2>{hasLoot && <div className="loot-subtitle"><Tooltip title={details}><button type="button" className="loot-value" aria-haspopup="dialog" onClick={() => show('items')}><span>估值</span><strong>{amount(valuation.total)}</strong><span>金币</span></button></Tooltip></div>}</div></div><Button type="text" className="gear" aria-label="战利品设置" icon={<Settings size={16} />} onClick={onSettings} /></header>
      <div className={`pickup-track ${items.length ? '' : 'is-empty'}`}>
        {items.map(item => <Tooltip key={item.key} title={`${nameOf(item)} · ${pickupAmount(item.quantity, item.unknownQuantity > 0, 'zh-CN')}${item.unitPrice !== null ? ` · 单价 ${amount(item.unitPrice)}` : ''}`}><button type="button" className="pickup-tile" aria-label={`${nameOf(item)} ${pickupAmount(item.quantity, item.unknownQuantity > 0, 'zh-CN')}`} onClick={() => editable ? setEditing(item) : show('items')}><ItemIcon item={item} /><b>{badgeQuantity(item.quantity, item.unknownQuantity > 0)}</b></button></Tooltip>)}
        {!items.length && <div className={!enabled ? 'loot-disabled-state' : 'loot-preparation'}>{!enabled && <span className="loot-disabled-icon"><EyeOff size={16} /></span>}{!enabled || !connected && recording === 'idle' ? <><strong>{!enabled ? empty : '拾取记录'}</strong><span>{!enabled ? '在右上角设置中开启拾取统计，即可记录掉落物品。' : empty}</span></> : <span>{empty}</span>}</div>}
      </div>
      {calibrate && <button type="button" className="loot-calibrate" onClick={onCalibrate}>校准识别位置</button>}
      {(recent || startMesos !== null) && <button type="button" className="loot-just-picked pickup-recent-trigger" onClick={() => show('recent')}><span className="loot-just-main"><span className="loot-just-label">最新拾取</span><span>{recent?.kind === 'mesos' ? `拾取金币 +${amount(recent.amount)}` : recent ? `${recent.namePending ? '名称待确认' : recent.name} ${recent.quantity !== null ? '×' + amount(recent.quantity) : '?'}` : '暂无最近拾取'}</span></span>{startMesos !== null && <span className="loot-start"><span className="loot-just-label">起始金币</span><strong>{amount(startMesos)}</strong></span>}</button>}
      {hasLoot && <button type="button" className="pickup-show-all" onClick={() => show('items')}>查看全部</button>}
      {!enabled && !balanceEnabled && !loot.initialized && <div className="wallet-disabled"><div className="wallet-disabled-bar"><span className="wallet-disabled-state"><EyeOff size={14} />已关闭识别</span><button type="button" className="recognition-hide" onClick={onHide}><X size={14} />隐藏卡片</button></div></div>}
      {(netMesos !== null || perHour !== null) && <footer className="loot-footer"><div className="loot-gold-line"><span><img src={assetUrl('/images/mesos.png')} alt="" width="20" height="20" /><strong aria-label="金币净变化" className={netMesos !== null && netMesos < 0 ? 'negative' : ''}>{netMesos !== null && netMesos > 0 ? '+' : ''}{amount(netMesos)}</strong></span><span><b aria-label="金币效率">{perHour === null ? '—' : compact.format(perHour / (unit === 'minute' ? 60 : 1))}</b><small>/{unit === 'hour' ? '时' : '分'}</small></span></div></footer>}
    </section>}
    <Modal open={open} onCancel={() => setOpen(false)} afterClose={() => { setTab('items'); setPriceEditing(false) }} keyboard={!priceEditing && !editing} title="战利品" footer={null} centered width={600} className="pickup-ui pickup-dialog-host" destroyOnHidden closeIcon={<X size={18} />}>
      <section className="pickup-statistics pickup-dialog"><header className="valuation-detail"><div className="loot-total"><img src={assetUrl('/images/mesos.png')} width="32" height="32" alt="" /><div><h3>本场估值</h3><strong className={valuation.total !== null && valuation.total < 0n ? 'negative' : ''}>{amount(valuation.total)} <small>金币</small></strong></div></div><dl><div><dt>金币净变化</dt><dd>{amount(netMesos)}</dd></div><div><dt>物品售出估值</dt><dd>{amount(valuation.sales)}</dd></div><div><dt>待估物品种类</dt><dd className={valuation.pending ? 'pending' : ''}>{valuation.pending}</dd></div></dl><p><Info size={13} />按本场全部拾取数量估值。卖货所得也计入金币净变化。</p></header>
      <div className="loot-dialog-tabs" role="tablist" aria-label="战利品明细" onKeyDown={event => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); const next = event.key === 'Home' || event.key !== 'End' && tab === 'recent' ? 'items' : 'recent'; setTab(next); event.currentTarget.querySelector<HTMLButtonElement>(`[data-tab="${next}"]`)?.focus() }}>
        {(['items', 'recent'] as const).map(key => <button type="button" role="tab" data-tab={key} id={`${tabId}-${key}`} aria-controls={`${tabId}-panel`} aria-selected={tab === key} tabIndex={tab === key ? 0 : -1} key={key} onClick={() => setTab(key)}>{key === 'items' ? <Package size={15} /> : <Clock3 size={15} />}{key === 'items' ? '物品汇总' : '最近拾取'}<span>{key === 'items' ? groups.length : loot.recent.length}</span></button>)}
      </div><div className="loot-tab-panel" role="tabpanel" id={`${tabId}-panel`} aria-labelledby={`${tabId}-${tab}`}>
        {tab === 'items' ? <LootTable groups={groups} editable={editable} onEdit={setEditing} onPrice={onPrice} onEditing={setPriceEditing} /> : <div className="loot-scroll" tabIndex={0}>{loot.recent.length ? <ul className="loot-recent">{loot.recent.map(event => <li key={event.sequence}><time>{new Date(event.capturedAt).toLocaleTimeString('zh-CN', { hour12: false })}</time><span>{event.kind === 'mesos' ? '拾取金币' : event.namePending ? '名称待确认' : event.name}</span><strong>{event.kind === 'mesos' ? '+' + amount(event.amount) : event.quantity === null ? '数量未确认' : '×' + amount(event.quantity)}</strong></li>)}</ul> : <p className="pickup-status">暂无最近拾取</p>}{loot.gaps.length > 0 && <details><summary>部分时段可能漏记（{loot.gaps.length}）</summary>{loot.gaps.map((gap, i) => <p key={i}>{new Date(gap.startedAt).toLocaleTimeString('zh-CN')} – {new Date(gap.endedAt).toLocaleTimeString('zh-CN')}</p>)}</details>}</div>}
      </div></section>
    </Modal>
    {editing && <QuantityEditor key={editing.key} group={editing} begin={onEdit} onClose={() => setEditing(null)} />}
  </>
})

function LootTable({ groups, editable, onEdit, onPrice, onEditing }: { groups: LootGroup[]; editable: boolean; onEdit: (item: LootGroup) => void; onPrice: Props['onPrice']; onEditing: (value: boolean) => void }) {
  const [sort, setSort] = useState<'quantity' | 'value'>('quantity'), [limit, setLimit] = useState(12)
  const [edit, setEdit] = useState<string | null>(null), [draft, setDraft] = useState(''), [saving, setSaving] = useState(false), [error, setError] = useState('')
  const sorted = useMemo(() => [...groups].sort((a, b) => { if (sort === 'value') { const diff = (b.pricedQuantity ? b.sellValue : -1n) - (a.pricedQuantity ? a.sellValue : -1n); if (diff) return diff > 0n ? 1 : -1 } return b.quantity - a.quantity || b.unknownQuantity - a.unknownQuantity || a.name.localeCompare(b.name, 'zh-CN') }), [groups, sort])
  useEffect(() => { if (limit >= groups.length) return; const frame = requestAnimationFrame(() => setLimit(value => value + 16)); return () => cancelAnimationFrame(frame) }, [groups.length, limit])
  useEffect(() => { onEditing(edit !== null); return () => onEditing(false) }, [edit, onEditing])
  async function save(item: LootGroup) {
    const value = draft.trim() === '' ? null : Number(draft)
    if (value !== null && (!Number.isSafeInteger(value) || value < 0)) { setError('单价必须为非负整数'); return }
    setSaving(true); setError('')
    try { await onPrice(item.key, value); setEdit(null) } catch (cause) { setError((cause as Error).message) } finally { setSaving(false) }
  }
  const display = (value: number | bigint) => { const full = amount(value); return full.length > 9 ? compact.format(value) : full }
  if (!groups.length) return <p className="loot-table-empty">暂无物品拾取</p>
  return <div className="loot-table-wrap"><div className="loot-table-toolbar"><div className="loot-sort" role="group" aria-label="物品排序"><button type="button" aria-pressed={sort === 'quantity'} onClick={() => setSort('quantity')}>按数量</button><button type="button" aria-pressed={sort === 'value'} onClick={() => setSort('value')}>按估值</button></div></div><div className="loot-scroll" tabIndex={0}><table className="loot-table" aria-busy={limit < sorted.length}><thead><tr><th>物品</th><th className="num">数量</th><th className="num">单价</th><th className="num">小计</th></tr></thead><tbody>{sorted.slice(0, limit).map(item => <tr key={item.key}><td><button type="button" className="loot-item-name" disabled={!editable} onClick={() => onEdit(item)}><ItemIcon item={item} /><span>{nameOf(item)}{item.truncated && <small>名称截断</small>}</span></button></td><td className="num" title={pickupAmount(item.quantity, item.unknownQuantity > 0, 'zh-CN')}><button type="button" className="loot-price-btn" aria-label={`修改数量 ${nameOf(item)}`} disabled={!editable} onClick={() => onEdit(item)}><strong className="loot-price-text">{!item.quantity && item.unknownQuantity ? '?' : `×${display(item.quantity)}${item.unknownQuantity ? '+?' : ''}`}</strong><Pencil size={10} className="loot-price-pencil" /></button>{item.unknownQuantity > 0 && <small className="loot-unknown">数量未确认</small>}</td><td className="num muted-num">{edit === item.key ? <><span className="loot-inline-edit"><input autoFocus aria-label={`单价 ${nameOf(item)}`} className="loot-price-input" inputMode="numeric" type="number" min="0" step="1" value={draft} disabled={saving} onChange={event => { setDraft(event.target.value); setError('') }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void save(item) } else if (event.key === 'Escape') { event.stopPropagation(); setEdit(null) } }} /><button type="button" className="loot-edit-btn is-save" aria-label="保存单价" disabled={saving} onClick={() => void save(item)}><Check size={11} /></button><button type="button" className="loot-edit-btn" aria-label="取消单价编辑" disabled={saving} onClick={() => setEdit(null)}><X size={11} /></button></span>{error && <small className="loot-error" role="alert">{error}</small>}</> : <button type="button" className={`loot-price-btn ${item.hasCustomPrice ? 'is-custom' : ''}`} disabled={!editable} aria-label={`编辑单价 ${nameOf(item)}`} title={amount(item.unitPrice)} onClick={() => { setEdit(item.key); setDraft(item.unitPrice === null ? '' : String(item.unitPrice)); setError('') }}><span className="loot-price-text">{item.unitPrice === null ? '—' : display(item.unitPrice)}</span><Pencil size={10} className="loot-price-pencil" /></button>}</td><td className="num"><span className="loot-subtotal" title={item.pricedQuantity ? amount(item.sellValue) : undefined}>{!item.quantity && !item.unknownQuantity ? '0' : item.pricedQuantity ? display(item.sellValue) : '待估'}</span>{item.pricedQuantity > 0 && (item.pricedQuantity < item.quantity || item.unknownQuantity > 0) && <small className="loot-unknown">待估 ×{amount(item.quantity - item.pricedQuantity)}{item.unknownQuantity ? '+?' : ''}</small>}</td></tr>)}</tbody></table></div></div>
}

function QuantityEditor({ group, begin, onClose }: { group: LootGroup; begin: Props['onEdit']; onClose: () => void }) {
  const { message } = App.useApp()
  const [source, setSource] = useState(group.sources[0]), [draft, setDraft] = useState<number | null>(null)
  const [edit, setEdit] = useState<Awaited<ReturnType<Props['onEdit']>> | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const current = useRef(true)
  useEffect(() => {
    current.current = true; let active = true, opened: typeof edit = null
    setEdit(null); setDraft(null); setError('')
    if (source?.original.firstSequence !== undefined) void begin(source.original.firstSequence).then(next => { opened = next; if (active) { setEdit(next); setDraft(next.item.quantity) } else return next.cancel() }).catch(cause => { if (active) setError(cause.message) })
    return () => { active = false; current.current = false; if (opened) void opened.cancel().catch(cause => message.error(cause.message)) }
  }, [begin, source, message])
  async function save() {
    if (!edit || draft === null || busy) return
    if (!Number.isSafeInteger(draft) || draft < 0) { setError('数量必须为非负整数'); return }
    setBusy(true); setError('')
    try { await edit.commit(draft); if (current.current) onClose() } catch (cause) { if (current.current) setError((cause as Error).message) } finally { if (current.current) setBusy(false) }
  }
  return <Modal open title="修正拾取数量" width={360} centered onCancel={onClose} mask={{ closable: !busy }} closable={!busy} keyboard={!busy} onOk={() => void save()} confirmLoading={busy} okButtonProps={{ disabled: !edit || draft === null }} okText="保存" cancelText="取消" cancelButtonProps={{ disabled: busy }}><div className="loot-quantity-editor"><strong>{nameOf(group)}</strong>{group.sources.length > 1 && <label>选择拾取记录<select value={source.index} disabled={busy} onChange={event => setSource(group.sources.find(row => row.index === Number(event.target.value))!)}>{group.sources.map(row => <option value={row.index} key={row.index}>{nameOf(row.original)} · ×{row.original.quantity}</option>)}</select></label>}<label>已拾取数量<InputNumber autoFocus aria-label="已拾取数量" min={0} max={Number.MAX_SAFE_INTEGER} value={draft} disabled={!edit || busy} onChange={setDraft} onPressEnter={() => void save()} /></label><p>修改当前记录的数量，编辑期间新增的拾取会继续累计。</p>{error && <Alert type="error" title={error} />}</div></Modal>
}
