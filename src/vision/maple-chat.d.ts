import type { ChatUpdate, Settings } from '../domain/types'
export class MapleChat {
  constructor(publish: (update: ChatUpdate) => void, schedule: () => void)
  inspect(frame: ImageData, settings: Settings, profile: unknown, at: number, canvas: OffscreenCanvas): void
  reset(): void
  nextOcr(now: number): { at: number; deadline: number; retry: boolean } | null
  offer(engine: unknown, shortTurn?: boolean): Promise<void> | undefined
}
