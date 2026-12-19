import type { Settings } from '../domain/types'
import type { BuffObservation, BuffNotice } from '../domain/buff-audio'
export class MapleBuffs {
  notices: BuffNotice[]
  rawObservations: BuffObservation[]
  inspect(frame: ImageData, settings: Settings, time: number): Promise<BuffObservation[]>
  reset(): void
}
