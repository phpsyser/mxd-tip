// @refresh reset
import { useCallback, useEffect, useRef, useState } from 'react'
import type { AlertEvent, ChatMessage, ChatStage, Consumption, Reading, Settings, SessionStatistics } from '../domain/types'
import { emptyLoot, type Loot } from '../domain/loot'
import { ChatHistory } from '../domain/chat-history'
import type { Journey } from '../domain/journey'
import { VisionClient } from '../services/vision-client'
import { NotificationDelivery } from '../services/notifications'
import { unlockAudio } from '../services/audio-context'
import { BuffAudio } from '../services/buff-audio'
import { releaseAudioCache } from '../services/custom-audio'
import type { BuffNoticeKind } from '../domain/buff-audio'
import { FrameScheduler } from '../vendor/maple/services/frame-scheduler'
import { VideoFrameSource } from '../vendor/maple/services/video-frame-source'

export function useMonitor(settings: Settings) {
  const [state, setState] = useState<'idle' | 'loading' | 'connected' | 'error'>('idle')
  const [progress, setProgress] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [reading, setReading] = useState<Reading | null>(null)
  const [recording, setRecording] = useState<'idle' | 'recording' | 'paused' | 'ended'>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [events, setEvents] = useState<AlertEvent[]>([])
  const [chatHistory] = useState(() => new ChatHistory())
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]), [chatStage, setChatStage] = useState<ChatStage>('waiting')
  const [loot, setLoot] = useState<Loot>(emptyLoot)
  const [consumption, setConsumption] = useState<Consumption[]>([])
  const [controlling, setControlling] = useState(false)
  const controlTask = useRef<Promise<void> | null>(null), disconnectTask = useRef<Promise<void> | null>(null)
  const connecting = useRef(false)
  const [lastFrame, setLastFrame] = useState(0)
  const client = useRef<VisionClient | null>(null), video = useRef<HTMLVideoElement | null>(null)
  const stream = useRef<MediaStream | null>(null), generation = useRef(0)
  const scheduler = useRef<FrameScheduler | null>(null), frameSource = useRef<VideoFrameSource | null>(null)
  const settingsRef = useRef(settings), recordingRef = useRef(recording), elapsedRef = useRef(0), lastTick = useRef(0)
  const [statistics, setStatistics] = useState<SessionStatistics | null>(null)
  const [journey, setJourney] = useState<Journey | null>(null)
  const [captureInterrupted, setCaptureInterrupted] = useState(false), interruptedRef = useRef(false)
  const buffAudio = useRef<BuffAudio | null>(null)
  const notifications = useRef<NotificationDelivery | null>(null)
  useEffect(() => { settingsRef.current = settings; notifications.current?.reconcile(); buffAudio.current?.queue.reconcile() }, [settings])
  useEffect(() => {
    const audio = new BuffAudio(() => settingsRef.current, reason => setError(`BUFF 语音：${reason}`))
    const delivery = new NotificationDelivery(() => settingsRef.current, setError, busy => audio.setSuspended(busy))
    buffAudio.current = audio
    notifications.current = delivery
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.getVoices()
    return () => { delivery.stop(); audio.stop(); notifications.current = null; buffAudio.current = null; releaseAudioCache() }
  }, [])
  useEffect(() => {
    scheduler.current?.setInterval(1000 / settings.captureFps)
    const track = stream.current?.getVideoTracks()[0]
    if (track) void track.applyConstraints({ frameRate: { ideal: settings.captureFps, max: settings.captureFps } }).catch(cause => setError(`共享帧率调整失败：${cause.message}`))
  }, [settings.captureFps])
  const stop = useCallback(() => {
    generation.current++
    scheduler.current?.stop(); scheduler.current = null
    frameSource.current?.dispose(); frameSource.current = null
    client.current?.close(); client.current = null
    stream.current?.getTracks().forEach(track => { track.onended = null; track.onmute = null; track.stop() }); stream.current = null
    if (video.current) { video.current.pause(); video.current.srcObject = null; video.current = null }
    if (recordingRef.current === 'recording' || recordingRef.current === 'paused') { setRecording('ended'); recordingRef.current = 'ended' }
    setState('idle'); setReading(null); setLastFrame(0)
    interruptedRef.current = false; setCaptureInterrupted(false)
    setChatStage('waiting')
    notifications.current?.stop(); buffAudio.current?.stop(); releaseAudioCache()
  }, [])
  useEffect(() => () => stop(), [stop])
  useEffect(() => {
    if (recording !== 'recording' || captureInterrupted) return
    const interval = setInterval(() => {
      const now = Date.now()
      if (recordingRef.current === 'recording' && !interruptedRef.current) { elapsedRef.current += now - lastTick.current; setElapsed(elapsedRef.current) }
      lastTick.current = now
    }, 1000)
    return () => clearInterval(interval)
  }, [recording, captureInterrupted])
  async function connect() {
    if (connecting.current) return
    setError(null)
    if (!window.isSecureContext || !navigator.mediaDevices?.getDisplayMedia) { setError('窗口共享需要 HTTPS，以及支持屏幕共享的桌面版 Chrome 或 Edge。'); return }
    connecting.current = true
    const requestedAt = generation.current
    if (settingsRef.current.sound) void unlockAudio().catch(cause => { if (requestedAt === generation.current) setError(`声音启用失败：${cause.message}`) })
    let selected: MediaStream
    try { selected = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: settingsRef.current.captureFps, max: settingsRef.current.captureFps }, displaySurface: 'window' }, audio: false }) }
    catch (cause) { connecting.current = false; if (!(cause instanceof DOMException && cause.name === 'NotAllowedError')) setError(cause instanceof Error ? cause.message : String(cause)); return }
    if (requestedAt !== generation.current) { selected.getTracks().forEach(track => track.stop()); connecting.current = false; return }
    await disconnect()
    const current = ++generation.current
    stream.current = selected; setState('loading'); setProgress('正在读取游戏画面…')
    const track = selected.getVideoTracks()[0]
    track.onended = () => {
      if (current !== generation.current) return
      setError('窗口共享已结束。重新选择窗口即可继续使用。')
      void disconnect()
    }
    try {
      if (current !== generation.current) return
      if (track.readyState === 'ended') throw new Error('窗口共享已结束，请重新选择窗口')
      const player = document.createElement('video'); player.muted = true; player.playsInline = true; player.srcObject = selected; video.current = player
      await player.play()
      if (current !== generation.current) return
      const worker = new VisionClient(text => { if (current === generation.current) setProgress(text) }, update => {
        if (current !== generation.current) return
        if (update.stage) setChatStage(update.stage)
        if (update.row && chatHistory.save(update.row, update.replaceId)) setChatMessages(chatHistory.snapshot())
      }, next => { if (current === generation.current) setJourney(next) }); client.current = worker
      let captureEpoch = 0
      const interrupt = () => {
        if (current !== generation.current || interruptedRef.current) return
        captureEpoch++
        interruptedRef.current = true; setCaptureInterrupted(true)
        buffAudio.current?.stop()
        void worker.interrupt().then(result => {
          if (current !== generation.current) return
          if (result.statistics) { setStatistics(result.statistics); elapsedRef.current = result.statistics.elapsed; setElapsed(result.statistics.elapsed) }
        }).catch(cause => { if (current === generation.current) setError(cause.message) })
      }
      track.onmute = interrupt
      await worker.init()
      if (current !== generation.current) return
      setState('connected'); setProgress('')
      const source = new VideoFrameSource(player, () => 1000 / settingsRef.current.captureFps)
      frameSource.current = source
      const frames = new FrameScheduler(source, 1000 / settingsRef.current.captureFps, {
        captureIntervalMs: () => 1000 / settingsRef.current.captureFps,
        onStalled: interrupt,
      })
      scheduler.current = frames
      frames.start(async (frame, signal) => {
        if (current !== generation.current || disconnectTask.current || track.muted) return false
        const epoch = captureEpoch
        try {
          if (player.readyState < 2 || player.videoWidth === 0) throw new Error('游戏画面暂不可用，请恢复游戏窗口')
          const bitmap = await createImageBitmap(player)
          if (signal.aborted || current !== generation.current || disconnectTask.current) { bitmap.close(); return false }
          const result = await worker.inspect(bitmap, settingsRef.current, frame.capturedAt)
          if (signal.aborted || current !== generation.current || epoch !== captureEpoch) return false
          if (interruptedRef.current && !track.muted) { interruptedRef.current = false; setCaptureInterrupted(false); lastTick.current = Date.now() }
          setReading(result); setLastFrame(Date.now())
          notifications.current?.audio.checkPlayback()
          if (result.buffAudio) buffAudio.current?.update(result.buffAudio)
          if (result.statistics) { setStatistics(result.statistics); elapsedRef.current = result.statistics.elapsed; setElapsed(result.statistics.elapsed) }
          if (recordingRef.current === 'recording') { if (result.loot) setLoot(result.loot); setConsumption(result.consumption) }
          const received = result.events.filter(event => !(event.kind in settingsRef.current.alerts) || settingsRef.current.alerts[event.kind as keyof Settings['alerts']]).map(event => ({ ...event, id: crypto.randomUUID(), time: Date.now() }))
          if (received.length) {
            setEvents(previous => [...received, ...previous].slice(0, 200))
            received.forEach(event => notifications.current?.send(event))
          }
          return true
        } catch (cause) {
          if (signal.aborted || current !== generation.current) return false
          stop(); setState('error'); setError(cause instanceof Error ? cause.message : String(cause))
          return false
        }
      })
    } catch (cause) {
      if (current !== generation.current) return
      stop(); setState('error'); setError(cause instanceof Error ? cause.message : String(cause))
    } finally { connecting.current = false }
  }
  function control(action: 'start' | 'pause' | 'end'): Promise<void> {
    if (controlTask.current) return controlTask.current
    const worker = client.current
    if (!worker) return Promise.resolve()
    setControlling(true)
    const current = generation.current
    const task = worker.session(action).then(next => {
      if (current !== generation.current) return
      setLoot(next.loot); setConsumption(next.consumption)
      setStatistics(next.statistics); elapsedRef.current = next.statistics?.elapsed ?? 0; setElapsed(elapsedRef.current)
      lastTick.current = Date.now()
      recordingRef.current = action === 'start' ? 'recording' : action === 'pause' ? 'paused' : 'ended'
      setRecording(recordingRef.current)
    }).catch(cause => { if (current === generation.current) setError((cause as Error).message) }).finally(() => {
      if (controlTask.current === task) { controlTask.current = null; setControlling(false) }
    })
    controlTask.current = task
    return task
  }
  const start = () => disconnectTask.current ?? control('start'), pause = () => disconnectTask.current ?? control('pause'), end = () => disconnectTask.current ?? control('end')
  function disconnect(): Promise<void> {
    if (disconnectTask.current) return disconnectTask.current
    const current = generation.current
    const task = (async () => {
      scheduler.current?.stop()
      await controlTask.current
      if (current !== generation.current) return
      if (recordingRef.current === 'recording' || recordingRef.current === 'paused') await control('end')
      if (current === generation.current) stop()
    })().finally(() => { if (disconnectTask.current === task) disconnectTask.current = null })
    disconnectTask.current = task
    return task
  }
  function snapshot(full = false) {
    const player = video.current
    if (!player || !player.videoWidth) throw new Error('请先选择游戏窗口')
    const region = full ? null : settingsRef.current.regions.game
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(player.videoWidth * (region?.width ?? 1)); canvas.height = Math.round(player.videoHeight * (region?.height ?? 1))
    canvas.getContext('2d')!.drawImage(player, (region?.x ?? 0) * player.videoWidth, (region?.y ?? 0) * player.videoHeight, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  }
  async function calibrate() {
    if (!client.current || !video.current) throw new Error('请先选择游戏窗口')
    return client.current.calibrate(await createImageBitmap(video.current), settingsRef.current)
  }
  async function setConsumed(itemId: string, consumed: number) {
    const worker = client.current, current = generation.current
    if (!worker || disconnectTask.current) throw new Error('请先连接游戏窗口')
    const result = await worker.setConsumed(itemId, consumed)
    if (current === generation.current) setConsumption(result.consumption)
  }
  const setLootPrice = useCallback(async (groupKey: string, price: number | null) => {
    const worker = client.current, current = generation.current
    if (!worker || disconnectTask.current) throw new Error('请先连接游戏窗口')
    const next = await worker.setLootPrice(groupKey, price)
    if (current === generation.current) setLoot(next)
  }, [])
  const beginLootEdit = useCallback(async (sequence: number) => {
    const worker = client.current, current = generation.current
    if (!worker || disconnectTask.current) throw new Error('请先连接游戏窗口')
    const edit = await worker.beginLootEdit(sequence)
    return { ...edit, commit: async (quantity: number) => {
      if (current !== generation.current) throw new Error('窗口共享已结束')
      const next = await worker.commitLootEdit(edit.token, quantity)
      if (current === generation.current) setLoot(next)
    }, cancel: async () => { if (current === generation.current && !disconnectTask.current) await worker.cancelLootEdit(edit.token) } }
  }, [])
  async function previewBuff(itemId: string, kind: BuffNoticeKind) {
    if (notifications.current?.audio.busy) throw new Error('正在播报异常提醒，请稍后试听 BUFF')
    await unlockAudio()
    if (notifications.current?.audio.busy) throw new Error('正在播报异常提醒，请稍后试听 BUFF')
    const item = settingsRef.current.buffs.find(item => item.id === itemId)
    if (!item) throw new Error('该 BUFF 已移除')
    const audioId = item.customAudioEnabled ? (kind === 'missing' ? item.missingCustomAudioId : item.customAudioId) ?? '' : undefined
    await buffAudio.current?.queue.preview(item.name, audioId, kind)
  }
  async function testSound() {
    if (!settingsRef.current.volume) throw new Error('请先调高提醒音量')
    await unlockAudio()
    notifications.current?.audio.enqueue({ id: 'test', kind: 'lie', message: '提醒声音测试', time: Date.now() }, true)
  }
  return { state, progress, error, setError, reading, recording, controlling, elapsed, events, setEvents, loot, setLootPrice, beginLootEdit, consumption, setConsumed, previewBuff, chatMessages, chatStage, lastFrame, statistics, journey, captureInterrupted, connect, stop: disconnect, start, pause, end, snapshot, calibrate, testSound }
}
export type Monitor = ReturnType<typeof useMonitor>
