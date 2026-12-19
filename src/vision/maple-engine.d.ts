import type { Settings, Rect } from '../domain/types'
type Value<T> = { value: T | null; capturedAt: number; confidence: number; rawText?: string }
export const CORE_RECOGNITION_INTERVAL_MS: number
export type MapleReading = {
  capturedAt: number
  exp: Value<{ absolute: number | null; ratio: number | null }>
  hp: Value<{ current: number | null; max: number | null; ratio: number | null }>
  mp: Value<{ current: number | null; max: number | null; ratio: number | null }>
  level: Value<number>; mapName: Value<string>; jobName: Value<string>; mesos: Value<number>
  diagnostics: { hudConfidence?: number; processingMs?: number; rejectedReason?: string; metrics?: Record<string, { status: string; failureReason?: string; rawText?: string; confidence?: number }> }
}
export class MapleEngine {
  profile: unknown
  layoutError: string
  onIdle: (() => void) | null
  onCompletion: ((reading: MapleReading) => void) | null
  invalidateDelivery(): void
  observeExpAdmission(at: number, accepted: boolean, needsLevel: boolean): void
  auxiliary: unknown
  statisticsDelayed: boolean
  init(): Promise<void>
  waitForIdle(): Promise<void>
  interrupt(): void
  startSession(time: number, resume: boolean): void
  reset(): Promise<void>
  recognize(frame: ImageData, settings: Settings, capturedAt: number, priority?: { action: 'start' | 'end'; signal: AbortSignal }): Promise<MapleReading>
  text(image: ImageData): Promise<{ text: string; items: { text: string; confidence: number }[]; confidence: number } | null>
  get regions(): Record<string, { rect: Rect; textRect?: Rect }>
}
