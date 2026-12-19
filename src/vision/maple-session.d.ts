import type { SessionStatistics } from '../domain/types'
import type { MapleEngine, MapleReading } from './maple-engine'
type Resource = { current: number | null; max: number | null; ratio: number | null }
export type GameState = {
  capturedAt: number
  level: number | null
  exp: { absolute: number | null; ratio: number | null; requiredExp?: number | null }
  hp: Resource; mp: Resource
  mesos: number | null; mapName: string | null; jobName: string | null
}
export class MapleSession {
  constructor(recognizer?: Pick<MapleEngine, 'observeExpAdmission'>)
  state: GameState | null
  interrupted: boolean
  previewExp: import('../domain/types').ExpReading | null
  prepareStart(requestedAt: number): (now: number) => { status: 'ready' | 'pending' | 'ignored'; baseline?: GameState }
  finalSampleReady: boolean
  status: 'idle' | 'recording' | 'paused' | 'ended'
  pickupAccounting: unknown
  pickupMap: { value: string | null; capturedAt: number; candidate?: string; conflict?: boolean } | null
  observe(raw: MapleReading): GameState
  control(action: 'start' | 'pause' | 'end', now: number, baseline?: GameState): void
  boundary(now: number): void
  interrupt(now: number): void
  snapshot(now: number): SessionStatistics | null
  takeJourneyUpdate(): import('../domain/journey').Journey | null | undefined
}
