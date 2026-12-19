let audio: AudioContext | undefined

export function audioContext() { return audio ??= new AudioContext() }

export async function unlockAudio() {
  const resumed = audioContext().resume()
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.resume()
  await resumed
}
