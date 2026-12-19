import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from 'antd'
import { EyeOff, RotateCcw, Settings, X } from 'lucide-react'
import type { Reading } from '../domain/types'
import { number } from '../domain/statistics'
import { assetUrl } from '../services/assets'
import './CharacterCard.css'

export function CharacterCard({ reading, connected, enabled, onSettings, onEnable, children }: { reading: Reading | null; connected: boolean; enabled: boolean; onSettings: () => void; onEnable: () => void; children: ReactNode }) {
  const [hidden, setHidden] = useState(false), root = useRef<HTMLElement>(null)
  useEffect(() => { if (enabled) setHidden(false) }, [enabled])
  useEffect(() => { if (hidden) root.current?.querySelector<HTMLButtonElement>('.buff-add')?.focus({ preventScroll: true }) }, [hidden])
  const gear = <Button type="text" className="gear" aria-label="角色状态设置" icon={<Settings size={16} />} onClick={onSettings} />
  return <section ref={root} className={`panel metric-card character-card ${hidden ? 'is-buffs-only' : ''}`} aria-label="角色状态">
    {!hidden && <><header className="metric-header"><div className="metric-title"><img src={assetUrl('/images/hp.png')} alt="" /><h2>角色状态</h2></div>{gear}</header><div className={`vitals-content ${enabled ? '' : 'recognition-disabled'}`}>
      <div className="vitals-readouts" aria-hidden={!enabled} inert={!enabled}>{connected && (reading?.hp || reading?.mp) ? (['hp', 'mp'] as const).map(key => <div className={`vital-row ${key}`} key={key}><b>{key.toUpperCase()}</b><div className="vital-track"><div style={{ width: `${reading[key] ? (reading[key]!.ratio ?? 0) * 100 : 0}%` }} /></div><span className="vital-value">{reading[key] ? <>{number(reading[key]!.current)}<small> / {number(reading[key]!.max)}</small></> : '等待识别'}</span></div>) : <p>{connected ? '等待生命与魔法读数…' : '连接游戏后，显示生命与魔法状态。'}</p>}</div>
      {!enabled && <div className="recognition-disabled-overlay"><span className="recognition-disabled-state" role="status"><EyeOff size={18} />已关闭识别</span><div className="recognition-disabled-actions"><Button size="small" className="recognition-restore" icon={<RotateCcw size={14} />} onClick={onEnable}>恢复识别</Button><Button size="small" className="recognition-hide" icon={<X size={14} />} onClick={() => setHidden(true)}>隐藏卡片</Button></div></div>}
    </div></>}
    {hidden && <div className="character-hidden-settings">{gear}</div>}{children}
  </section>
}
