import fs from 'node:fs'
import ts from 'typescript'

// Keep the published chat state machine intact; replace only its browser host.
let source = fs.readFileSync('.reference/source/chat/monitor.ts', 'utf8')
function replace(before, after) {
  if (!source.includes(before)) throw new Error(`Chat adapter source changed: ${before}`)
  source = source.replace(before, after)
}
for (const line of [
  "import { EVENT_CAPTURE_FPS } from '@/core/performance-settings'",
  "import { eventFrameImage, subscribeEventFrames } from '@/services/event-frames'",
  "import { releaseCapture, retainCapture, syncCaptureRate } from '@/services/capture-consumers'",
  "import { chatWasEvicted } from './history'",
]) replace(line, '')
replace('  private subscription: ReturnType<typeof subscribeEventFrames>', '')
replace('fps: number = EVENT_CAPTURE_FPS,', '')
replace('private hud?: () => HudLocation | null) {', 'private hud?: () => HudLocation | null, private isEvicted: (row: ChatMessage) => boolean) {')
replace("    this.subscription = subscribeEventFrames(video, frame => {\r\n      const count=this.stats.candidates\r\n      this.sample(Math.round(frame.sourceCapturedAt ?? frame.capturedAt))\r\n      if (this.stats.candidates>count) schedule()\r\n    }, fps)", '')
replace("    retainCapture('chat', fps)\r\n    void syncCaptureRate()", '')
replace("  setCaptureFps(fps: number): void {\r\n    this.subscription.setFps(fps)\r\n    retainCapture('chat', fps)\r\n  }", '')
replace('eventFrameImage(this.video, x, y, w, h, width, height)', 'this.video.canvas')
replace("new URL('./locate.worker.ts', import.meta.url)", "new URL('../vendor/maple/chat/locate.worker.js', import.meta.url)")
replace('!chatWasEvicted(this.preset, previous)', '!this.isEvicted(previous)')
replace("clearInterval(this.timer); this.subscription.dispose(); releaseCapture('chat')", 'clearInterval(this.timer)')
let output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
output = output.replace(/(from\s+['"])([^'"]+)(['"])/g, (all, before, specifier, after) => {
  if (specifier.startsWith('@/')) return `${before}../vendor/maple/${specifier.slice(2)}.js${after}`
  if (specifier.startsWith('./')) return `${before}../vendor/maple/chat/${specifier.slice(2)}.js${after}`
  return all
})
fs.writeFileSync('src/vision/maple-chat-monitor.js', '// Generated from fj.need.run chat/monitor.ts by scripts/vendor-chat.mjs.\n' + output)
console.log('Adapted original ChatMonitor to a Worker frame source.')
