import { useEffect, useRef, useState } from 'react'
import { Button, Input, Switch } from 'antd'
import type { LanTarget, Settings } from '../domain/types'
import { findReceivers, pushLan } from '../services/lan'

export function LanSettings({ value, onChange }: {
  value: Settings['lan']; onChange: (next: Settings['lan']) => Promise<void>
}) {
  const { target, enabled } = value
  const [address, setAddress] = useState(target?.ip ?? '192.168.1.0/24')
  const [devices, setDevices] = useState<LanTarget[]>([])
  const [busy, setBusy] = useState<'search' | 'test' | null>(null)
  const [status, setStatus] = useState('')
  const task = useRef<AbortController | null>(null)
  useEffect(() => () => task.current?.abort(), [])

  function cancel() {
    task.current?.abort()
    task.current = null
    setBusy(null)
    setStatus('')
  }
  async function run(action: 'search' | 'test') {
    const controller = new AbortController()
    task.current = controller
    const { signal } = controller
    setBusy(action)
    try {
      if (action === 'search') {
        setDevices([])
        setStatus('查找中，请允许浏览器访问本地网络。')
        const count = await findReceivers(address, signal, device => setDevices(list => [...list, device]))
        if (!signal.aborted) setStatus(count ? '请选择接收提醒的电脑。' : '未找到主控，请检查网段、本地网络权限和主控状态。')
      } else if (target) {
        setStatus('正在发送测试提醒…')
        await pushLan(target, { kind: 'test' }, signal)
        if (!signal.aborted) setStatus('主控已接收，请在对方电脑确认通知。')
      }
    } catch (error) {
      if (!signal.aborted) setStatus((error as Error).message)
    } finally {
      if (!signal.aborted) { task.current = null; setBusy(null) }
    }
  }
  function select(device: LanTarget | null) {
    cancel()
    setDevices([])
    void onChange({ target: device, enabled: !!device && enabled })
  }
  return <div className="alert-channel lan-settings">
    <div className="panel-setting-toggle">
      <div><strong>局域网推送</strong><p>{target ? `${target.hostName} · ${target.ip}` : '由另一台电脑上的 nono 主控弹窗和播报'}</p></div>
      <Switch aria-label="局域网推送" disabled={!target} checked={enabled} onChange={checked => void onChange({ ...value, enabled: checked })} />
    </div>
    <div className="lan-address">
      <Input aria-label="主控 IP 或网段" placeholder="主控 IP 或 /24 网段" value={address} disabled={!!busy}
        onChange={event => { setAddress(event.target.value); setStatus(''); setDevices([]) }} />
      {busy === 'search' ? <Button onClick={cancel}>停止查找</Button> : <Button disabled={!address.trim() || !!busy} onClick={() => void run('search')}>查找主控</Button>}
    </div>
    {devices.length > 0 && <div className="lan-devices">{devices.map(device =>
      <Button key={device.ip} size="small" onClick={() => select(device)}>{device.hostName} · {device.ip}</Button>
    )}</div>}
    {target && <div className="alert-channel-actions">
      <Button size="small" loading={busy === 'test'} disabled={busy === 'search'} onClick={() => void run('test')}>测试局域网推送</Button>
      <Button size="small" type="text" onClick={() => select(null)}>移除主控</Button>
    </div>}
    <p className="alert-setting-note">{target ? '仅发送已开启的测谎、掉台、掉线和卷轴提醒。' : '输入主控 IP 或确认所在网段，查找后选择设备并开启。'}</p>
    {status && <p className="alert-setting-status" role="status">{status}</p>}
  </div>
}
