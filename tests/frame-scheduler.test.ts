// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FrameScheduler } from '../src/vendor/maple/services/frame-scheduler'
import { VideoFrameSource, type SourceFrame } from '../src/vendor/maple/services/video-frame-source'

let video: HTMLVideoElement, source: VideoFrameSource, frames: FrameScheduler
let count: number, callback: VideoFrameRequestCallback
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(1_000_000); count = 1
  video = document.createElement('video')
  Object.defineProperties(video, {
    videoWidth: { value: 1366 }, videoHeight: { value: 768 }, readyState: { value: 4 },
    getVideoPlaybackQuality: { value: () => ({ totalVideoFrames: count }) },
    requestVideoFrameCallback: { value: (next: VideoFrameRequestCallback) => { callback = next; return count } },
    cancelVideoFrameCallback: { value: vi.fn() },
  })
  source = new VideoFrameSource(video, () => 250, { frameFingerprint: () => 1 })
})
afterEach(() => { frames?.stop(); source.dispose(); vi.useRealTimers(); vi.restoreAllMocks() })

describe('原版画面调度：仅处理新帧，不积压', () => {
  it('视频回调停止时，通过真实解码计数读取后台新帧；同一帧不会重复识别', async () => {
    const inspect = vi.fn<(frame: SourceFrame, signal: AbortSignal) => Promise<boolean>>(async () => true)
    frames = new FrameScheduler(source, 250); frames.start(inspect)
    frames.pulse(); await vi.advanceTimersByTimeAsync(500)
    expect(inspect).toHaveBeenCalledTimes(1)
    count++
    await vi.advanceTimersByTimeAsync(250)
    expect(inspect).toHaveBeenCalledTimes(2)
    expect(inspect.mock.calls[1][0]).toMatchObject({ id: 2 })
  })
  it('处理未完成时不积压新帧，结束后只取最新的一帧', async () => {
    let finish!: (value: boolean) => void
    const inspect = vi.fn<(frame: SourceFrame, signal: AbortSignal) => Promise<boolean>>(() => new Promise<boolean>(resolve => { finish = resolve }))
    frames = new FrameScheduler(source, 250); frames.start(inspect); frames.pulse()
    await vi.advanceTimersByTimeAsync(250)
    for (let i = 0; i < 8; i++) { count++; await vi.advanceTimersByTimeAsync(250) }
    expect(inspect).toHaveBeenCalledTimes(1)
    finish(true); await vi.advanceTimersByTimeAsync(250)
    expect(inspect).toHaveBeenCalledTimes(2)
    expect(inspect.mock.calls[1][0]).toMatchObject({ id: 9 })
    finish(true)
  })
  it('冻结 15 秒只报告一次中断，收到真实新帧后恢复', async () => {
    const inspect = vi.fn(async () => true), stalled = vi.fn()
    frames = new FrameScheduler(source, 250, { onStalled: stalled }); frames.start(inspect)
    await vi.advanceTimersByTimeAsync(16_000)
    expect(stalled).toHaveBeenCalledTimes(1)
    expect(stalled.mock.calls[0][0].stallReason).toBe('source-no-progress')
    count++; await vi.advanceTimersByTimeAsync(250)
    expect(frames.health().stalled).toBe(false)
    expect(inspect).toHaveBeenCalledTimes(2)
  })
  it('后台计数与延迟到达的视频回调不会把同一帧重复计数；停止释放回调与定时器', async () => {
    const inspect = vi.fn(async () => true)
    frames = new FrameScheduler(source, 250); frames.start(inspect)
    frames.pulse(); await vi.advanceTimersByTimeAsync(250)
    count++; frames.pulse(); await vi.advanceTimersByTimeAsync(250)
    callback(0, { presentedFrames: count } as VideoFrameCallbackMetadata)
    await vi.advanceTimersByTimeAsync(250)
    expect(inspect).toHaveBeenCalledTimes(2)
    frames.stop(); source.dispose(); count++
    await vi.advanceTimersByTimeAsync(20_000)
    expect(inspect).toHaveBeenCalledTimes(2)
    expect(video.cancelVideoFrameCallback).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })
})
