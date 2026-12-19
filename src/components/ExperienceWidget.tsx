import { Clock3, Coins, MapPin, Pause, Play, Square, UserRound } from 'lucide-react'
import type { Monitor } from '../hooks/useMonitor'
import type { Settings } from '../domain/types'
import { recentEfficiency } from '../domain/experience'
import { duration } from '../domain/statistics'
import { assetUrl } from '../services/assets'
import { RateChart } from './RateChart'

const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })
const percentage = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 2 })
const signed = (value?: number | null) => value == null ? '--' : (value < 0 ? '-' : '+') + compact.format(Math.round(Math.abs(value)))
const logo = new URL(assetUrl('images/maple-leaf.png'), document.baseURI).href
const statusLabels = { idle: '空闲', recording: '记录中', paused: '已暂停', ended: '已结束' }

function estimate(ms?: number | null) {
  if (ms == null) return '--'
  if (ms <= 0) return '可升级'
  const minutes = Math.ceil(ms / 60_000), hours = Math.floor(minutes / 60)
  if (minutes < 60) return minutes + '分钟'
  if (hours < 24) return hours + '小时' + minutes % 60 + '分'
  return Math.floor(hours / 24) + '天' + hours % 24 + '小时'
}

function Meter({ ratio }: { ratio?: number | null }) {
  return <div className="meter"><i style={{ transform: `scaleX(${ratio ?? 0})` }} /></div>
}

export function ExperienceWidget({ monitor, settings }: { monitor: Monitor; settings: Settings }) {
  const { reading, statistics, recording, controlling, confirmingStart, captureInterrupted, elapsed } = monitor
  const view = statistics?.view[settings.eta]
  const level = view ? view.level : reading?.level
  const ratio = view ? view.point?.ratio : reading?.exp?.percent == null ? null : reading.exp.percent / 100
  const recent = recentEfficiency(statistics?.chart?.recent, view?.value ?? null)
  const minute = settings.unit === 'minute', suffix = minute ? '/min' : '/h', unit = minute ? '分钟' : '小时'
  const rate = (value?: number | null) => value == null ? '--' : compact.format(value / (minute ? 60 : 1))
  const running = recording === 'recording', paused = recording === 'paused'
  const status = confirmingStart ? '确认中' : captureInterrupted ? '已中断' : statusLabels[recording]
  const primary = confirmingStart ? '取消开始' : running ? '暂停' : paused ? '继续' : '开始记录'
  const action = confirmingStart ? monitor.cancelStart : running ? monitor.pause : monitor.start
  const buffs = settings.buffs.filter(item => item.enabled)
  return <main data-running={running && !captureInterrupted} aria-label="枫记">
    <header>
      <img src={logo} alt="枫记" width="36" height="36" />
      <div className="identity">
        {level ? <strong>Lv. {level}{reading?.jobName && <small> · {reading.jobName}</small>}</strong>
          : <span><UserRound size={14} />等待角色识别</span>}
        <span title={reading?.mapName ?? ''}><MapPin size={12} />{reading?.mapName ?? '地图'}</span>
      </div>
      <div className="status" role="status"><small>枫记</small><span>{status}</span></div>
    </header>
    <section className="experience">
      <div className="readouts">
        <div><h2>{view?.recovery ? '恢复后效率' : '平均'} / {unit}</h2>
          <div className="value"><strong>{rate(view?.value)}</strong>{suffix}
            {statistics?.trend && <b className={statistics.trend.direction}>{statistics.trend.direction === 'up' ? '↑' : '↓'}{rate(Math.abs(statistics.trend.delta))}</b>}
          </div>
        </div>
        <div className="recent">近期效率<div className="value"><b data-tone={recent.tone}>{rate(recent.value)}</b>{suffix}</div></div>
      </div>
      <RateChart model={statistics?.chart ?? null} unit={settings.unit} />
      <div className="progress">
        <div className="line"><span>{view?.held ? '正在确认' : '升级进度'}</span><strong>{ratio == null ? '--' : percentage.format(ratio)}</strong></div>
        <Meter ratio={ratio} />
        <div className="line"><span>距升级 <b>{estimate(view?.etaMs)}</b></span><span>经验 <b>{signed(view?.netGain)}</b></span></div>
      </div>
    </section>
    {settings.mesosEnabled && <section className="money">
      <div><h2><Coins size={14} />金币 / {unit}</h2><strong>{rate(statistics?.mesos.perHour)}</strong></div>
      <div>净金币<b>{signed(statistics?.mesos.gained)}</b></div>
    </section>}
    {settings.vitalsEnabled && <section className="vitals">{(['hp', 'mp'] as const).map(key => {
      const value = reading?.[key]?.ratio
      return <div key={key} className={key}><div className="line">{key.toUpperCase()}<b>{value == null ? '--' : Math.round(value * 100) + '%'}</b></div><Meter ratio={value} /></div>
    })}</section>}
    {!!buffs.length && <section className="buffs">BUFF{buffs.map(item => <span key={item.id} title={item.name}>
      <img width="28" height="28" src={new URL(item.image, document.baseURI).href} alt={item.name} />
      {reading?.buffSeconds[item.id] != null && <b>{reading.buffSeconds[item.id]}</b>}
    </span>)}</section>}
    <footer>
      <span title="记录时长"><Clock3 size={14} /><b>{duration(elapsed).replace(/^00:/, '')}</b></span>
      <button className={running ? 'pause' : 'start'} disabled={(!confirmingStart && controlling) || captureInterrupted} aria-label={primary} title={primary} onClick={action}>
        {running ? <Pause /> : confirmingStart ? <Square /> : <Play />}<span>{primary}</span>
      </button>
      <button className="end" disabled={controlling || !(running || paused)} onClick={monitor.end} aria-label="结束" title="结束"><Square /><span>结束</span></button>
    </footer>
  </main>
}
