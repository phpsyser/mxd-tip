import { emptyLoot, type Loot } from '../src/domain/loot'
import { groupPickupItems } from '../src/domain/maple-loot'
import { useCallback, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { DashboardTheme, DashboardView } from '../src/App'
import { defaultBuffReminders, defaults, type AlertEvent, type ChatMessage, type Consumption, type Reading, type Settings, type SessionStatistics } from '../src/domain/types'
import type { Monitor } from '../src/hooks/useMonitor'
import type { Journey } from '../src/domain/journey'
import { MapCardView } from '../src/components/MapCard'
import type { MapInfo, MapDetail } from '../src/services/maps'
import '../src/styles.css'

const reading: Reading = {
  time: 1_000_000, width: 1366, height: 768, exp: { current: 448303, percent: 95.7, total: 468446 },
  hp: { current: 972, max: 1380, ratio: 972 / 1380 }, mp: { current: 2945, max: 2945, ratio: 1 }, level: 45,
  mapName: '北部森林训练场Ⅲ', jobName: null, mesos: null, buffs: {}, buffSeconds: {}, consumables: {}, consumableStates: {}, consumption: [],
  loot: emptyLoot, events: [], lieScore: 0, platform: { y: null, baseline: null, message: '尚未校准台面' }, regions: {}, statistics: null,
}
const view = { value: 180000, etaRate: 180000, etaRateSource: 'realtime' as const, etaMs: 402860, unit: 'exp' as const, approximate: false, point: { absolute: 448303, ratio: .957, requiredExp: 468446 }, level: 45, held: false, hidden: false, recovery: false, pending: false, netGain: 90000, allowTrend: true }
const statistics: SessionStatistics = {
  elapsed: 1800000, gained: 90000, average: 180000, trend: null, approximate: false, status: 'ready', levels: 0,
  view: { realtime: view, average: { ...view, etaRateSource: 'average' } }, mesos: { start: null, current: null, change: null, gained: null, perHour: null },
  chart: { from: 700000, to: 1000000, average: 180000, points: Array.from({ length: 31 }, (_, i) => ({ at: 700000 + i * 10000, value: 180000 + Math.sin(i / 3) * 20000, segment: 0, windowMs: 30000 })), gaps: [], recent: { value: 182000, at: 1000000, status: 'ready', windowMs: 30000, continuousMs: 300000 } },
}
const startedAt = Date.UTC(2026, 11, 19, 6)
const journey: Journey = { sessionId: 'ui-fixture', version: 3, startedAt, updatedAt: startedAt + 1800000, bucketSizeMs: 10000,
  points: Array.from({ length: 181 }, (_, i) => ({ activeDurationMs: i * 10000, capturedAt: startedAt + i * 10000, expGained: i * 500 + Math.sin(i / 5) * 100, level: 45, expAbsolute: 358303 + i * 500, expRatio: (358303 + i * 500) / 468446, mapName: i < 90 ? '北部森林训练场Ⅲ' : '北部森林训练场Ⅱ', approximate: false, continuity: i === 0 ? 'baseline' : i === 90 ? 'discontinuous' : 'contiguous', anchor: i === 0 || i === 90 })),
  events: [{ type: 'map-change', activeDurationMs: 900000, capturedAt: startedAt + 900000, mapName: '北部森林训练场Ⅱ' }],
}
function Preview() {
  const [settings, setSettings] = useState<Settings>(defaults), [mode, setMode] = useState<'idle' | 'connected'>('connected')
  const [recording, setRecording] = useState<Monitor['recording']>('recording'), [events, setEvents] = useState<AlertEvent[]>([])
  const [error, setError] = useState<string | null>(null)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [consumption, setConsumption] = useState<Consumption[]>([])
  const [loot, setLoot] = useState<Loot>(emptyLoot), lootRef = useRef(loot)
  lootRef.current = loot
  const setLootPrice = useCallback(async (key: string, price: number | null) => setLoot(previous => ({ ...previous, items: previous.items.map(item => groupPickupItems([item], 'mxdc')[0].key === key ? { ...item, customPrice: price ?? undefined } : item) })), [])
  const beginLootEdit = useCallback(async (sequence: number) => {
    const item = lootRef.current.items.find(row => row.firstSequence === sequence)!
    return { token: `ui-${sequence}`, item, commit: async (quantity: number) => setLoot(previous => ({ ...previous, items: previous.items.map(row => row.firstSequence === sequence ? { ...row, quantity: row.quantity - item.quantity + quantity, unknownQuantity: row.unknownQuantity - item.unknownQuantity } : row) })), cancel: async () => {} }
  }, [])
  function loadWidgets() {
    setSettings(previous => ({ ...previous, consumables: [{ id: 'ui-potion', name: '红药水（界面样例）', image: '/images/hp.png', threshold: 10 }], buffs: [{ id: 'ui-buff', name: '魔法盾（界面样例）', image: '/images/exp.png', threshold: 10, enabled: true, reminders: { ...defaultBuffReminders } }] }))
    setConsumption([{ id: 'ui-potion', name: '红药水（界面样例）', current: 207, consumed: 12 }])
    setLoot({ ...emptyLoot, initialized: true, mesos: 1200, items: Array.from({ length: 28 }, (_, i) => ({ name: `界面样例物品 ${i + 1}`, quantity: i === 0 ? 1200 : 30 - i, unknownQuantity: i === 1 ? 2 : 0, truncated: false, firstSequence: i + 1, firstAt: startedAt + i * 1000, customPrice: i % 3 === 0 ? 125 : undefined, repair: i < 3 ? { name: `界面样例物品 ${i + 1}`, image: '/images/hp.png' } : undefined })), recent: [{ kind: 'mesos', amount: 1200, sequence: 29, capturedAt: startedAt + 30000 }, { kind: 'item', name: '界面样例物品 1', quantity: 1200, truncated: false, sequence: 1, capturedAt: startedAt }] })
    setChatMessages(Array.from({ length: 720 }, (_, i) => ({ id: `ui-chat-${i}`, at: startedAt + Math.floor(i / 3) * 1000, order: i, preset: 'mxdc', type: i % 10 === 0 ? 'notice' : 'normal', author: i % 10 === 0 ? undefined : '样例角色', text: `离线界面样例消息 ${i + 1}`, status: 'read' })))
  }
  const recorded = recording !== 'idle'
  const monitor: Monitor = {
    state: mode, progress: '', error, setError, reading: mode === 'connected' ? reading : null, recording, controlling: false, confirmingStart: false, cancelStart: () => {}, captureInterrupted: false,
    chatMessages, chatStage: chatMessages.length ? 'compact' : 'waiting', journey: recorded ? journey : null, elapsed: recorded ? statistics.elapsed : 0, events, setEvents, loot, setLootPrice, beginLootEdit, consumption, setConsumed: async (id, consumed) => setConsumption(previous => previous.map(row => row.id === id ? { ...row, consumed } : row)), lastFrame: 0, statistics: recorded ? statistics : null,
    connect: async () => { setMode('connected'); setRecording('idle') }, stop: async () => { setMode('idle'); setRecording('idle') },
    start: async () => { setRecording('recording') }, pause: async () => { setRecording('paused') }, end: async () => { setRecording('ended') },
    snapshot: () => new URL('./fixtures/game.png', import.meta.url).href, calibrate: async () => 42, testSound: async () => {}, previewBuff: async () => {},
  }
  return <><div style={{ position: 'relative', zIndex: 50, padding: '8px 16px', background: '#fff5d6', textAlign: 'center' }}>离线 UI 验证 · 使用固定展示数据，不连接游戏。{' '}<button onClick={() => { setMode('idle'); setRecording('idle') }}>未连接</button>{' '}<button onClick={() => { setMode('connected'); setRecording('idle') }}>已连接</button>{' '}<button onClick={() => { setMode('connected'); setRecording('recording') }}>记录中</button>{' '}<button onClick={loadWidgets}>加载 BUFF 与聊天样例</button></div><DashboardView settings={settings} change={async next => setSettings(next)} monitor={monitor} /></>
}
function Viewport() {
  const [width, setWidth] = useState<number | null>(null)
  const [scenario, setScenario] = useState('dashboard')
  return <><div style={{ padding: 12, display: 'flex', gap: 8 }}><strong>响应式验证</strong><button onClick={() => setWidth(null)}>桌面</button><button onClick={() => setWidth(1024)}>1024 px</button><button onClick={() => setWidth(390)}>390 px</button><button onClick={() => setScenario('dashboard')}>控制面板样例</button><button onClick={() => setScenario('map')}>地图资料样例</button></div><iframe title="控制面板验证" src={`/ui-validation.html?frame&scenario=${scenario}`} style={{ display: 'block', margin: '0 auto', width: width ?? '100%', maxWidth: '100%', height: 1200, border: 0 }} /></>
}
const map: MapInfo = { id: 100, name: '地图界面验证样例', street: '固定展示数据', image: '/images/maple-leaf.png', town: false, npcCount: 0, spawnCount: 30, minLevel: 10, maxLevel: 30,
  monsters: Array.from({ length: 7 }, (_, i) => ({ id: i + 1, name: `样例怪物 ${i + 1}`, level: 10 + i, spawnCount: 4, exp: 100 + i, icon: '/images/hp.png' })) }
const detail: MapDetail = { version: 1, mapId: 100, monsters: map.monsters, drops: Array.from({ length: 25 }, (_, i) => ({ id: i + 1, name: `样例${i < 17 ? '装备' : '卷轴'} ${i + 1}`, category: i < 17 ? 'equipment' : 'scroll', icon: '/images/exp.png', sellPrice: 1000, tooltip: { title: `展示道具 ${i + 1}`, lines: ['仅用于界面验证，不代表真实游戏资料。'] }, sources: [{ monsterId: i % 7 + 1, monsterName: `样例怪物 ${i % 7 + 1}`, dropRate: null }] })) }
function MapPreview() { return <><p style={{ padding: 12, background: '#fff5d6' }}>地图界面验证：全部为固定展示数据。</p><div style={{ padding: 16, maxWidth: 480, margin: '0 auto' }}><MapCardView name={map.name} connected map={map} detail={detail} candidates={[map]} state="ready" detailState="ready" error="" choose={() => {}} reselect={() => {}} retry={() => {}} /></div></> }
const root = createRoot(document.getElementById('root')!)
const params = new URLSearchParams(location.search)
root.render(params.has('frame') ? <DashboardTheme>{params.get('scenario') === 'map' ? <MapPreview /> : <Preview />}</DashboardTheme> : <Viewport />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
