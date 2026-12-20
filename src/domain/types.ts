export type Rect = { x: number; y: number; width: number; height: number }
export type RegionKey = 'game' | 'exp' | 'hp' | 'mp' | 'loot' | 'minimap' | 'buffs' | 'chatCompact' | 'chatExpanded'
export const regionNames: Record<RegionKey, string> = {
  game: '游戏内容区', exp: '经验数字', hp: '生命值数字', mp: '魔法值数字',
  loot: '拾取信息', minimap: '小地图地形', buffs: 'BUFF 图标栏',
  chatCompact: '紧凑聊天框', chatExpanded: '展开聊天框',
}
export type AlertKind = 'lie' | 'fall' | 'disconnect' | 'scroll' | 'buff' | 'consumable'
export const alertNames: Record<AlertKind, string> = {
  lie: '测谎提醒', fall: '掉台提醒', disconnect: '掉线提醒', scroll: '卷轴提醒',
  buff: 'BUFF 提醒', consumable: '消耗品提醒',
}
export type AlertEvent = { id: string; kind: AlertKind; message: string; time: number; sound?: boolean; scrollPercent?: 10 | 60 }
export type LanTarget = { ip: string; stableId: string; hostName: string }
export type TrackedItem = { id: string; name: string; image: string; region?: Rect; signature?: number[]; catalog?: { kind: 'skills' | 'items'; id: string }; threshold: number }
export type BuffReminders = { nearing: boolean; missing: boolean; missingDelaySeconds: number; speech: boolean }
export type BuffItem = TrackedItem & { enabled: boolean; reminders: BuffReminders; manualTimer?: { enabled: boolean; seconds: number }; customAudioEnabled?: boolean; customAudioId?: string; missingCustomAudioId?: string }
export const defaultBuffReminders: BuffReminders = { nearing: true, missing: false, missingDelaySeconds: 10, speech: true }
export type Settings = {
  version: 1
  unit: 'hour' | 'minute'
  eta: 'realtime' | 'average'
  lootEnabled: boolean
  mesosEnabled: boolean
  chatEnabled: boolean
  vitalsEnabled: boolean
  captureFps: 4 | 8 | 10 | 20 | 30
  sound: boolean
  volume: number
  speech: import('./buff-audio').SpeechPreferences
  notifications: boolean
  bark: { enabled: boolean; link: string }
  lan: { enabled: boolean; target: LanTarget | null }
  alerts: Record<'lie' | 'fall' | 'disconnect' | 'scroll', boolean>
  fallMargin: number
  regions: Partial<Record<RegionKey, Rect>>
  buffs: BuffItem[]
  consumables: TrackedItem[]
}
export type ExpReading = { current: number | null; total: number | null; percent: number | null }
export type Vital = { current: number | null; max: number | null; ratio: number | null }
export type Consumption = { id: string; name: string; current: number | null; consumed: number }
export type ChatMessage = { id: string; preset: 'mxdc' | 'gcw'; at: number; order: number; type: 'normal' | 'megaphone' | 'notice' | 'event' | 'unknown'; author?: string; text: string; status: 'reading' | 'read' | 'unreadable' | 'gap' }
export type ChatStage = 'waiting' | 'locating' | 'compact' | 'expanded' | 'history' | 'reading' | 'ocrError'
export type ChatUpdate = { row?: ChatMessage; replaceId?: string; stage?: ChatStage }
export type SessionResult = { statistics: SessionStatistics | null; loot: import('./loot').Loot; consumption: Consumption[]; warning?: string; diagnostics?: { pickups: unknown[] | undefined; auxiliary: unknown[] } }
export type ExperienceView = {
  value: number | null; etaRate: number | null; etaRateSource: 'realtime' | 'average' | null; etaMs: number | null
  unit: 'exp' | 'percentage-points'; approximate: boolean; point?: { absolute: number | null; ratio: number | null; requiredExp?: number | null }
  level?: number | null; held: boolean; hidden: boolean; recovery: boolean; pending: boolean; netGain: number | null; allowTrend: boolean
}
export type ExperienceChart = {
  unit?: 'exp' | 'percentage-points'; approximate?: boolean
  from: number; to: number; average: number | null
  points: Array<{ at: number; value: number | null; segment: number; windowMs?: number }>
  gaps: Array<{ from: number; to: number; reason: 'paused' | 'interrupted' | 'pending' | 'warming'; windowMs?: number }>
  recent: { value: number | null; at: number | null; status: 'ready' | 'warming' | 'stale' | 'pending' | 'paused' | 'unavailable'; windowMs?: number; continuousMs?: number }
}
export type SessionStatistics = {
  elapsed: number
  gained: number | null
  average: number | null
  trend: { direction: 'up' | 'down'; delta: number } | null
  approximate: boolean
  status: 'ready' | 'stale' | 'pending-transition' | 'unresolved-level' | 'unavailable'
  levels: number
  chart: ExperienceChart | null
  view: Record<'realtime' | 'average', ExperienceView>
  mesos: { start: number | null; current: number | null; change: number | null; gained: number | null; perHour: number | null }
}
export type Reading = {
  time: number
  exp: ExpReading | null
  hp: Vital | null
  mp: Vital | null
  loot?: import('./loot').Loot
  buffs: Record<string, boolean | null>
  buffSeconds: Record<string, number | null>
  buffAudio?: import('./buff-audio').BuffAudioUpdate
  consumables: Record<string, number | null>
  consumableStates: Record<string, string>
  consumption: Consumption[]
  lieScore: number
  recognitionIssue?: string
  diagnostics?: unknown
  statistics: SessionStatistics | null
  platform: { y: number | null; baseline: number | null; message: string }
  events: Array<Omit<AlertEvent, 'id' | 'time'>>
  width: number
  height: number
  level: number | null
  mapName: string | null
  jobName: string | null
  mesos: number | null
  regions: Partial<Record<RegionKey, Rect>>
}
export type WorkerRequest =
  | { id: number; type: 'init' }
  | { id: number; type: 'configure'; settings: Settings }
  | { id: number; type: 'session'; action: 'start' | 'pause' | 'end'; time: number; sampleFinal?: boolean }
  | { id: number; type: 'cancel-start' }
  | { id: number; type: 'frame'; frame: ImageBitmap; time: number }
  | { id: number; type: 'calibrate'; frame: ImageBitmap }
  | { id: number; type: 'reset' }
  | { id: number; type: 'interrupt'; time: number }
  | { id: number; type: 'consumption'; itemId: string; consumed: number; time: number }
  | { id: number; type: 'loot-price'; groupKey: string; price: number | null }
  | { id: number; type: 'loot-edit-begin'; sequence: number }
  | { id: number; type: 'loot-edit-commit'; token: string; quantity: number }
  | { id: number; type: 'loot-edit-cancel'; token: string }
export type WorkerResult = Reading | SessionResult | import('./loot').Loot | import('./loot').LootEdit | number | null
export type WorkerResponse = { id: number; result?: WorkerResult; error?: string; progress?: string; chat?: ChatUpdate; journey?: import('./journey').Journey | null }
export const defaults: Settings = {
  version: 1, unit: 'hour', eta: 'realtime', lootEnabled: true, mesosEnabled: true, chatEnabled: true, vitalsEnabled: true, captureFps: 30,
  sound: true, volume: 100, speech: { voice: '', rate: 1.5, volume: 100 }, notifications: false,
  bark: { enabled: false, link: '' },
  lan: { enabled: false, target: null },
  alerts: { lie: true, fall: false, disconnect: true, scroll: true },
  fallMargin: 3, regions: {}, buffs: [], consumables: [],
}
