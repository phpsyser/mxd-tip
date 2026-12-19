import { useMemo, useState } from 'react'
import { Button, Select, Spin, Tooltip } from 'antd'
import type { MapDetail, MapInfo } from '../services/maps'
import { assetUrl } from '../services/assets'
import './MapDossier.original.css'

type RackItem = { id: number; name: string; icon: string | null; caption?: string; tooltip?: { title: string; lines: string[] } }
function IconRack({ items, drops = false }: { items: RackItem[]; drops?: boolean }) {
  if (!items.length) return <div className="rank-rack-empty-box"><p className="rank-rack-empty">{drops ? '暂无掉落资料' : '这张地图没有怪物'}</p></div>
  return <div className="rank-rack"><ul className={`rank-rack-grid ${drops ? 'is-drops' : ''}`}>{items.map(item => <li key={item.id} className={`rank-rack-slot ${drops ? 'is-drop' : ''}`}><Tooltip trigger={['hover', 'focus', 'click']} title={<><strong>{item.tooltip?.title ?? item.name}</strong>{item.tooltip?.lines.map((line, i) => <div key={i}>{line}</div>)}</>}><button type="button" className="rank-entity-trigger" aria-label={`查看${item.name}资料`}><span className={`rank-slot-card ${drops ? 'is-drop' : ''}`}><span className="rank-rack-thumb"><span className="rank-rack-icon">{item.icon && <img src={item.icon} alt="" loading="lazy" decoding="async" />}</span></span><span className="rank-rack-meta"><span className="rank-rack-name">{item.name}</span>{item.caption && <span className="rank-rack-caption">{item.caption}</span>}</span></span></button></Tooltip></li>)}</ul></div>
}
export default function MapDossier({ map, detail, state, canReselect, reselect, retry }: { map: MapInfo; detail: MapDetail | null; state: 'idle' | 'loading' | 'ready' | 'error'; canReselect: boolean; reselect: () => void; retry: () => void }) {
  const [monster, setMonster] = useState<number | 'all'>('all')
  const monsters = detail?.monsters ?? map.monsters
  const drops = useMemo(() => (detail?.drops ?? []).filter(drop => monster === 'all' || drop.sources?.some(source => source.monsterId === monster)), [detail, monster])
  return <div className="rank-page current-map-dossier">{canReselect && <div className="current-map-dossier-status"><span>当前选择</span><Button size="small" onClick={reselect}>重新选择</Button></div>}<article className="rank-dossier" aria-label="地图资料">
    <section className="rank-dossier-identity rank-dossier-section"><div className="rank-dossier-art-frame"><figure className="rank-dossier-art"><img src={map.image ?? assetUrl('/images/map.png')} alt={`${map.name}的小地图`} /></figure></div><div className="rank-dossier-identity-body"><div className="rank-dossier-kicker-row"><span className="rank-kicker-pill">地图资料</span></div><h2 className="rank-dossier-title">{map.name}</h2><p className="rank-dossier-meta"><span className="rank-dossier-location">{map.street}</span><span>·</span><span>{map.town ? `城镇 · ${map.npcCount} 位 NPC` : `Lv.${map.minLevel}–${map.maxLevel} · ${map.spawnCount} 只`}</span></p></div></section>
    <section className="rank-dossier-section rank-efficiency-card" role="status"><p className="rank-kicker">参考经验效率</p><p className="rank-dossier-note">暂无参考效率</p></section>
    <section className="rank-dossier-section rank-catalog-section"><div className="rank-card-header"><h3 className="rank-kicker">怪物</h3></div>{state === 'loading' && !detail ? <div className="rank-catalog-loading"><Spin size="small" /><span className="rank-dossier-note">正在加载地图资料…</span></div> : state === 'error' && !detail ? <div className="rank-dossier-error"><span>地图资料加载失败</span><Button size="small" onClick={retry}>重试</Button></div> : <IconRack items={monsters.map(item => ({ ...item, caption: `Lv.${item.level}` }))} />}</section>
    {(state === 'ready' || detail) && <section className="rank-dossier-section rank-catalog-section"><div className="rank-card-header"><h3 className="rank-kicker">掉落物品</h3>{monsters.length > 0 && detail?.drops.some(drop => drop.sources?.length) && <Select className="map-drop-filter" aria-label="筛选掉落怪物" value={monster} onChange={setMonster} options={[{ value: 'all', label: '全部怪物' }, ...monsters.map(item => ({ value: item.id, label: item.name }))]} />}</div>{(['equipment', 'scroll'] as const).map(category => <section className="rank-drop-category" key={category}><h4 className="rank-subkicker">{category === 'equipment' ? '装备' : '卷轴'}</h4><IconRack drops items={drops.filter(item => item.category === category)} /></section>)}</section>}
  </article></div>
}
