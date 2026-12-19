export type JourneyPoint = {
  activeDurationMs: number; capturedAt: number; expGained: number; level: number
  expAbsolute: number; expRatio: number; mapName: string | null; approximate: boolean
  continuity: 'baseline' | 'contiguous' | 'discontinuous' | 'rebaseline'; anchor: boolean
}
export type JourneyEvent = {
  type: 'level-up' | 'map-change' | 'pause' | 'resume' | 'capture-interrupted' | 'capture-restored' | 'rebaseline'
  activeDurationMs: number; capturedAt: number; fromLevel?: number; toLevel?: number; previousMapName?: string; mapName?: string
}
export type Journey = { sessionId: string; version: number; startedAt: number; updatedAt: number; bucketSizeMs: number; points: JourneyPoint[]; events: JourneyEvent[]; pendingExpSince?: number }
export type JourneyRate = { source: JourneyPoint; value: number | null; approximate: boolean }
