import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Alert, App as AntApp, Badge, Button, ConfigProvider, Modal, Radio, Space, Switch, Tag, Tooltip } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { Activity, ArrowDownToLine, Bell, ChevronDown, CircleCheck, CircleHelp, ChartNoAxesCombined, House, Languages, Menu, Plus, ScanSearch, Settings as SettingsIcon, ShieldCheck, Volume2, WifiOff } from 'lucide-react'
import { useMonitor, type Monitor } from './hooks/useMonitor'
import { useNotificationPermission } from './hooks/useNotificationPermission'
import { alertNames, defaultBuffReminders, type AlertKind, type Settings } from './domain/types'
import { saveSettings } from './services/storage'
import { assetUrl } from './services/assets'
import { Calibration } from './components/Calibration'
import { ItemEditor } from './components/ItemEditor'
import { ExperienceCard } from './components/ExperienceCard'
import { JourneyChart } from './components/JourneyChart'
import { PanelSettings, type SettingsPanel } from './components/PanelSettings'
import { ConnectionPanel } from './components/ConnectionPanel'
import { ChatCard } from './components/ChatCard'
import { BuffSettings } from './components/BuffSettings'
import { MapCard } from './components/MapCard'
import { ConsumableStrip } from './components/ConsumableStrip'
import { PickupCard } from './components/PickupCard'
import { CharacterCard } from './components/CharacterCard'

const categories = [
  { key: 'lie', icon: ShieldCheck, detail: '识别测谎弹窗，及时返回游戏', label: '测谎提醒', className: 'lie' },
  { key: 'fall', icon: ArrowDownToLine, detail: '监控小地图黄点与安全台面', label: '掉台提醒', className: 'fall' },
  { key: 'disconnect', icon: WifiOff, detail: '识别游戏连接中断提示', label: '掉线提醒', className: 'disconnect' },
  { key: 'scroll', icon: ScrollIcon, detail: '发现地面 10% / 60% 卷轴', label: '卷轴提醒', className: 'scroll' },
] as const
function ScrollIcon({ size = 20 }: { size?: number }) { return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3h11a3 3 0 0 1 3 3v2h-5V6a3 3 0 0 0-6 0v12a3 3 0 0 1-6 0v-2h12v2a3 3 0 0 1-3 3H7" /><path d="M11 10h5M11 13h5" /></svg> }
function Brand() { return <a href={import.meta.env.BASE_URL} className="brand" aria-label="枫记控制面板"><img src={assetUrl('/images/maple-leaf.png')} alt="" /><span><svg className="wordmark" viewBox="0 0 1968 905" width="36" height="16" fill="currentColor" aria-hidden="true"><g transform="translate(-28 805) scale(1 -1)"><path d="M72 532H178Q178 346 172 214Q166 82 141-48H28Q53 78 62.5 218Q72 358 72 532ZM51 697H207V805H331V697H399V573H331V453L394 402V251L331 302V-100H207V573H51ZM420 322V790H920V30H963V-100H803V22H726L669 196L612 22H521Q513-41 503-100H380Q420 91 420 322ZM608 328 537 544V322Q537 197 527 88ZM621 605 670 454 720 605H803V670H537V605ZM803 112V566L727 337Z" /><path transform="translate(1041)" d="M415 480H783V651H405V782H913V351H545V48H825V158H955V-83H415ZM35 515H265V94L361 126V-23L133-100V382H35ZM229 800 298 583H162L93 800Z" /></g></svg><small>冒险岛经验统计</small></span></a> }
export default function App({ initialSettings }: { initialSettings: Settings }) {
  return <DashboardTheme><Dashboard initialSettings={initialSettings} /></DashboardTheme>
}
export function DashboardTheme({ children }: { children: ReactNode }) {
  return <ConfigProvider locale={zhCN} theme={{ token: { colorPrimary: '#c94037', colorText: '#1b2422', colorTextSecondary: '#66736f', colorBorder: '#dce3e1', colorBgLayout: '#f4f6f8', colorBgMask: 'rgba(8, 12, 11, .4)', borderRadius: 8, fontSize: 13, controlHeight: 34, fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif' }, components: { Button: { primaryShadow: '0 6px 16px rgba(201,64,55,.2)', defaultShadow: '0 1px 2px rgba(18,34,28,.04)' }, Modal: { borderRadiusLG: 12 }, Switch: { handleSizeSM: 12, trackHeightSM: 16, trackMinWidthSM: 30 } } }}><AntApp>{children}</AntApp></ConfigProvider>
}
function Dashboard({ initialSettings }: { initialSettings: Settings }) {
  const { message } = AntApp.useApp()
  const [settings, setSettings] = useState(initialSettings)
  const monitor = useMonitor(settings)
  async function change(next: Settings) { try { await saveSettings(next); setSettings(next) } catch (error) { void message.error(`设置保存失败：${(error as Error).message}`) } }
  return <DashboardView settings={settings} change={change} monitor={monitor} />
}
export function DashboardView({ settings, change, monitor }: { settings: Settings; change: (next: Settings) => Promise<void>; monitor: Monitor }) {
  const { message } = AntApp.useApp()
  const { permission } = useNotificationPermission()
  const [calibrationOpen, setCalibrationOpen] = useState(false)
  const [settingsPanel, setSettingsPanel] = useState<SettingsPanel | null>(null)
  const openCalibration = useCallback(() => setCalibrationOpen(true), [])
  const openChatSettings = useCallback(() => setSettingsPanel('chat'), [])
  const openLootSettings = useCallback(() => setSettingsPanel('loot'), [])
  const [walletHidden, setWalletHidden] = useState(false)
  useEffect(() => { if (settings.lootEnabled || settings.mesosEnabled) setWalletHidden(false) }, [settings.lootEnabled, settings.mesosEnabled])
  const hideWallet = useCallback(() => { setWalletHidden(true); requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.character-card .buff-add')?.focus({ preventScroll: true })) }, [])
  const [mobileMenu, setMobileMenu] = useState(false)
  const [calibrationItem, setCalibrationItem] = useState<string>()
  const [preview, setPreview] = useState(''), [alertFilter, setAlertFilter] = useState<AlertKind | 'all'>('all')
  const connected = monitor.state === 'connected', reading = monitor.reading
  const recorded = monitor.recording !== 'idle', activeCount = Object.values(settings.alerts).filter(Boolean).length
  const filtered = monitor.events.filter(event => alertFilter === 'all' || event.kind === alertFilter)
  const wallet = monitor.statistics?.mesos
  const gear = (label: string, panel: typeof settingsPanel) => <Button type="text" className="gear" aria-label={label} icon={<SettingsIcon size={16} />} onClick={() => setSettingsPanel(panel)} />
  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenu ? 'is-open' : ''}`}><Brand /><nav className="nav-list" aria-label="主导航"><button className="nav-item active" onClick={() => { window.scrollTo({ top: 0, behavior: 'smooth' }); setMobileMenu(false) }}><span className="nav-symbol"><House size={20} /></span>控制面板</button><button className="nav-item" onClick={() => { document.getElementById('reminders')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); setMobileMenu(false) }}><span className="nav-symbol"><Bell size={20} /></span>提醒中心<span className="nav-count">{activeCount}</span></button><button className="nav-item" onClick={() => { setCalibrationOpen(true); setMobileMenu(false) }}><span className="nav-symbol"><ScanSearch size={20} /></span>识别校准</button></nav><div className="sidebar-footer"><div className="local-note"><ShieldCheck size={15} /><span>画面识别在当前设备上完成</span></div><div className="sidebar-bottom"><span className="language"><Languages size={17} />简体中文<ChevronDown size={12} /></span><Tooltip title="使用说明"><Button aria-label="使用说明" icon={<CircleHelp size={17} />} onClick={() => Modal.info({ title: '开始使用', content: <div className="help-copy"><p>1. 选择冒险岛窗口，保持窗口正常显示。</p><p>2. 等待自动识别；必要时在「识别校准」中框选。</p><p>3. 点击「开始记录」统计本次升级效率。</p><p>掉台提醒需要框选小地图，并站在安全台面上校准。关闭共享后，所有识别和提醒停止。</p></div> })} /></Tooltip></div></div></aside>
    {mobileMenu && <button className="sidebar-backdrop" aria-label="关闭菜单" onClick={() => setMobileMenu(false)} />}
    <main className="app-main"><div className="page-container"><header className="page-header"><div className="page-heading"><Button className="mobile-toggle" type="text" aria-label="打开导航" icon={<Menu size={22} />} onClick={() => setMobileMenu(true)} /><div><h1>控制面板</h1><p>记录本次升级效率，画面识别在当前设备上完成</p></div></div><Button className="dashboard-tool" icon={<ScanSearch size={17} />} onClick={() => setCalibrationOpen(true)}>识别校准</Button></header>
      {monitor.error && <Alert className="page-alert" type="warning" title={monitor.error} showIcon closable onClose={() => monitor.setError(null)} />}
      {reading?.recognitionIssue && <Alert className="page-alert" type="warning" showIcon title={reading.recognitionIssue} />}
      <ConnectionPanel monitor={monitor} settings={settings} onCalibrate={() => setCalibrationOpen(true)} />
      <div className={`metrics-grid ${walletHidden ? "mesos-hidden" : ""}`}><ExperienceCard reading={reading} statistics={monitor.statistics} connected={connected} settings={settings} onSettings={() => setSettingsPanel('experience')} onCalibrate={() => setCalibrationOpen(true)} /><PickupCard loot={monitor.loot} netMesos={wallet?.gained ?? null} perHour={wallet?.perHour ?? null} unit={settings.unit} startMesos={wallet?.start ?? null} connected={connected} recording={monitor.recording} enabled={settings.lootEnabled} balanceEnabled={settings.mesosEnabled} hidden={walletHidden} onHide={hideWallet} onSettings={openLootSettings} onCalibrate={openCalibration} onPrice={monitor.setLootPrice} onEdit={monitor.beginLootEdit} /><CharacterCard reading={reading} connected={connected} enabled={settings.vitalsEnabled} onSettings={() => setSettingsPanel("vitals")} onEnable={() => void change({ ...settings, vitalsEnabled: true })}>
        <ConsumableStrip items={settings.consumables} reading={reading} consumption={monitor.consumption} connected={connected} recorded={recorded} onChange={consumables => change({ ...settings, consumables })} onCalibrate={id => { setCalibrationItem(id); setCalibrationOpen(true) }} onConsumed={monitor.setConsumed} />
        <div className="buff-strip">{settings.buffs.map(buff => <BuffSettings key={buff.id} item={buff} reading={reading} speech={settings.speech} otherAudioIds={settings.buffs.filter(item => item.id !== buff.id).flatMap(item => [item.customAudioId, item.missingCustomAudioId].filter((id): id is string => !!id))} onSpeechChange={speech => change({ ...settings, speech })} onPreview={kind => monitor.previewBuff(buff.id, kind)} onChange={next => change({ ...settings, buffs: settings.buffs.map(item => item.id === next.id ? next : item) })} onRemove={() => change({ ...settings, buffs: settings.buffs.filter(item => item.id !== buff.id) })} />)}<ItemEditor kind="buff" items={settings.buffs} onAdd={item => change({ ...settings, buffs: [...settings.buffs, { ...item, enabled: true, reminders: { ...defaultBuffReminders } }] })}><button className="buff-add" aria-label="添加 BUFF 提醒"><span><Plus size={20} /></span>{!settings.buffs.length && '添加 BUFF 提醒'}</button></ItemEditor></div>
      </CharacterCard></div>
      <div className="dashboard-secondary">
        <section className="panel trend-panel">{monitor.journey && (monitor.journey.points.length > 0 || monitor.journey.events.length > 0) ? <JourneyChart key={monitor.journey.sessionId} journey={monitor.journey} elapsed={monitor.elapsed} average={monitor.statistics?.average ?? null} unit={settings.unit} status={monitor.captureInterrupted && monitor.recording === 'recording' ? 'interrupted' : monitor.recording} /> : <><header className="section-header"><h2><img src={assetUrl('/images/maple-leaf.png')} width="18" height="18" alt="" />升级效率趋势</h2></header><div className="journey-idle"><span><ChartNoAxesCombined size={24} /></span><h3>升级效率趋势图</h3><p>开始记录后，在这里查看阶段效率变化。</p></div></>}</section>
        <ChatCard rows={monitor.chatMessages} stage={monitor.chatStage} connected={connected} enabled={settings.chatEnabled} onSettings={openChatSettings} onCalibrate={openCalibration} />
        <MapCard name={reading?.mapName ?? null} connected={connected} />
      </div>
      <section className="panel reminders-panel" id="reminders"><header className="section-header"><h2><Bell size={18} />提醒中心<Badge count={activeCount} color="#c94037" /></h2><div className="section-tools"><span className="muted reminder-privacy">本机识别 · 实时提醒</span><Tooltip title="测试提醒声音"><Button type="text" aria-label="测试提醒声音" icon={<Volume2 size={17} />} onClick={() => void monitor.testSound().catch(error => message.error(error.message))} /></Tooltip>{gear('提醒设置', 'alerts')}</div></header><div className="reminder-grid">{categories.map(({ key, icon: Icon, detail, label, className }) => <article className={`reminder-card ${className} ${settings.alerts[key] ? 'enabled' : ''}`} key={key}><header><span className="reminder-icon"><Icon size={19} /></span><h3>{label}</h3><Switch size="small" checked={settings.alerts[key]} aria-label={label} onChange={checked => void change({ ...settings, alerts: { ...settings.alerts, [key]: checked } })} /></header><p>{detail}</p><footer><span className={`monitor-status ${connected && settings.alerts[key] && (key !== 'fall' || reading?.platform.baseline != null) ? 'watching' : ''}`}><i />{!settings.alerts[key] ? '已关闭' : !connected ? '待连接' : key === 'fall' && reading?.platform.baseline == null ? '待校准' : '监控中'}</span>{key === 'fall' ? <Tooltip title={reading?.platform.message ?? '站在安全台面后校准'}><Button type="link" size="small" disabled={!connected} onClick={async () => { try { const y = await monitor.calibrate(); void message.success(`台面已校准：${y.toFixed(1)} px`) } catch (error) { void message.warning((error as Error).message); setCalibrationOpen(true) } }}>校准台面</Button></Tooltip> : <span className="reminder-hint">{key === 'lie' ? '弹窗检测' : key === 'disconnect' ? '连接状态' : '地面掉落'}</span>}</footer></article>)}</div><div className="reminder-info"><CircleCheck size={14} />{settings.notifications && permission === 'granted' ? '系统通知已开启。' : '系统通知未开启。'}<Button type="link" size="small" onClick={() => setSettingsPanel('alerts')}>设置声音、系统通知与 Bark</Button></div></section>
      <section className="panel event-panel"><header className="section-header"><h2><Activity size={18} />提醒记录{monitor.events.length > 0 && <span className="count-label">{monitor.events.length}</span>}</h2><Space><Radio.Group className="event-filters" size="small" value={alertFilter} onChange={event => setAlertFilter(event.target.value)} options={[{ value: 'all', label: '全部' }, ...categories.map(item => ({ value: item.key, label: item.label.slice(0, -2) }))]} optionType="button" /><Button size="small" type="text" disabled={!monitor.events.length} onClick={() => monitor.setEvents([])}>清空</Button></Space></header>{filtered.length ? <div className="event-list">{filtered.map(event => <div className={`event-row ${event.kind}`} key={event.id}><span className="event-dot" /><Tag>{alertNames[event.kind]}</Tag><span>{event.message}</span><time>{new Date(event.time).toLocaleTimeString('zh-CN', { hour12: false })}</time></div>)}</div> : <div className="events-empty"><Bell size={22} /><span>暂无提醒记录</span><small>检测到异常时，提醒会显示在这里。</small></div>}</section>
      {connected && <div className="capture-footer"><span><span className={`status-dot ${monitor.captureInterrupted ? '' : 'live'}`} />{monitor.captureInterrupted ? '画面中断' : '画面连接正常'}{monitor.lastFrame ? ` · ${new Date(monitor.lastFrame).toLocaleTimeString('zh-CN', { hour12: false })}` : ''}</span><Button type="text" size="small" onClick={() => setPreview(monitor.snapshot())}>查看当前画面</Button></div>}
    </div></main>
    <PanelSettings panel={settingsPanel} settings={settings} onChange={change} onClose={() => setSettingsPanel(null)} onTestSound={monitor.testSound} />
    <Calibration itemId={calibrationItem} open={calibrationOpen} onClose={() => { setCalibrationOpen(false); setCalibrationItem(undefined) }} monitor={monitor} settings={settings} onChange={next => void change(next)} />
    <Modal title="当前游戏画面" open={!!preview} onCancel={() => setPreview('')} footer={null} width={1000}><img className="preview-image" src={preview} alt="当前游戏窗口截图" /></Modal>
  </div>
}
