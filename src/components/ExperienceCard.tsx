import { Button, Progress, Tooltip } from 'antd'
import { ChartNoAxesCombined, Settings as SettingsIcon } from 'lucide-react'
import type { Reading, SessionStatistics, Settings } from '../domain/types'
import './ExperienceCard.css'
import { RateChart } from './RateChart'
import { assetUrl } from '../services/assets'
import { recentEfficiency } from '../domain/experience'

const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 2 })
const recentFormat = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })
const format = (value: number | null | undefined) => value == null ? '—' : compact.format(value)
function estimate(ms: number | null | undefined, rate: number | null | undefined) {
  if (ms == null || !Number.isFinite(ms)) return rate != null && rate <= 0 ? '暂无法预估' : '—'
  if (ms <= 0) return '即将升级'
  if (ms < 60_000) return '不到 1 分钟'
  const total = Math.ceil(ms / 60_000), hours = Math.floor(total / 60), minutes = total % 60
  return total < 60 ? `约 ${total} 分钟` : hours < 24 ? `约 ${hours} 小时 ${minutes} 分钟` : `约 ${Math.floor(hours / 24)} 天 ${hours % 24} 小时`
}
export function ExperienceCard({ reading, statistics, connected, settings, onSettings, onCalibrate }: {
  reading: Reading | null; statistics: SessionStatistics | null; connected: boolean; settings: Settings; onSettings: () => void; onCalibrate: () => void
}) {
  const view = statistics?.view[settings.eta], divisor = settings.unit === 'minute' ? 60 : 1
  const recent = recentEfficiency(statistics?.chart?.recent, view?.value ?? null)
  const point = statistics ? view?.point : reading?.exp ? { absolute: reading.exp.current, ratio: reading.exp.percent == null ? null : reading.exp.percent / 100, requiredExp: reading.exp.total } : null
  const level = statistics ? view?.level : reading?.level
  const hasData = !!statistics || level != null || point?.absolute != null
  const status = view?.hidden ? view.recovery ? '积累样本' : '等待读数' : view?.held ? '正在确认' : ''
  const etaDescription = view?.etaMs == null ? '暂无可用的升级预估' : view.etaMs === 0 ? '即将升级'
    : view.etaRateSource === 'realtime' ? '按近期经验效率预估'
    : settings.eta === 'realtime' ? '近期样本不足，按本次记录的平均效率预估' : '按本次记录的平均效率预估'
  return <section className={`panel metric-card experience-card ${hasData && !statistics ? 'is-preview' : ''}`}>
    <header className="metric-header"><div className="metric-title"><img src={assetUrl('/images/exp.png')} alt="" /><div><h2>经验值</h2>{connected && <strong className="player-identity"><span>{level ? `Lv. ${level}` : '等待读取等级'}</span>{level && reading?.jobName && <><span className="identity-separator">·</span><span className="identity-job">{reading.jobName}</span></>}</strong>}</div></div><Button type="text" className="gear" aria-label="经验设置" icon={<SettingsIcon size={16} />} onClick={onSettings} /></header>
    {!hasData ? <div className="metric-empty"><h3>{connected ? '正在识别经验' : '经验数据'}</h3><p>{connected ? '保持状态栏可见，等待识别器确认读数。' : '连接后显示经验进度，开始记录后计算升级效率。'}</p>{connected && <Button type="link" onClick={onCalibrate}>识别校准</Button>}</div> : <>
      {statistics && <><div className="experience-rate-summary"><div><div className="experience-rate-label">{view?.recovery ? '恢复后效率' : '平均'} / {settings.unit === 'hour' ? '小时' : '分钟'}{status && <Tooltip title={status}><span className="experience-reading-status">{status}</span></Tooltip>}</div><strong className="experience-rate-value">{format(view?.value == null ? null : view.value / divisor)}{view?.unit === 'percentage-points' && <small> pp</small>}</strong></div><div className="experience-live" data-tone={recent.tone}><span>近期效率</span><strong>{recent.value == null ? '--' : recentFormat.format(recent.value / divisor)}<small> /{settings.unit === 'hour' ? 'h' : 'min'}</small></strong></div></div><div className="experience-chart"><RateChart model={statistics.chart} unit={settings.unit} /></div></>}
      <div className="experience-progress">{!statistics && <div className="experience-preview-label">经验进度</div>}<div className="experience-progress-heading"><span><b>{format(point?.absolute)}</b>{point?.requiredExp != null && <small> / {format(point.requiredExp)}</small>}</span>{point?.ratio != null && <strong>{(point.ratio * 100).toFixed(2)}%</strong>}</div><Progress percent={(point?.ratio ?? 0) * 100} showInfo={false} strokeColor="#669b76" railColor="#eaf0ec" size={['100%', 6]} />{!statistics && point?.requiredExp != null && point.absolute != null && <div className="experience-remaining"><span>距离升级还需</span><strong>{format(Math.max(0, point.requiredExp - point.absolute))}</strong></div>}</div>
      {statistics ? <dl className="experience-insights"><div><Tooltip title={etaDescription}><dt>预计升级</dt></Tooltip><dd>{estimate(view?.etaMs, view?.etaRate)}</dd></div><div className="experience-gained"><dt>本次获得</dt><dd>{view?.netGain == null ? '—' : `${view.netGain > 0 ? '+' : ''}${format(view.netGain)}`}</dd></div></dl> : <p className="experience-preview-hint"><ChartNoAxesCombined size={16} /><span>开始记录后，查看升级效率与预计升级时间。</span></p>}
    </>}
  </section>
}
