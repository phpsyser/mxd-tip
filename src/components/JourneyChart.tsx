import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Popover, Tooltip } from 'antd'
import { ChevronLeft, ChevronRight, Hand, MoreHorizontal, RotateCcw, ScanLine, ZoomIn, ZoomOut } from 'lucide-react'
import uPlot from 'uplot'
import { deriveJourneyRatePoints } from '../vendor/maple/core/session-journey.js'
import { constrainJourneyRange, createJourneyNavigation, zoomJourneyRange } from '../vendor/maple/ui/journey-chart-navigation.js'
import { journeyIntervals, journeyPeakLabelPosition, journeyRelativeRate } from '../vendor/maple/ui/journey-chart-presentation.js'
import { buildChartModel, paddedRange } from '../vision/maple-journey.js'
import type { Journey, JourneyRate } from '../domain/journey'
import 'uplot/dist/uPlot.min.css'
import './JourneyChart.css'
import { assetUrl } from '../services/assets'

type Range = { min: number; max: number }
type Preset = 'all' | 15 | 5 | null
type Position = { left: number; top: number }
type Layout = { left: number; top: number; width: number; height: number; averageY: number | null; peak: Position | null; latest: Position | null }
type Props = { journey: Journey; elapsed: number; average: number | null; unit: 'hour' | 'minute'; status: 'idle' | 'recording' | 'paused' | 'interrupted' | 'ended' }
const decimal = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 })
const compactRate = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 2 })
const compactNumber = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })
const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 2 })
const relativePercent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' })
function clock(at: number, span = 1) { return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', ...(span <= 120 ? { second: '2-digit' as const } : {}), ...(span >= 86400 ? { month: 'numeric' as const, day: 'numeric' as const } : {}), hourCycle: 'h23' }).format(at) }
const formatRate = (value: number | null, unit: Props['unit']) => value === null ? '—' : `${compactRate.format(value / (unit === 'minute' ? 60 : 1))}/${unit === 'minute' ? '分' : '时'}`

export const JourneyChart = memo(function JourneyChart({ journey, elapsed, average, unit, status }: Props) {
  const root = useRef<HTMLDivElement>(null), plot = useRef<uPlot | null>(null), outer = useRef<HTMLDivElement>(null)
  const peakLabel = useRef<HTMLButtonElement>(null), frame = useRef(0), visible = useRef(true)
  const [preset, setPreset] = useState<Preset>('all'), [mode, setMode] = useState<'select' | 'pan'>('select')
  const [range, setRangeState] = useState<Range>({ min: journey.startedAt / 1000, max: journey.startedAt / 1000 + 60 })
  const [interacting, setInteracting] = useState(false), [selection, setSelection] = useState<{ at: number; pinned: boolean } | null>(null)
  const [layout, setLayout] = useState<Layout>({ left: 0, top: 30, width: 0, height: 0, averageY: null, peak: null, latest: null })
  const [peakSize, setPeakSize] = useState({ width: 0, height: 0 })
  const [collapsed, setCollapsed] = useState(true), [menu, setMenu] = useState(false)
  const heading = useRef<HTMLDivElement>(null), header = useRef<HTMLDivElement>(null), toolbar = useRef<HTMLDivElement>(null)
  const seconds = Math.floor(elapsed / 1000)
  const points = useMemo(() => [...journey.points].sort((a, b) => a.activeDurationMs - b.activeDurationMs || a.capturedAt - b.capturedAt), [journey.points])
  const rates: JourneyRate[] = useMemo(() => deriveJourneyRatePoints(points, undefined, undefined, journey.version), [points, journey.version])
  const model = useMemo(() => buildChartModel(points, rates, journey, seconds * 1000, status === 'recording', Date.now()), [points, rates, journey, seconds, status])
  const min = model.entries[0]?.x ?? journey.startedAt / 1000
  const bounds = useMemo(() => ({ min, max: Math.max(min + 60, model.entries.at(-1)?.x ?? min, journey.updatedAt / 1000) }), [min, model, journey.updatedAt])
  const peak = useMemo(() => rates.reduce<JourneyRate | null>((best, rate) => rate.value === null ? best : best === null || rate.value > best.value! ? rate : best, null), [rates])
  const usable = rates.some(rate => rate.value !== null), span = range.max - range.min
  const following = range.min <= bounds.min + .01 && range.max >= bounds.max - .01
  const progress = bounds.max - bounds.min > span ? (range.min - bounds.min) / (bounds.max - bounds.min - span) * 1000 : 0
  const selected = selection ? rates.find(rate => rate.source.capturedAt === selection.at) : undefined
  const recent = status === 'interrupted' ? '画面中断' : status === 'paused' ? '已暂停' : journey.pendingExpSince !== undefined ? '经验确认中' : rates.at(-1)?.value == null ? '积累中' : formatRate(rates.at(-1)!.value, unit)
  const state = useRef({ model, bounds, range, preset, mode, rates, average, unit, peak, interacting, selection })
  useLayoutEffect(() => { state.current = { model, bounds, range, preset, mode, rates, average, unit, peak, interacting, selection } })
  const setRange = useCallback((requested: Range, nextPreset: Preset = null) => {
    const next = constrainJourneyRange(requested, state.current.bounds)
    state.current.range = next; state.current.preset = nextPreset
    setRangeState(next); setPreset(nextPreset)
    plot.current?.setScale('x', next); plot.current?.setCursor({ left: -10, top: -10 })
  }, [])
  const reset = useCallback(() => { setSelection(null); setRange(state.current.bounds, 'all') }, [setRange])
  const pin = useCallback((at: number) => {
    const selection = { at, pinned: true }
    state.current.selection = selection; setSelection(selection)
    const { range } = state.current, x = at / 1000
    if (x < range.min || x > range.max) { const half = (range.max - range.min) / 2; setRange({ min: x - half, max: x + half }) }
    root.current?.focus({ preventScroll: true })
  }, [setRange])
  const closeReading = useCallback(() => { state.current.selection = null; setSelection(null); plot.current?.setCursor({ left: -10, top: -10 }); root.current?.focus({ preventScroll: true }) }, [])
  const draw = useCallback(() => {
    frame.current = 0
    if (!plot.current || !visible.current || document.hidden) return
    const { model, bounds, preset, range } = state.current
    const next = preset === 'all' ? bounds : preset === null ? constrainJourneyRange(range, bounds) : { min: Math.max(bounds.min, bounds.max - preset * 60), max: bounds.max }
    state.current.range = next; setRangeState(next)
    const element = root.current!
    plot.current.batch(() => {
      if (plot.current!.width !== element.clientWidth || plot.current!.height !== element.clientHeight) plot.current!.setSize({ width: Math.max(1, element.clientWidth), height: Math.max(1, element.clientHeight) })
      plot.current!.setData(model.data); plot.current!.setScale('x', next)
    })
  }, [])
  const requestDraw = useCallback(() => { if (!frame.current) frame.current = requestAnimationFrame(draw) }, [draw])
  useEffect(() => {
    const element = root.current!
    const styles = getComputedStyle(element), color = styles.getPropertyValue('--exp-value').trim()
    const border = styles.getPropertyValue('--border').trim(), muted = styles.getPropertyValue('--muted').trim()
    const navigation = createJourneyNavigation({ bounds: () => state.current.bounds, range: () => state.current.range, mode: () => state.current.mode, wheelZoom: () => 'always', change: setRange, reset,
      interacting: (value: boolean) => { state.current.interacting = value; setInteracting(value); if (value) plot.current?.setCursor({ left: -10, top: -10 }) },
      tap: (u: uPlot, left: number) => {
        const at = u.posToVal(left, 'x') * 1000, { range, rates } = state.current
        const nearest = rates.filter(rate => rate.source.capturedAt / 1000 >= range.min && rate.source.capturedAt / 1000 <= range.max).reduce<JourneyRate | null>((best, rate) => !best || Math.abs(rate.source.capturedAt - at) < Math.abs(best.source.capturedAt - at) ? rate : best, null)
        if (nearest) pin(nearest.source.capturedAt)
      } })
    function syncLayout(u: uPlot) {
      const left = u.bbox.left / uPlot.pxRatio, top = u.bbox.top / uPlot.pxRatio, height = u.bbox.height / uPlot.pxRatio
      const { peak, rates, range, average } = state.current
      const position = (rate: JourneyRate | null | undefined) => rate?.value != null && rate.source.capturedAt / 1000 >= range.min && rate.source.capturedAt / 1000 <= range.max ? { left: left + u.valToPos(rate.source.capturedAt / 1000, 'x'), top: top + u.valToPos(rate.value, 'y') } : null
      const averageY = average === null || !rates.some(rate => rate.value !== null) ? null : top + u.valToPos(average, 'y')
      setLayout({ left, top, height, width: u.bbox.width / uPlot.pxRatio, averageY: averageY !== null && Number.isFinite(averageY) && averageY >= top && averageY <= top + height ? averageY : null, peak: position(peak), latest: position([...rates].reverse().find(rate => rate.value !== null)) })
    }
    const fill = (u: uPlot) => { const gradient = u.ctx.createLinearGradient(0, u.bbox.top, 0, u.bbox.top + u.bbox.height); gradient.addColorStop(0, `${color}26`); gradient.addColorStop(1, 'transparent'); return gradient }
    const paths = uPlot.paths.spline!()
    plot.current = new uPlot({ width: Math.max(1, element.clientWidth), height: Math.max(1, element.clientHeight), padding: [30, u => u.width <= 480 ? 8 : 24, 0, 0], legend: { show: false },
      cursor: { ...navigation.cursor, x: true, y: false, points: { size: 7, show: (_u, index) => { const dot = document.createElement('div'); dot.className = index === 3 ? 'journey-hover-point' : 'journey-hidden-point'; return dot } } },
      scales: { x: { time: true, range: () => [state.current.range.min, state.current.range.max] }, y: { range: (_u, min, max) => state.current.average !== null && Number.isFinite(min) && Number.isFinite(max) ? paddedRange(Math.min(min, state.current.average), Math.max(max, state.current.average)) : paddedRange(min, max) } },
      axes: [{ stroke: muted, font: `11px ${styles.fontFamily}`, size: 30, space: 80, gap: 8, grid: { show: false }, ticks: { stroke: border, size: 4 }, border: { stroke: border }, values: (u, values) => values.map(value => {
        const text = clock(value * 1000, (u.scales.x.max ?? 0) - (u.scales.x.min ?? 0)), x = u.bbox.left / uPlot.pxRatio + u.valToPos(value, 'x')
        return u.width <= 480 && (x - u.ctx.measureText(text).width / 2 < 0 || x + u.ctx.measureText(text).width / 2 > u.width) ? '' : text
      }) }, { stroke: muted, font: `11px ${styles.fontFamily}`, size: (u, values) => u.width <= 480 ? Math.max(32, ...((values ?? []).map(value => u.ctx.measureText(String(value)).width + 10))) : 48, space: 40, gap: 8, values: (_u, values) => values.map(value => compactNumber.format(value / (state.current.unit === 'minute' ? 60 : 1))), grid: { stroke: '#edf0ee', width: 1 }, ticks: { show: false }, border: { show: false } }],
      series: [{}, { stroke: color, width: 1.75, fill, cap: 'round', spanGaps: false, points: { show: false }, paths }, { stroke: color, width: 1.75, fill, dash: [7, 5], cap: 'round', spanGaps: false, points: { show: false }, paths }, { stroke: 'transparent', width: 0, points: { show: true, size: 4, width: 1.25, stroke: color, fill: '#fff', filter: u => {
        const { entries } = state.current.model, { range } = state.current
        const visible = entries.flatMap((entry, i) => entry.x >= range.min && entry.x <= range.max && entry.value !== null && !entry.tail ? [i] : [])
        return visible.length <= u.over.clientWidth / 20 ? visible : visible.filter(i => entries[i - 1]?.value == null && entries[i + 1]?.value == null)
      } } }, { stroke: border, width: 1.5, dash: [4, 5], cap: 'round', points: { show: false }, paths }],
      plugins: [navigation.plugin], hooks: { draw: [syncLayout], setSize: [syncLayout], setCursor: [u => {
        if (state.current.selection?.pinned) return
        const entry = u.cursor.idx == null ? undefined : state.current.model.entries[u.cursor.idx]
        const next = entry?.point && entry.value !== null && (u.cursor.left ?? -1) >= 0 && (u.cursor.top ?? -1) >= 0 && !state.current.interacting ? { at: entry.point.capturedAt, pinned: false } : null
        setSelection(old => old?.at === next?.at && old?.pinned === next?.pinned ? old : next)
      }] },
    }, state.current.model.data, element)
    const resize = new ResizeObserver(requestDraw); resize.observe(element)
    const intersection = new IntersectionObserver(entries => { visible.current = entries[0].isIntersecting; if (visible.current) requestDraw() }); intersection.observe(element)
    document.addEventListener('visibilitychange', requestDraw)
    return () => { cancelAnimationFrame(frame.current); frame.current = 0; resize.disconnect(); intersection.disconnect(); document.removeEventListener('visibilitychange', requestDraw); plot.current?.destroy(); plot.current = null }
  }, [pin, requestDraw, reset, setRange])
  useEffect(requestDraw, [model, average, unit, requestDraw])
  useEffect(() => {
    const measure = () => setCollapsed(header.current!.clientWidth < heading.current!.scrollWidth + toolbar.current!.scrollWidth + 16)
    const observer = new ResizeObserver(measure); [header.current!, heading.current!, toolbar.current!].forEach(element => observer.observe(element)); measure()
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!peakLabel.current) return
    const observer = new ResizeObserver(() => { if (peakLabel.current) setPeakSize({ width: peakLabel.current.offsetWidth, height: peakLabel.current.offsetHeight }) })
    observer.observe(peakLabel.current); return () => observer.disconnect()
  }, [peak !== null])
  const intervals = useMemo(() => journeyIntervals(points, rates, journey.events, Math.max(journey.updatedAt, bounds.max * 1000)), [points, rates, journey.events, journey.updatedAt, bounds.max])
  const intervalStyle = (from: number, to: number) => ({ left: `${(Math.max(range.min, from / 1000) - range.min) / span * 100}%`, width: `${Math.max(0, Math.min(range.max, to / 1000) - Math.max(range.min, from / 1000)) / span * 100}%` })
  const peakPosition = journeyPeakLabelPosition(layout, layout.peak, peakSize)
  const selectPreset = (value: 'all' | 15 | 5) => setRange(value === 'all' ? bounds : { min: Math.max(bounds.min, bounds.max - value * 60), max: bounds.max }, value)
  const zoom = (factor: number) => setRange(zoomJourneyRange(range, bounds, factor))
  const pan = (fraction: number) => setRange({ min: range.min + span * fraction, max: range.max + span * fraction })
  const controls = <div className="journey-chart-tools" role="group" aria-label="图表操作"><div className="journey-presets">{(['all', 15, 5] as const).map(value => <button type="button" key={value} aria-pressed={preset === value} onClick={() => selectPreset(value)}>{value === 'all' ? '全程' : `近 ${value} 分钟`}</button>)}</div><div className="journey-modes">{([{ value: 'select', icon: ScanLine, label: '框选范围' }, { value: 'pan', icon: Hand, label: '平移图表' }] as const).map(({ value, icon: Icon, label }) => <Tooltip key={value} title={label}><button type="button" aria-label={label} aria-pressed={mode === value} onClick={() => setMode(value)}><Icon /></button></Tooltip>)}</div>{[{ label: '缩小', icon: ZoomOut, disabled: following, action: () => zoom(2) }, { label: '放大', icon: ZoomIn, disabled: points.length < 2 || span <= 60.5, action: () => zoom(.5) }, { label: '重置缩放', icon: RotateCcw, disabled: following, action: reset }].map(({ label, icon: Icon, disabled, action }) => <Tooltip key={label} title={label}><button type="button" aria-label={label} disabled={disabled} onClick={action}><Icon /></button></Tooltip>)}</div>
  const selectedX = selected ? layout.left + (selected.source.capturedAt / 1000 - range.min) / span * layout.width : -1
  const relative = journeyRelativeRate(selected?.value ?? null, average)
  return <div ref={outer} className={`leveling-journey ${mode === 'pan' ? 'is-panning' : ''} ${interacting ? 'is-interacting' : ''}`}>
    <div ref={header} className="journey-header"><div ref={heading} className="journey-heading"><h2><img src={assetUrl('/images/maple-leaf.png')} width="18" height="18" alt="" />升级效率趋势</h2><dl className="journey-summary"><div><dt>近期效率</dt><dd>{recent}</dd></div></dl></div><div ref={toolbar} className={`journey-toolbar ${collapsed ? 'is-measuring' : ''}`} inert={collapsed} aria-hidden={collapsed}>{controls}</div>{collapsed && <Popover title="图表操作" trigger="click" placement="bottomRight" open={menu} onOpenChange={setMenu} content={<div className="journey-controls-dialog" onKeyDown={event => { if (event.key === 'Escape') setMenu(false) }}>{controls}</div>}><button className="journey-more-button" aria-label="图表操作" aria-expanded={menu}><MoreHorizontal /></button></Popover>}</div>
    <div className="journey-chart-motion">
      {usable && <div className="journey-background" style={{ left: layout.left, top: layout.top, width: layout.width, height: layout.height }} aria-hidden>{intervals.maps.map((interval: { from: number; to: number; label: string | null }, i: number) => <div key={`${interval.from}-${i}`} className={`journey-map-band ${i % 2 ? 'alternate' : ''}`} style={intervalStyle(interval.from, interval.to)}>{Math.max(0, Math.min(range.max, interval.to / 1000) - Math.max(range.min, interval.from / 1000)) / span * layout.width >= 100 && <span className="journey-map-label">{interval.label ?? '未知'}</span>}</div>)}{intervals.gaps.map((interval: { from: number; to: number }) => <div key={interval.from} className="journey-gap-band" style={intervalStyle(interval.from, interval.to)} />)}</div>}
      <div ref={root} className={`journey-chart ${usable ? '' : 'has-no-rates'}`} role="group" tabIndex={0} aria-label="升级效率趋势图" aria-keyshortcuts="+ - ArrowLeft ArrowRight Home End Enter Escape" onKeyDown={event => {
        if (event.target !== event.currentTarget || event.ctrlKey || event.altKey || event.metaKey) return
        if (selection?.pinned && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) { const i = rates.findIndex(rate => rate.source.capturedAt === selection.at), next = event.key === 'Home' ? 0 : event.key === 'End' ? rates.length - 1 : Math.max(0, Math.min(rates.length - 1, i + (event.key === 'ArrowLeft' ? -1 : 1))); pin(rates[next].source.capturedAt) }
        else if (event.key === 'Enter' && rates.length) pin(selected?.source.capturedAt ?? rates.at(-1)!.source.capturedAt)
        else if (event.key === '+' || event.key === '=') zoom(.5)
        else if (event.key === '-') zoom(2)
        else if (event.key === 'ArrowLeft') pan(-.25)
        else if (event.key === 'ArrowRight') pan(.25)
        else if (event.key === 'Escape' && selection?.pinned) closeReading()
        else if (event.key === 'Home' || event.key === 'Escape') reset()
        else return
        event.preventDefault()
      }} />
      {layout.averageY !== null && <div className="journey-average-line" style={{ top: layout.averageY, left: layout.left, width: layout.width }} aria-hidden />}
      {peakPosition && peak && <button ref={peakLabel} type="button" className="journey-peak-label" style={{ ...peakPosition, maxWidth: layout.width }} onClick={() => pin(peak.source.capturedAt)}>峰值 {formatRate(peak.value, unit)}</button>}
      {layout.latest && <span className="journey-latest-dot" style={layout.latest} aria-hidden />}
      {!usable && <div className="journey-empty-state" role="status"><strong>{status === 'interrupted' || status === 'paused' || journey.pendingExpSince !== undefined ? recent : '正在积累效率数据'}</strong><span>连续记录满 1 分钟后开始绘制趋势。</span></div>}
      {selected && selection && selectedX >= layout.left && selectedX <= layout.left + layout.width && <><span className="journey-selected-marker" style={{ left: selectedX }} aria-hidden /><div className={`journey-reading ${selection.pinned ? 'is-pinned' : ''}`} role="region" aria-label={selection.pinned ? '已固定读数' : '效率读数'} style={{ left: Math.max(layout.left + 4, Math.min(selectedX + 12, layout.left + layout.width - Math.min(256, layout.width - 16) - 4)), top: layout.top + 4, width: Math.min(256, layout.width - 16) }} onKeyDown={event => { if (event.key === 'Escape') { closeReading(); event.stopPropagation() } }}><div className="journey-reading-heading"><time>{clock(selected.source.capturedAt)}</time>{selection.pinned && <button aria-label="关闭读数详情" onClick={closeReading}>×</button>}</div><dl aria-live={selection.pinned ? "polite" : "off"} aria-atomic="true"><div><dt>效率</dt><dd>{formatRate(selected.value, unit)}</dd></div>{relative !== null && <div><dt>相对本次平均</dt><dd>{relativePercent.format(relative)}</dd></div>}<div><dt>累计经验</dt><dd>{decimal.format(selected.source.expGained)}</dd></div><div><dt>等级 · 经验进度</dt><dd>Lv.{selected.source.level} · {percent.format(selected.source.expRatio)}</dd></div><div><dt>地图</dt><dd>{selected.source.mapName ?? '未知'}</dd></div></dl><p>{selected.value === null ? '当前读数尚不足以计算阶段效率。' : selected.approximate ? '根据区间经验变化估算的阶段效率。' : '根据已确认读数计算的阶段效率。'}</p></div></>}
    </div>
    {!following && <div className="journey-pan-control"><button aria-label="更早" disabled={progress <= .01} onClick={() => pan(-.5)}><ChevronLeft /></button><input type="range" min="0" max="1000" step="1" value={progress} aria-label="平移时间范围" aria-valuetext={`${clock(range.min * 1000, span)} – ${clock(range.max * 1000, span)}`} onChange={event => { const min = bounds.min + Number(event.target.value) / 1000 * (bounds.max - bounds.min - span); setRange({ min, max: min + span }) }} /><button aria-label="更晚" disabled={progress >= 999.99} onClick={() => pan(.5)}><ChevronRight /></button></div>}
  </div>
})
