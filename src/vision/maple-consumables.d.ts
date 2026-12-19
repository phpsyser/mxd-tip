import type { Consumption, Settings, TrackedItem } from '../domain/types'
export type BarReading = { at: number; state: 'locating' | 'unmatched' | 'ambiguous' | 'unreadable' | 'confirming' | 'confirmed'; value: number | null; slots: number[] }
export class MapleConsumables {
  issue: string
  consumption: Consumption[]
  inspect(frame: ImageData, settings: Settings, time: number): Promise<Record<string, BarReading>>
  reset(): void
  boundary(at: number, reason: string): void
  control(action: 'start' | 'pause' | 'end', at: number): void
  setConsumed(item: TrackedItem, consumed: number, at: number): void
  nextOcr(now: number): { at: number; deadline: number; retry: boolean } | null
  offer(engine: unknown): Promise<void> | undefined
}
