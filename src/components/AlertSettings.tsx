import { useEffect, useState } from 'react'
import { App, Button, Input, InputNumber, Slider, Switch } from 'antd'
import type { Settings } from '../domain/types'
import { useNotificationPermission } from '../hooks/useNotificationPermission'
import { showDesktopNotification } from '../services/notifications'
import { parseBarkLink, pushBark } from '../services/bark'
import { LanSettings } from './LanSettings'

export function AlertSettings({ settings, onChange, onTestSound }: {
  settings: Settings; onChange: (settings: Settings) => Promise<void>; onTestSound: () => Promise<void>
}) {
  const { message } = App.useApp()
  const { permission, refresh } = useNotificationPermission()
  const [volume, setVolume] = useState(settings.volume)
  const [link, setLink] = useState(settings.bark.link)
  const [saving, setSaving] = useState(false), [testing, setTesting] = useState(false)
  const [barkStatus, setBarkStatus] = useState('')
  useEffect(() => setVolume(settings.volume), [settings.volume])
  useEffect(() => setLink(settings.bark.link), [settings.bark.link])
  const changed = link.trim() !== settings.bark.link
  const permissionHint = permission === 'unsupported' ? '当前浏览器不支持系统通知' : permission === 'denied' ? '已被浏览器拦截，请在地址栏的网站权限中允许通知' : permission === 'default' ? '尚未授权，开启后请在浏览器弹窗中选择「允许」' : settings.notifications ? '已授权并开启 · 请允许 Windows 中的浏览器通知' : '已授权，打开开关后发送通知'
  async function toggleNotifications(checked: boolean) {
    try {
      if (checked) {
        const result = await Notification.requestPermission(); refresh()
        if (result !== 'granted') { void message.warning('未获得系统通知权限，请在地址栏的网站权限中允许通知'); return }
      }
      await onChange({ ...settings, notifications: checked })
    } catch { void message.error('通知授权失败，请检查浏览器的网站权限') }
  }
  function testNotification() {
    try {
      const notification = showDesktopNotification({ id: 'test', kind: 'lie', message: '测谎提醒测试：收到此通知表示系统通知已连接。', time: Date.now() })
      notification.onerror = () => { void message.error('系统通知发送失败，请检查 Windows 与浏览器的通知设置') }
      void message.info('已请求系统显示通知；未看到横幅时请检查 Windows 通知及勿扰设置')
    } catch (error) { void message.error((error as Error).message); refresh() }
  }
  async function saveBark() {
    setSaving(true); setBarkStatus('')
    try {
      const normalized = link.trim() ? parseBarkLink(link).link : ''
      await onChange({ ...settings, bark: { enabled: !!normalized && settings.bark.enabled, link: normalized } })
    } catch (error) { setBarkStatus((error as Error).message) }
    finally { setSaving(false) }
  }
  async function testBark() {
    setTesting(true); setBarkStatus('正在发送测试消息…')
    try {
      await pushBark(settings.bark.link, 'mxd-tip · 推送测试', 'Bark 手机提醒测试，请确认手机是否收到通知。')
      setBarkStatus('Bark 服务已接受测试消息，请确认手机是否收到通知。')
    } catch (error) { setBarkStatus((error as Error).message) }
    finally { setTesting(false) }
  }
  return <div className="alert-settings">
    <div className="panel-setting-toggle"><div><strong>声音提醒</strong><p>中文语音播报 · 测谎优先播放「测谎来了」</p></div><Switch aria-label="声音提醒" checked={settings.sound} onChange={checked => void onChange({ ...settings, sound: checked })} /></div>
    <div className="alert-volume"><span id="alert-volume-label">提醒音量</span><strong>{volume}%</strong><Button size="small" disabled={volume === 0 || volume !== settings.volume} onClick={() => void onTestSound().catch(error => message.error(error.message))}>试听测谎</Button></div>
    <Slider aria-labelledby="alert-volume-label" value={volume} onChange={setVolume} onChangeComplete={value => void onChange({ ...settings, volume: value })} />
    <div className="alert-channel">
      <div className="panel-setting-toggle"><div><strong>Windows / 系统通知</strong><p>{permissionHint}</p></div><Switch aria-label="系统通知" checked={settings.notifications} disabled={!settings.notifications && (permission === 'unsupported' || permission === 'denied')} onChange={checked => void toggleNotifications(checked)} /></div>
      <div className="alert-channel-actions"><Button size="small" disabled={permission !== 'granted'} onClick={testNotification}>测试系统通知</Button><span>点击测谎通知可返回网页</span></div>
    </div>
    <div className="alert-channel">
      <div className="panel-setting-toggle"><div><strong>Bark 手机推送</strong><p>推送已开启的测谎、掉台、掉线、卷轴提醒</p></div><Switch aria-label="Bark 手机推送" checked={settings.bark.enabled} disabled={!settings.bark.link || changed || saving} onChange={enabled => void onChange({ ...settings, bark: { ...settings.bark, enabled } })} /></div>
      <Input.Password aria-label="Bark 推送链接" placeholder="粘贴 Bark App 的完整 HTTPS 推送链接" autoComplete="off" value={link} onChange={event => { setLink(event.target.value); setBarkStatus('') }} allowClear />
      <div className="alert-channel-actions"><Button size="small" loading={saving} disabled={!changed} onClick={() => void saveBark()}>保存链接</Button><Button size="small" loading={testing} disabled={!settings.bark.link || changed || saving} onClick={() => void testBark()}>测试推送</Button></div>
      <p className="alert-setting-note">{changed ? '链接尚未保存。' : settings.bark.link ? '链接已保存到当前浏览器。' : '链接仅保存在当前浏览器。'}清空并保存可移除。</p>
      {barkStatus && <p className="alert-setting-status" role="status">{barkStatus}</p>}
    </div>
    <LanSettings value={settings.lan} onChange={lan => onChange({ ...settings, lan })} />
    <div className="panel-setting-toggle"><div><strong>掉台距离</strong><p>黄点低于校准台面的像素数</p></div><InputNumber aria-label="掉台距离" min={1} max={30} value={settings.fallMargin} onChange={value => { if (value !== null) void onChange({ ...settings, fallMargin: value }) }} suffix="px" style={{ width: 90 }} /></div>
  </div>
}
