import type { VisionClient } from '../src/services/vision-client'

// Validation pages feed screenshots manually. The live app uses FrameScheduler.
export async function sampleSession(client: VisionClient, action: 'start' | 'end', inspect: () => Promise<unknown>) {
  let complete = false
  const result = client.session(action).finally(() => { complete = true })
  const deadline = Date.now() + 20_000
  while (!complete && Date.now() < deadline) {
    await inspect()
    if (!complete) await new Promise(resolve => setTimeout(resolve, 150))
  }
  if (!complete && action === 'start') client.cancelStart()
  return result
}
