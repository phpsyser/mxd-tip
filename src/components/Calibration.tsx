import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Drawer, Radio, Select, Space, Tag } from 'antd'
import { Check, RefreshCw, ScanSearch, Trash2 } from 'lucide-react'
import type { Monitor } from '../hooks/useMonitor'
import { regionNames, type Rect, type RegionKey, type Settings } from '../domain/types'
import { signature } from '../vendor/maple/consumables/vision.js'
import { toPixelRect } from '../vendor/maple/core/geometry.js'

type Props = { open: boolean; onClose: () => void; monitor: Monitor; settings: Settings; onChange: (settings: Settings) => void; itemId?: string }
export function Calibration({ open, onClose, monitor, settings, onChange, itemId }: Props) {
  const [target, setTarget] = useState<string>('exp'), [source, setSource] = useState('')
  const item = settings.consumables.find(value => `item:${value.id}` === target)
  const regionKey = target as RegionKey
  const label = item ? `${item.name} 快捷格` : regionNames[regionKey]
  useEffect(() => { if (open && itemId) { setTarget(`item:${itemId}`); setMode('manual') } }, [open, itemId])
  const [selection, setSelection] = useState<Rect | null>(null), [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<'manual' | 'auto'>('manual')
  const surface = useRef<HTMLDivElement>(null), start = useRef<{ x: number; y: number } | null>(null)
  const refresh = () => { try { setSource(monitor.snapshot(regionKey === 'game')); setError(null); setSelection(null) } catch (cause) { setError((cause as Error).message) } }
  useEffect(() => { if (open && monitor.state === 'connected') refresh() }, [open, regionKey]) // A new region gets a frozen frame in the correct coordinate space.
  function point(event: React.PointerEvent) { const bounds = surface.current!.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)), y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)) } }
  const saved = item ? item.region : settings.regions[regionKey], automatic = item ? undefined : monitor.reading?.regions[regionKey]
  const shown = selection ?? (mode === 'auto' ? automatic : saved)
  function save() {
    const region = mode === 'auto' ? automatic : selection
    if (!region) return
    if (item) {
      const image = surface.current?.querySelector('img')
      if (!image?.naturalWidth) { setError('画面尚未就绪，请刷新后重新校准'); return }
      const box = toPixelRect(region, image.naturalWidth, image.naturalHeight)
      const canvas = document.createElement('canvas'); canvas.width = box.width; canvas.height = box.height
      const context = canvas.getContext('2d', { willReadFrequently: true })!
      context.drawImage(image, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height)
      const pixels = signature(context.getImageData(0, 0, box.width, box.height))
      onChange({ ...settings, consumables: settings.consumables.map(value => value.id === item.id ? { ...value, region, signature: pixels } : value) })
    } else onChange({ ...settings, regions: regionKey === 'game' ? { game: region } : { ...settings.regions, [regionKey]: region }, consumables: regionKey === 'game' ? settings.consumables.map(({ region: _, signature: __, ...value }) => value) : settings.consumables })
    setSelection(null)
  }
  return <Drawer title={<span className="title-with-icon"><ScanSearch size={18} />识别校准</span>} open={open} onClose={onClose} size={900} className="calibration-drawer" extra={<Button icon={<RefreshCw size={14} />} disabled={monitor.state !== 'connected'} onClick={refresh}>刷新画面</Button>}>
    <p className="muted">{item ? '框选完整快捷格，包含药品图标和底部数量。' : '选择要识别的区域，在画面上拖动框选。经验与血蓝保留完整数字，小地图只框地形。'}</p>
    <div className="calibration-toolbar"><Select aria-label="校准项目" value={target} onChange={value => { setTarget(value); setMode('manual') }} options={[...Object.entries(regionNames).map(([value, label]) => ({ value, label })), ...settings.consumables.map(item => ({value: `item:${item.id}`, label: `${item.name} 快捷格`}))]} style={{ width: 180 }} /><Radio.Group value={mode} onChange={event => { setMode(event.target.value); setSelection(null) }} optionType="button" options={[{ value: 'manual', label: '手动框选' }, { value: 'auto', label: '自动识别', disabled: !automatic }]} />{saved && <Tag color="green">已保存</Tag>}</div>
    {error && <Alert title={error} type="warning" showIcon />}
    {source ? <div ref={surface} className={`calibration-surface ${mode === 'manual' ? 'selectable' : ''}`} onPointerDown={event => { if (mode !== 'manual') return; event.currentTarget.setPointerCapture(event.pointerId); start.current = point(event); setSelection(null) }} onPointerMove={event => { if (!start.current) return; const end = point(event); setSelection({ x: Math.min(start.current.x, end.x), y: Math.min(start.current.y, end.y), width: Math.abs(end.x - start.current.x), height: Math.abs(end.y - start.current.y) }) }} onPointerUp={() => { start.current = null }}>
      <img draggable={false} src={source} alt="当前游戏画面，用鼠标拖动框选识别区域" />
      {shown && <div className="selection-rect" style={{ left: `${shown.x * 100}%`, top: `${shown.y * 100}%`, width: `${shown.width * 100}%`, height: `${shown.height * 100}%` }}><span>{label}</span></div>}
    </div> : <div className="calibration-placeholder"><ScanSearch size={32} /><h3>先选择冒险岛窗口</h3><p>连接游戏后即可在实时截图上校准。</p><Button type="primary" onClick={() => void monitor.connect()} loading={monitor.state === 'loading'}>选择游戏窗口</Button></div>}
    <div className="calibration-footer"><span className="muted">{regionKey === 'game' ? '修改游戏内容区后，需要重新校准其他选区。' : '自动定位成功时，无需手动设置。手动选区优先。'}</span><Space><Button disabled={!saved} icon={<Trash2 size={14} />} onClick={() => { if (item) onChange({ ...settings, consumables: settings.consumables.map(value => value.id === item.id ? { ...value, region: undefined, signature: undefined } : value) }); else { const regions = { ...settings.regions }; delete regions[regionKey]; onChange({ ...settings, regions }); } setSelection(null) }}>清除选区</Button><Button type="primary" icon={<Check size={14} />} onClick={save} disabled={mode === 'auto' ? !automatic : !selection || selection.width < .005 || selection.height < .005}>保存选区</Button></Space></div>
  </Drawer>
}
