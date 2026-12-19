import { App, Button, InputNumber, Modal, Radio, Slider, Switch, Tooltip } from 'antd'
import { Bell, CircleHelp, Clock3, Link2, MessageSquareText, TrendingUp, X } from 'lucide-react'
import type { Settings } from '../domain/types'
import { assetUrl } from '../services/assets'
import './PanelSettings.css'

export type SettingsPanel = 'experience' | 'loot' | 'vitals' | 'alerts' | 'chat'
const titles = { experience: '经验设置', loot: '战利品设置', vitals: '角色状态设置', alerts: '提醒设置', chat: '聊天记录设置' }
const icons = { experience: 'exp', loot: 'mesos', vitals: 'hp' }
const frequencies = [4, 8, 10, 20, 30] as const

export function PanelSettings({ panel, settings, onChange, onClose }: {
  panel: SettingsPanel | null; settings: Settings; onChange: (settings: Settings) => Promise<void>; onClose: () => void
}) {
  const { message } = App.useApp()
  function toggle(key: 'lootEnabled' | 'mesosEnabled' | 'vitalsEnabled' | 'sound' | 'chatEnabled', title: string, hint: string) {
    return <div className="panel-setting-toggle"><div><strong>{title}</strong><p>{hint}</p></div><Switch aria-label={title} checked={settings[key]} onChange={checked => void onChange({ ...settings, [key]: checked })} /></div>
  }
  return <Modal centered className={`panel-settings ${panel === 'experience' ? 'experience-settings' : ''}`} width={420} open={panel !== null} onCancel={onClose} footer={null} closeIcon={<X size={16} />} title={<span className="panel-settings-title">{panel === 'alerts' ? <Bell size={20} /> : panel === 'chat' ? <MessageSquareText size={20} /> : panel && <img src={assetUrl(`/images/${icons[panel]}.png`)} alt="" />}{panel && titles[panel]}</span>}>
    {panel === 'experience' && <>
      <div className="experience-setting"><div className="experience-setting-label"><Clock3 size={16} /><strong id="unit-label">显示单位</strong><Tooltip trigger={['hover', 'focus', 'click']} title="统一经验与金币的效率显示单位，不改变识别频率。"><Button type="text" aria-label="了解显示单位" icon={<CircleHelp size={14} />} /></Tooltip></div><Radio.Group aria-labelledby="unit-label" className="setting-segments" value={settings.unit} onChange={event => void onChange({ ...settings, unit: event.target.value })} options={[{ value: 'hour', label: '小时' }, { value: 'minute', label: '分钟' }]} /></div>
      <div className="experience-setting"><div className="experience-setting-label"><TrendingUp size={16} /><strong id="eta-label">升级预估</strong><Tooltip trigger={['hover', 'focus', 'click']} title="实时速度按近期效率估算；平均速度按本次记录的平均效率估算。只影响预计升级时间。"><Button type="text" aria-label="了解升级预估" icon={<CircleHelp size={14} />} /></Tooltip></div><Radio.Group aria-labelledby="eta-label" className="setting-segments" value={settings.eta} onChange={event => void onChange({ ...settings, eta: event.target.value })} options={[{ value: 'realtime', label: '实时速度' }, { value: 'average', label: '平均速度' }]} /></div>
    </>}
    {panel === 'loot' && <>{toggle('lootEnabled', '掉落拾取识别', '统计掉落物品与捡取金币')}{toggle('mesosEnabled', '背包金币校验', '读取背包余额')}</>}
    {panel === 'chat' && toggle('chatEnabled', '聊天记录识别', '读取游戏内新消息')}
    {panel === 'vitals' && toggle('vitalsEnabled', 'HP / MP 识别', '实时读取血量与蓝量')}
    {(panel === 'loot' || panel === 'vitals' || panel === 'chat') && <div className="frequency-setting"><div className="frequency-heading"><strong id="frequency-label">识别频率</strong><span>{settings.captureFps} FPS{settings.captureFps === 30 ? ' · 默认' : ''}</span><Tooltip title="30 FPS 为原版默认事件采样。降低频率可减少 CPU 占用，但可能漏过密集拾取或快速消息。主 OCR 每秒最多一次，新提醒扫描每秒最多四次。"><Button type="text" aria-label="了解识别频率" icon={<CircleHelp size={14} />} /></Tooltip></div><Radio.Group aria-labelledby="frequency-label" className="setting-segments frequency-segments" value={settings.captureFps} onChange={event => void onChange({ ...settings, captureFps: event.target.value })} options={frequencies.map(fps => ({ value: fps, label: <><b>{fps}</b><small> FPS</small></> }))} /><p><Link2 size={14} />拾取、聊天、快捷消耗与异常提醒共用</p></div>}
    {panel === 'alerts' && <>
      {toggle('sound', '声音提醒', '检测到事件时播放提示音')}
      <Slider aria-label="提醒音量" value={settings.volume} onChange={volume => void onChange({ ...settings, volume })} />
      <div className="panel-setting-toggle"><div><strong>桌面通知</strong><p>需要浏览器通知权限</p></div><Switch aria-label="桌面通知" checked={settings.notifications} onChange={async checked => { if (checked) { if (!('Notification' in window)) { void message.warning('当前浏览器不支持桌面通知'); return } if (await Notification.requestPermission() !== 'granted') { void message.warning('未获得通知权限，仍可使用声音提醒'); return } } await onChange({ ...settings, notifications: checked }) }} /></div>
      <div className="panel-setting-toggle"><div><strong>掉台距离</strong><p>黄点低于校准台面的像素数</p></div><InputNumber aria-label="掉台距离" min={1} max={30} value={settings.fallMargin} onChange={value => { if (value !== null) void onChange({ ...settings, fallMargin: value }) }} suffix="px" style={{ width: 90 }} /></div>
    </>}
  </Modal>
}
