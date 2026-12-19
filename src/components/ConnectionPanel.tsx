import { Button, Popover, Space, Tooltip } from 'antd'
import { ChevronDown, MapPin, MonitorUp, Pause, Play, SlidersHorizontal, Square } from 'lucide-react'
import type { Monitor } from '../hooks/useMonitor'
import type { Settings } from '../domain/types'
import { WidgetLauncher } from './WidgetLauncher'
import { duration } from '../domain/statistics'
import { assetUrl } from '../services/assets'
import './ConnectionPanel.css'

export function ConnectionPanel({ monitor, settings, onCalibrate }: { monitor: Monitor; settings: Settings; onCalibrate: () => void }) {
  const connected = monitor.state === 'connected', recording = monitor.recording
  const status = monitor.confirmingStart ? '正在确认起始经验' : monitor.controlling ? '正在处理' : monitor.captureInterrupted ? '画面中断' : recording === 'recording' ? '记录中' : recording === 'paused' ? '已暂停' : recording === 'ended' ? '已结束' : '尚未开始'
  return <section className={`connection-card panel ${connected ? 'connected' : ''}`} aria-label="窗口连接">
    {connected ? <>
      <div className="capture-summary"><span className="capture-icon"><img src={assetUrl('/images/mushroom.png')} alt="" /></span><div className="capture-copy">
        <div className="capture-title-row"><strong>游戏画面已连接</strong><span className={`session-status ${recording === 'recording' && !monitor.captureInterrupted ? 'live' : ''}`}><i />{status}</span><span className="current-map"><MapPin size={14} /><span>当前地图</span><Tooltip title={monitor.reading?.mapName ?? '等待识别地图'}><strong tabIndex={0}>{monitor.reading?.mapName ?? '等待识别地图'}</strong></Tooltip></span></div>
        <div className="capture-meta"><span>{monitor.reading?.width ?? '—'} × {monitor.reading?.height ?? '—'}</span><button className="calibration-shortcut" onClick={onCalibrate}><SlidersHorizontal size={14} />识别校准</button></div>
      </div></div>
      <dl className="session-timing"><div><dt>记录时长</dt><dd>{duration(monitor.elapsed)}</dd></div></dl>
      <div className="session-actions">
        <WidgetLauncher monitor={monitor} settings={settings} />
        {monitor.confirmingStart ? <Button onClick={monitor.cancelStart}>取消开始</Button> : recording === 'recording' ? <Button icon={<Pause size={16} />} disabled={monitor.controlling} onClick={monitor.pause}>暂停</Button> : <Button type="primary" icon={<Play size={16} fill="currentColor" />} loading={monitor.controlling} onClick={monitor.start}>{recording === 'paused' ? '继续记录' : '开始记录'}</Button>}
        {(recording === 'recording' || recording === 'paused') && <Button danger icon={<Square size={15} fill="currentColor" />} loading={monitor.controlling} onClick={monitor.end}>结束记录</Button>}
        <Popover trigger="click" placement="bottomRight" content={<Space orientation="vertical"><Button type="text" onClick={() => void monitor.connect()}>重新选择窗口</Button><Button type="text" danger onClick={monitor.stop}>断开连接</Button></Space>}><Button aria-label="窗口连接选项" icon={<ChevronDown size={14} />} /></Popover>
      </div>
    </> : <>
      <img className="mushroom" src={assetUrl('/images/mushroom.png')} alt="" /><div className="connection-copy"><span className="eyebrow">{monitor.state === 'loading' ? '正在连接' : '第一步'}</span><h2>{monitor.state === 'loading' ? '正在连接游戏画面' : '先选择冒险岛窗口'}</h2><p>{monitor.state === 'loading' ? monitor.progress : '枫记只会读取你主动选择的窗口，连接后即可确认数据并开始记录。'}</p></div>
      <ol className="onboarding-steps" aria-label="开始使用"><li className="current"><span>1</span><small>选择游戏窗口</small></li><li><span>2</span><small>需要时校准</small></li><li><span>3</span><small>开始记录</small></li></ol><Button className="capture-button" type="primary" icon={<MonitorUp size={17} />} loading={monitor.state === 'loading'} onClick={() => void monitor.connect()}>选择游戏窗口</Button>
    </>}
  </section>
}
