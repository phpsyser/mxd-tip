export type BuffNoticeKind = 'nearing' | 'missing'
export type BuffObservation = {
  id: string; presence: 'unknown' | 'present' | 'missing'; seconds: number | null; upperSeconds: number | null
  capturedAt: number; cycle: number; reason: string; timeReason?: string; timerSource?: 'manual'
  numberHidden?: boolean; held?: boolean; predicted?: boolean; predictionValidUntil?: number
  validUntil?: number; numberValidUntil?: number; numberEvidenceAt?: number; iconEvidenceAt?: number
  endpoint?: [number, number]; estimatedEndAt?: number; box?: [number, number, number, number]
}
export type BuffNotice = { id: string; cycle: number; timerSource?: 'manual'; kind: BuffNoticeKind; name: string; order: number; speech: boolean; visual: boolean; at: number; taskKey?: string }
export type BuffAudioUpdate = { observations: BuffObservation[]; raw: BuffObservation[]; notices: BuffNotice[] }
export type SpeechPreferences = { voice: string; rate: number; volume: number }
export const defaultSpeech: SpeechPreferences = { voice: '', rate: 1.5, volume: 100 }
