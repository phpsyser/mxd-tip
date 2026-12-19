import { useId, useMemo, useState } from 'react'
import { presentExpRateChart } from '../vendor/maple/ui/exp-rate-chart.js'
import type { ExperienceChart, Settings } from '../domain/types'
import './RateChart.css'

const gapLabels = { paused: '记录暂停', interrupted: '画面中断', pending: '读数待确认', warming: '正在积累连续样本' }
const statusLabels = { ready: '正在积累经验样本', warming: '正在积累经验样本', stale: '等待新的经验读数', pending: '正在确认经验读数', paused: '记录已暂停', unavailable: '等待经验读数' }
const time = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const number = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 2 })

export function RateChart({ model, unit, className = '' }: { model: ExperienceChart | null; unit: Settings['unit']; className?: string }) {
  const id = useId().replaceAll(':', ''), [detail, setDetail] = useState('')
  const chart = useMemo(() => presentExpRateChart(model ?? undefined), [model])
  const suffix = `${model?.unit === 'percentage-points' ? ' pp' : ''}/${unit === 'hour' ? 'h' : 'min'}`
  const format = (value: number) => number.format(value / (unit === 'minute' ? 60 : 1)) + suffix
  const hover = (label: string) => ({ onFocus: () => setDetail(label), onBlur: () => setDetail(''), onMouseEnter: () => setDetail(label), onMouseLeave: () => setDetail('') })
  return <div className={`exp-chart ${className}`} aria-label="经验效率趋势">
    {!chart.dots.length ? <div className="rate-chart-empty">{statusLabels[model?.recent.status ?? 'unavailable']}</div> : <svg viewBox="0 0 320 64" preserveAspectRatio="none" role="img" aria-label="经验效率趋势">
      <defs><linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity=".13" /><stop offset="1" stopColor="currentColor" stopOpacity=".01" /></linearGradient><pattern id={`${id}-gap`} width="7" height="7" patternUnits="userSpaceOnUse"><path d="M-2 2L2-2M0 7L7 0M5 9L9 5" stroke="currentColor" strokeOpacity=".15" strokeWidth=".7" /></pattern></defs>
      <path className="exp-chart-grid" d="M3 5H317 M3 32H317 M3 59H317" />
      {chart.gaps.map((gap, index) => { const label = `${time.format(gap.from)}–${time.format(gap.to)} · ${gapLabels[gap.reason as keyof typeof gapLabels]}`; return <rect key={index} x={gap.x} y="1" width={gap.width} height="62" fill={gap.reason === 'warming' ? 'currentColor' : `url(#${id}-gap)`} className={`exp-chart-gap ${gap.reason === 'warming' ? 'is-warming' : ''}`} tabIndex={0} aria-label={label} {...hover(label)}><title>{label}</title></rect> })}
      {chart.groups.map((group, index) => <g key={index}><path d={group.area} fill={`url(#${id}-fill)`} /><path d={group.line} className="exp-chart-line" /></g>)}
      {chart.average && !chart.average.edge && <path className="exp-chart-average" d={`M3 ${chart.average.y}H317`}><title>平均效率 · {format(chart.average.value)}</title></path>}
      {chart.dots.map((point, index) => { const label = `${time.format(point.at)} · 近 ${Math.round(point.windowMs / 1000)} 秒 · ${format(point.value)}`; return <g key={point.at}><circle cx={point.x} cy={point.y} r="1.4" className={`exp-chart-dot ${index === chart.dots.length - 1 ? 'is-last' : ''}`} /><circle cx={point.x} cy={point.y} r="5" className="exp-chart-hit" tabIndex={0} aria-label={label} {...hover(label)}><title>{label}</title></circle></g> })}
    </svg>}
    {detail && <span className="exp-chart-tooltip" role="status">{detail}</span>}
  </div>
}
