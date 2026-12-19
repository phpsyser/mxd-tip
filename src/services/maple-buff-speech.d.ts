import type { BuffAudioUpdate, BuffNotice } from '../domain/buff-audio'
import type { BuffItem } from '../domain/types'
import type { BuffPlayback } from './buff-playback'
export function voiceId(voice: SpeechSynthesisVoice): string
export function chineseVoiceKind(voice: SpeechSynthesisVoice): string
export function matchingVoices(voices: SpeechSynthesisVoice[], language: string): SpeechSynthesisVoice[]
export function noticeText(name: string, locale: string, kind?: 'nearing' | 'missing'): string
export class BuffSpeechQueue {
  constructor(current: () => BuffAudioUpdate & { preferences: { speech: { voices: Record<string, string>; volume: number; rate: number } }; locale: string; definitions: Array<BuffItem & { order: number; reminders: BuffItem['reminders'] & { threshold: number } }> }, failed: (reason: string) => void, audit: undefined, now: () => number, playbackChanged: undefined, previewFailed: undefined, player: BuffPlayback)
  enqueue(notices: BuffNotice[]): void
  reconcile(): void
  stop(): void
  cancelItem(id: string, kind?: 'nearing' | 'missing'): void
  preview(name?: string, customAudioId?: string, kind?: 'nearing' | 'missing'): Promise<void>
}
