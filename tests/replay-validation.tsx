import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { VisionClient } from '../src/services/vision-client'
import { sampleSession } from './sample-session'
import { defaults, type ChatUpdate, type Reading, type SessionResult, type Settings } from '../src/domain/types'
import { emptyLoot, type Loot } from '../src/domain/loot'

type Sequence = { name: string; fps: Settings['captureFps']; source: string; sourceStartMs: number; frames: Array<{ file: string; offsetMs: number; sha256: string }> }
type FrameResult = Pick<Reading, 'exp' | 'level' | 'mapName' | 'jobName' | 'recognitionIssue' | 'diagnostics' | 'events' | 'lieScore'> & { frame: number; at: number; latenessMs: number; durationMs: number; loot?: Loot }
type Report = { createdAt: string; settings: Pick<Settings, 'captureFps' | 'alerts'>; sequence: Sequence; frames: FrameResult[]; chats: ChatUpdate[]; loot: Loot; session: SessionResult | null }
const assets = import.meta.glob('./fixtures/sequences/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>
const manifests = import.meta.glob('./fixtures/sequences/manifest.json', { eager: true, import: 'default' }) as Record<string, Sequence[]>
const sequences = manifests['./fixtures/sequences/manifest.json'] ?? []
function ReplayValidation() {
  const [running, setRunning] = useState(false), [status, setStatus] = useState('就绪'), [report, setReport] = useState<Report | null>(null)
  const [selected, setSelected] = useState('pickups')
  const [alertsEnabled, setAlertsEnabled] = useState(false)
  const active = useRef<VisionClient | null>(null)
  useEffect(() => () => active.current?.close(), [])
  function stop() { active.current?.close(); active.current = null; setRunning(false); setStatus('已停止') }
  async function run() {
    const sequence = sequences.find(sequence => sequence.name === selected)
    if (!sequence || active.current) return
    const configuration: Settings = { ...defaults, captureFps: sequence.fps, sound: false, alerts: alertsEnabled ? defaults.alerts : { lie: false, fall: false, disconnect: false, scroll: false } }
    const current: Report = { createdAt: new Date().toISOString(), settings: { captureFps: configuration.captureFps, alerts: configuration.alerts }, sequence, frames: [], chats: [], loot: emptyLoot, session: null }
    const client = new VisionClient(setStatus, update => current.chats.push(update))
    active.current = client; setRunning(true); setReport(null); setStatus('正在初始化识别线程…')
    try {
      await client.init()
      const first = await (await fetch(assets[`./fixtures/sequences/${sequence.frames[0].file}`])).blob()
      await sampleSession(client, 'start', async () => client.inspect(await createImageBitmap(first), configuration))
      const start = Date.now()
      for (const [index, frame] of sequence.frames.entries()) {
        if (active.current !== client) return
        const response = await fetch(assets[`./fixtures/sequences/${frame.file}`])
        if (!response.ok) throw new Error(`读取帧失败：${frame.file}`)
        const image = await createImageBitmap(await response.blob())
        const wait = start + frame.offsetMs - Date.now()
        if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait))
        if (active.current !== client) { image.close(); return }
        const began = performance.now(), latenessMs = Date.now() - (start + frame.offsetMs)
        const reading = await client.inspect(image, configuration, start + frame.offsetMs)
        if (active.current !== client) return
        const { exp, level, mapName, jobName, recognitionIssue, loot, diagnostics, events, lieScore } = reading
        current.frames.push({ frame: index, at: frame.offsetMs, latenessMs, durationMs: Math.round(performance.now() - began), exp, level, mapName, jobName, recognitionIssue, loot, diagnostics, events, lieScore })
        if (loot) current.loot = loot
        if (index % 4 === 0) setStatus(`${sequence.name} ${index + 1}/${sequence.frames.length} 帧 · 拾取事件 ${current.loot.recent.length} · 聊天更新 ${current.chats.length}`)
      }
      current.session = await client.session('end', false)
      if (active.current !== client) return
      current.loot = current.session.loot
      setReport(current); setStatus('完成，识别线程已释放')
    } catch (cause) { if (active.current === client) { setReport(current); setStatus(`失败：${cause instanceof Error ? cause.message : String(cause)}`) } }
    finally { client.close(); if (active.current === client) { active.current = null; setRunning(false) } }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }))
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `replay-${report!.sequence.name}.json`; anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <main style={{ fontFamily: 'system-ui', padding: 24 }}><h1>离线录像识别验证</h1><p>使用现有录像的原尺寸 PNG 帧，按所选片段的采样频率回放。仅在本机识别，不操作游戏。</p>{!sequences.length && <p role="alert">尚无录像帧。请先运行 scripts/extract-replay-fixtures.py。</p>}<label>验证片段 <select disabled={running} value={selected} onChange={event => setSelected(event.target.value)}>{sequences.map(sequence => <option key={sequence.name} value={sequence.name}>{sequence.name} · {sequence.fps} FPS · {sequence.frames.length} 帧</option>)}</select></label>{' '}<label><input type="checkbox" checked={alertsEnabled} disabled={running} onChange={event => setAlertsEnabled(event.target.checked)} />启用新增提醒</label>{' '}<button disabled={running || !sequences.length} onClick={() => void run()}>开始回放验证</button>{' '}<button disabled={!running} onClick={stop}>停止</button>{' '}<button disabled={!report || running} onClick={download}>下载回放报告</button><h2 role="status">{status}</h2>{report && <><h3>最终账本</h3><pre>{JSON.stringify(report.loot, null, 2)}</pre><h3>聊天更新</h3><pre>{JSON.stringify(report.chats, null, 2)}</pre></>}</main>
}
const root = createRoot(document.getElementById('root')!)
root.render(<ReplayValidation />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
