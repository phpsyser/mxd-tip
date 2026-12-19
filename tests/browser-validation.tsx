import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { VisionClient } from '../src/services/vision-client'
import { sampleSession } from './sample-session'
import { defaults, type ChatUpdate, type Reading, type Settings } from '../src/domain/types'
import bindings from './fixtures/quickbar-bindings.json'
import { AudioValidation, type AudioCheck } from './audio-validation'

const settings: Settings = { ...defaults, sound: false, alerts: { lie: true, fall: false, disconnect: false, scroll: true }, consumables: [
  { id: 'fixture-red', name: '红药水', image: new URL('./fixtures/red-potion.png', import.meta.url).href, threshold: 10 },
  { id: 'fixture-blue', name: '蓝药水', image: new URL('./fixtures/blue-potion.png', import.meta.url).href, threshold: 10 },
] }
type Sample = Pick<Reading, 'exp' | 'hp' | 'mp' | 'level' | 'mapName' | 'jobName' | 'lieScore' | 'recognitionIssue' | 'diagnostics' | 'regions' | 'consumables' | 'consumableStates'> & { fixture: string; frame: number; roundTripMs: number }
const fixtures = [
  { name: 'game.png', url: new URL('./fixtures/game.png', import.meta.url).href },
  { name: 'lie-scene.png', url: new URL('./fixtures/lie-scene.png', import.meta.url).href },
]

function Validation() {
  const [status, setStatus] = useState('就绪'), [running, setRunning] = useState(false)
  const [rows, setRows] = useState<Sample[]>([])
  const [longRun, setLongRun] = useState(false), [checks, setChecks] = useState<Array<{ name: string; passed: boolean }>>([])
  const [manualBinding, setManualBinding] = useState(true)
  const [chatUpdates, setChatUpdates] = useState<ChatUpdate[]>([])
  const [audioChecks, setAudioChecks] = useState<AudioCheck[]>([])
  const frameCount = longRun ? 512 : 128
  const active = useRef<VisionClient | null>(null)
  useEffect(() => () => { active.current?.close(); active.current = null }, [])
  function stop() {
    active.current?.close(); active.current = null
    setRunning(false); setStatus('已停止，识别线程已释放')
  }
  async function run() {
    if (active.current) return
    const client = new VisionClient(text => { if (active.current === client) setStatus(text) }, update => { if (active.current === client) setChatUpdates(previous => [...previous, update].slice(-1000)) })
    active.current = client; setRunning(true); setRows([]); setChecks([]); setChatUpdates([])
    const samples: Sample[] = []
    const configuration: Settings = manualBinding ? { ...settings, consumables: settings.consumables.map((item, index) => ({ ...item, ...[bindings.red, bindings.blue][index] })) } : settings
    try {
      setStatus('初始化原版模型')
      await client.init()
      for (const { name: fixture, url } of fixtures) {
        if (active.current !== client) return
        await client.reset()
        const response = await fetch(url)
        if (!response.ok) throw new Error(`截图读取失败：${fixture}`)
        const blob = await response.blob()
        for (let frame = 1; frame <= frameCount; frame++) {
          if (active.current !== client) return
          setStatus(`${fixture}：第 ${frame}/${frameCount} 帧`)
          const started = performance.now()
          const reading = await client.inspect(await createImageBitmap(blob), configuration)
          if (active.current !== client) return
          const { exp, hp, mp, level, mapName, jobName, lieScore, recognitionIssue, diagnostics, regions, consumables, consumableStates } = reading
          samples.push({ fixture, frame, roundTripMs: Math.round(performance.now() - started), exp, hp, mp, level, mapName, jobName, lieScore, recognitionIssue, diagnostics, regions, consumables, consumableStates })
          setRows([...samples])
          await new Promise(resolve => setTimeout(resolve, 250))
        }
      }
      if (active.current !== client) return
      setStatus('验证开始、暂停、恢复、结束与重置')
      const blob = await (await fetch(fixtures[0].url)).blob()
      const inspect = async (next = configuration) => client.inspect(await createImageBitmap(blob), next)
      const results: Array<{ name: string; passed: boolean }> = []
      if (manualBinding) {
        const game = samples.filter(sample => sample.fixture === 'game.png').at(-1)
        results.push({ name: '手动绑定确认红药水 207、蓝药水 3059', passed: game?.consumables['fixture-red'] === 207 && game?.consumables['fixture-blue'] === 3059 && Object.values(game.consumableStates).every(state => state === 'confirmed') })
        const changed = samples.at(-1)
        results.push({ name: '中央测谎弹窗不影响快捷栏数量', passed: changed?.consumables['fixture-red'] === 207 && changed?.consumables['fixture-blue'] === 3059 })
        const rebound = await inspect({ ...configuration, consumables: configuration.consumables.map(item => ({ ...item, signature: Array<number>(120).fill(0) })) })
        results.push({ name: '绑定身份变化后清除旧数量', passed: Object.values(rebound.consumables).every(value => value === null) })
      }
      const start = await sampleSession(client, 'start', inspect)
      results.push({ name: '开始时确认截图经验并创建独立会话', passed: start.statistics?.view.average.point?.absolute === 448303 && start.statistics.gained === 0 })
      await inspect()
      const pause = await client.session('pause')
      const pausedReading = await inspect()
      results.push({ name: '暂停后时长不再累加', passed: pausedReading.statistics?.elapsed === pause.statistics?.elapsed })
      await client.session('start'); await inspect()
      const interrupted = await client.interrupt()
      const interruptedAgain = await client.interrupt()
      results.push({ name: '共享中断冻结时长，重复中断不重复累计', passed: interrupted.statistics !== null && interrupted.statistics.elapsed === interruptedAgain.statistics?.elapsed })
      const resumedFrame = await inspect()
      results.push({ name: '恢复画面后会话继续保留', passed: resumedFrame.statistics !== null && resumedFrame.statistics.elapsed >= (interrupted.statistics?.elapsed ?? 0) })
      await client.setConsumed('fixture-red', 11)
      const edited = await inspect()
      results.push({ name: '手动修正消耗后识别保留修正结果与余量', passed: edited.consumption.find(row => row.id === 'fixture-red')?.consumed === 11 && edited.consumables['fixture-red'] === 207 })
      let rejected = false
      try { await client.setConsumed('fixture-red', -1) } catch { rejected = true }
      const afterInvalid = await inspect()
      results.push({ name: '无效消耗修正被拒绝且不破坏会话', passed: rejected && afterInvalid.statistics !== null && afterInvalid.consumption.find(row => row.id === 'fixture-red')?.consumed === 11 })
      const end = await sampleSession(client, 'end', inspect)
      results.push({ name: '恢复与结束保留统计结果', passed: end.statistics !== null && end.statistics.elapsed >= (pause.statistics?.elapsed ?? 0) })
      const disabled = await inspect({ ...configuration, vitalsEnabled: false })
      results.push({ name: '关闭 HP / MP 不输出旧数值', passed: disabled.hp === null && disabled.mp === null })
      await client.reset()
      const resetReading = await inspect()
      results.push({ name: '重置后不残留旧会话与消耗账本', passed: resetReading.statistics === null && resetReading.consumption.length === 0 })
      setChecks(results)
      setStatus('完成，识别线程已释放')
    } catch (error) {
      if (active.current === client) setStatus(`失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      client.close()
      if (active.current === client) { active.current = null; setRunning(false) }
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ createdAt: new Date().toISOString(), manualBinding, checks, audioChecks, chatUpdates, samples: rows }, null, 2)], { type: 'application/json' }))
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = rows.length ? 'recognition-validation.json' : 'audio-validation.json'; anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <main style={{ fontFamily: 'system-ui', padding: 24 }}><h1>离线识别验证</h1><p>只读取两张项目内截图，每张 {frameCount} 帧。显示最新一帧，报告仅保存数字和状态。</p><p>游戏截图预期：Lv.45 · EXP 448303 / 95.70% · HP 972/1380 · MP 2945/2945。快捷栏：红药水 207、蓝药水 3059。</p><p><label><input type="checkbox" checked={manualBinding} disabled={running} onChange={event => setManualBinding(event.target.checked)} />快捷栏手动绑定验证</label></p><p><label><input type="checkbox" checked={longRun} disabled={running} onChange={event => setLongRun(event.target.checked)} />持续运行验证（1024 帧）</label></p><button disabled={running} onClick={() => void run()}>开始验证</button>{' '}<button disabled={!running} onClick={stop}>停止验证</button>{' '}<button disabled={running || !rows.length && !audioChecks.length} onClick={download}>下载报告</button><h2 role="status">{status}</h2><p>已采样 {rows.length} 帧</p>{checks.map(check => <p key={check.name}>{check.passed ? '通过' : '失败'}：{check.name}</p>)}<AudioValidation onChecks={setAudioChecks} /><pre>{JSON.stringify(rows.at(-1) ?? {}, null, 2)}</pre></main>
}
const root = createRoot(document.getElementById('root')!)
root.render(<Validation />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
