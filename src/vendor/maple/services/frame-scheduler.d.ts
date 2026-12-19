import type { FrameSourceDiagnostic, SourceFrame, VideoFrameSource } from './video-frame-source'
export type FrameStallReason = 'source-no-progress' | 'processing-no-progress'
export interface FrameSchedulerHealth extends FrameSourceDiagnostic {
  readonly running: boolean
  readonly processing: boolean
  readonly stalled: boolean
  readonly stallReason: FrameStallReason | null
  readonly stallTimeoutMs: number
  readonly startedAt: number | null
  readonly lastSuccessfulAt: number | null
}
export function frameStallTimeoutMs(captureIntervalMs: number, processingIntervalMs: number, minimum?: number): number
export class FrameScheduler {
  constructor(source: VideoFrameSource, intervalMs?: number, options?: { stallTimeoutMs?: number; captureIntervalMs?: () => number; now?: () => number; onStalled?: (health: FrameSchedulerHealth) => void; requestFrameRefresh?: (signal: AbortSignal) => Promise<unknown> })
  setInterval(intervalMs: number): void
  start(processFrame: (frame: SourceFrame, signal: AbortSignal) => Promise<boolean>): void
  pulse(force?: boolean): boolean
  health(at?: number): FrameSchedulerHealth
  stop(): void
  waitForIdle(): Promise<void>
}
