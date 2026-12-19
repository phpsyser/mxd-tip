export interface SourceFrame {
  readonly id: number
  readonly capturedAt: number
  readonly sourceCapturedAt?: number
  readonly observedAt?: number
  readonly timestampSource?: 'capture' | 'presentation' | 'observed'
}
export interface FrameSourceDiagnostic {
  readonly lastSourceFrameAt: number | null
  readonly sourceFrameId: number | null
  readonly lastVideoFrameAt: number | null
}
export class VideoFrameSource {
  constructor(video: HTMLVideoElement, fallbackDelayMs?: () => number, options?: { now?: () => number; onFrame?: () => void; skipInitialFrame?: boolean; frameFingerprint?: () => number | null })
  read(): SourceFrame | null
  listen(listener: (frame: SourceFrame | null) => void): () => void
  diagnostic(): FrameSourceDiagnostic
  dispose(): void
}
