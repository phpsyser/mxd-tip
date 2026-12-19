import { alertNames, type AlertEvent, type Settings } from '../domain/types'
import { assetUrl } from './assets'

let audio: AudioContext | undefined
export function audioContext() { return audio ??= new AudioContext() }
export async function unlockAudio() {
  await audioContext().resume()
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.resume()
}
export function notify(event: AlertEvent, settings: Settings) {
  if (event.kind !== 'buff' && event.sound !== false && settings.sound && audio?.state === 'running') {
    for (let i = 0; i < 3; i++) {
      const tone = audio.createOscillator(), gain = audio.createGain()
      tone.type = 'sine'
      tone.frequency.value = event.kind === 'lie' ? 880 : 660
      const start = audio.currentTime + i * .28
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(settings.volume / 100 * .2, start + .02)
      gain.gain.exponentialRampToValueAtTime(.001, start + .21)
      tone.connect(gain).connect(audio.destination)
      tone.start(start); tone.stop(start + .22)
      tone.onended = () => { tone.disconnect(); gain.disconnect() }
    }
  }
  if (settings.notifications && Notification.permission === 'granted') {
    new Notification(alertNames[event.kind], { body: event.message, icon: assetUrl('/images/maple-leaf.png'), tag: event.kind })
  }
}
