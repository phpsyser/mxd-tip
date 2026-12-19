import { lazy, memo, Suspense, useEffect, useRef, useState } from 'react'
import { Drawer, Spin, Tooltip } from 'antd'
import { ChevronRight, MapPin, RefreshCw, X } from 'lucide-react'
import { findMaps, loadMapDetail, type MapInfo, type MapDetail } from '../services/maps'
import { assetUrl } from '../services/assets'
import './MapCard.css'
const MapDossier = lazy(() => import('./MapDossier'))

export const MapCard = memo(function MapCard({ name, connected }: { name: string | null; connected: boolean }) {
  const [candidates, setCandidates] = useState<MapInfo[]>([]), [map, setMap] = useState<MapInfo | null>(null)
  const [detail, setDetail] = useState<MapDetail | null>(null), [revision, setRevision] = useState(0)
  const [state, setState] = useState<'idle' | 'loading' | 'choice' | 'ready' | 'empty' | 'error'>('idle')
  const [detailState, setDetailState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setMap(null); setCandidates([]); setDetail(null)
    if (!name || !connected) { setState('idle'); return }
    setState('loading'); setError('')
    findMaps(name).then(items => {
      if (!active) return
      setCandidates(items)
      if (items.length === 1) { setMap(items[0]); setState('ready') }
      else setState(items.length ? 'choice' : 'empty')
    }).catch(cause => { if (active) { setState('error'); setError(cause instanceof Error ? cause.message : String(cause)) } })
    return () => { active = false }
  }, [name, connected, revision])
  useEffect(() => {
    if (!map) { setDetail(null); setDetailState('idle'); return }
    let active = true
    setDetail(null); setDetailState('loading')
    loadMapDetail(map.id).then(value => { if (active) { setDetail(value); setDetailState('ready') } }).catch(() => { if (active) setDetailState('error') })
    return () => { active = false }
  }, [map, revision])
  return <MapCardView name={name} connected={connected} map={map} detail={detail} candidates={candidates} state={state} detailState={detailState} error={error} choose={map => { setMap(map); setState('ready') }} reselect={() => setState('choice')} retry={() => setRevision(value => value + 1)} />
})

type ViewProps = { name: string | null; connected: boolean; map: MapInfo | null; detail: MapDetail | null; candidates: MapInfo[]; state: 'idle' | 'loading' | 'choice' | 'ready' | 'empty' | 'error'; detailState: 'idle' | 'loading' | 'ready' | 'error'; error: string; choose: (map: MapInfo) => void; reselect: () => void; retry: () => void }
const summary = (map: MapInfo) => map.town ? `城镇${map.npcCount ? ` · ${map.npcCount} 位 NPC` : ''}` : `${map.maxLevel ? `Lv.${map.minLevel}–${map.maxLevel} · ` : ''}${map.spawnCount} 只`
function Tile({ item }: { item: { name: string; icon: string | null; tooltip?: { title: string; lines: string[] } } }) {
  return <Tooltip title={<><strong>{item.tooltip?.title ?? item.name}</strong>{item.tooltip?.lines.map((line, i) => <div key={i}>{line}</div>)}</>}><span className="current-map-tile-art">{item.icon && <img src={item.icon} alt={item.name} loading="lazy" decoding="async" />}</span></Tooltip>
}
function PreviewRow({ label, kind, items }: { label: string; kind: 'monster' | 'equipment' | 'scroll'; items: Array<{ id: number; name: string; icon: string | null; tooltip?: { title: string; lines: string[] } }> }) {
  const track = useRef<HTMLSpanElement>(null), [width, setWidth] = useState(0)
  useEffect(() => { const observer = new ResizeObserver(entries => setWidth(entries[0].contentRect.width)); observer.observe(track.current!); return () => observer.disconnect() }, [])
  const columns = Math.max(1, Math.floor((width + 2) / 38)), capacity = columns * (kind === 'equipment' ? 2 : 1)
  const count = items.length > capacity ? Math.max(0, capacity - 1) : items.length
  return <span className={`current-map-preview-row is-${kind}`}><span className="current-map-row-label">{label}</span><span ref={track} className="current-map-preview-track" style={{ gridTemplateColumns: `repeat(${columns},36px)` }}>{items.slice(0, count).map(item => <span className={`current-map-tile is-${kind}`} key={item.id}><Tile item={item} />{kind === 'scroll' && <span className="current-map-tile-name">{item.name}</span>}</span>)}{items.length > count && <span className="current-map-rest"><b>+{items.length - count}</b><ChevronRight /></span>}{!items.length && <span className="current-map-note">这张地图没有怪物</span>}</span></span>
}
export function MapCardView({ name, connected, map, detail, candidates, state, detailState, error, choose, reselect, retry }: ViewProps) {
  const [opened, setOpened] = useState(false), [width, setWidth] = useState(420)
  const root = useRef<HTMLElement>(null)
  const ready = map && state === 'ready', monsters = detail?.monsters ?? map?.monsters ?? []
  useEffect(() => { const observer = new ResizeObserver(entries => setWidth(entries[0].contentRect.width + 24)); observer.observe(root.current!); return () => observer.disconnect() }, [])
  useEffect(() => { setOpened(false) }, [map?.id])
  const choice = (items: MapInfo[]) => items.map(item => <button type="button" key={item.id} className="current-map-candidate" onClick={() => choose(item)}><span className="current-map-thumbnail"><img src={item.image ?? assetUrl('/images/map.png')} alt="" loading="lazy" /></span><span><strong>{item.name}</strong><small>{item.street} · {item.id}</small></span><ChevronRight /></button>)
  const heading = <span className="current-map-heading-title"><img src={assetUrl('/images/map.png')} width="20" height="20" alt="" />当前地图</span>
  return <><section ref={root} className={`panel current-map-card ${width < 380 ? 'is-narrow' : ''} ${ready ? 'is-ready' : ''}`} aria-label="当前地图">
    {ready ? <><button type="button" className="current-map-main" aria-label={`查看${map.name}的完整资料`} aria-haspopup="dialog" aria-expanded={opened} onClick={() => setOpened(true)}><span className="current-map-heading">{heading}<span className="current-map-hint">查看详情<ChevronRight /></span></span><span className="current-map-content"><span className="current-map-overview"><span className="current-map-identity"><span className="current-map-thumbnail"><img src={map.image ?? assetUrl('/images/map.png')} alt={`${map.name}的小地图`} /></span><span className="current-map-name"><strong>{map.name}</strong><small>{summary(map)}</small></span></span><span className="current-map-efficiency"><span className="current-map-eyebrow"><img src={assetUrl('/images/exp.png')} width="15" height="15" alt="" /><span>参考经验效率</span></span><span className="current-map-rate"><span className="current-map-efficiency-empty">暂无参考效率</span></span><span className="current-map-scope" /></span></span><span className="current-map-catalog"><PreviewRow label="怪物" kind="monster" items={monsters} />{(['equipment', 'scroll'] as const).map(category => { const items = (detail?.drops ?? []).filter(item => item.category === category); return items.length > 0 && <PreviewRow key={category} label={category === 'equipment' ? '装备' : '卷轴'} kind={category} items={items} /> })}{detailState === 'loading' && <span className="current-map-note">正在加载地图资料…</span>}{detailState === 'error' && <span className="current-map-note">地图资料加载失败</span>}{detailState === 'ready' && !detail?.drops.length && <span className="current-map-note">暂无装备或卷轴掉落资料</span>}</span></span></button>{detailState === 'error' && <button className="current-map-action current-map-retry" onClick={retry}><RefreshCw />重试</button>}</> : <><header className="current-map-heading">{heading}</header>{state === 'choice' ? <div className="current-map-choice"><p>请选择当前地图</p>{choice(candidates.slice(0, 2))}{candidates.length > 2 && <button className="current-map-action" onClick={() => setOpened(true)}>+{candidates.length - 2}</button>}</div> : <div className="current-map-empty" role="status"><span className="current-map-empty-icon">{state === 'loading' ? <Spin size="small" /> : <MapPin />}</span><strong>{name ?? '当前地图'}</strong><p>{!connected ? '连接游戏窗口后显示地图' : state === 'loading' ? '正在查找地图…' : state === 'error' ? error : state === 'empty' ? '暂未找到匹配地图' : '等待识别当前地图'}</p>{(state === 'error' || state === 'empty') && <button className="current-map-action" onClick={retry}><RefreshCw />重试</button>}</div>}</>}
  </section><Drawer open={opened} onClose={() => setOpened(false)} title="当前地图" size="min(600px,100vw)" className="map-detail-drawer" closeIcon={<X size={18} />} destroyOnHidden>{state === 'choice' ? <div className="current-map-choice"><p>请选择当前地图</p>{choice(candidates)}</div> : map && <Suspense fallback={<Spin size="small" />}><MapDossier key={map.id} map={map} detail={detail} state={detailState} canReselect={candidates.length > 1} reselect={reselect} retry={retry} /></Suspense>}</Drawer></>
}
