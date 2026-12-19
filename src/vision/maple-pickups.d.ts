import type { Settings } from '../domain/types'
import type { Loot, LootEdit } from '../domain/loot'
export class MaplePickups {
  inspect(frame: ImageData, settings: Settings, profile: unknown, time: number, mapReading?: { value: string | null; capturedAt: number; candidate?: string; conflict?: boolean } | null): Loot
  start(at: number): void
  reset(accounting?: unknown): void
  boundary(time: number): void
  suspend(time: number): void
  snapshot(): Loot
  takeTrace(): unknown[] | undefined
  takeUpdate(next: Loot): Loot | undefined
  setPrice(groupKey: string, price: number | null): Loot
  beginQuantityEdit(sequence: number): LootEdit
  commitQuantityEdit(token: string, quantity: number): Loot
  cancelQuantityEdit(token: string): void
  finish(at: number, engine: unknown, waitForCore: () => Promise<void>): Promise<Loot>
  nextOcr(now: number): { at: number; deadline: number; retry: boolean } | null
  offer(engine: unknown, shortTurn?: boolean): Promise<void> | undefined
}
