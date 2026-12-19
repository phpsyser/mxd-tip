import { describe, expect, it } from 'vitest'
import { Episode, LieEpisode } from '../src/domain/episode'
import { isDisconnect } from '../src/domain/parsers'
import { backgroundChanged, findDots, type Pixels } from '../src/vision/pixels'

describe('提醒确认与去重', () => {
  it('未知观测打断确认，持续异常只触发一次，连续恢复后可重触发', () => {
    const episode = new Episode()
    const states = [true, null, true, true, true, false, true, false, false, true, true]
    expect(states.flatMap((state, index) => episode.update(state, index * 250) ? [index] : [])).toEqual([3, 10])
  })
  it('超过 2.5 秒的采样间隔不能构成连续两帧', () => {
    const episode = new Episode()
    expect(episode.update(true, 1000)).toBe(false)
    expect(episode.update(true, 5000)).toBe(false)
    expect(episode.update(true, 5250)).toBe(true)
  })
  it('测谎持续出现时不重复，消失五秒后是新事件', () => {
    const episode = new LieEpisode()
    expect(episode.update(true, 0)).toBe(true)
    expect(episode.update(true, 4000)).toBe(false)
    expect(episode.update(false, 7000)).toBe(false)
    expect(episode.update(true, 9000)).toBe(true)
  })
  it.each(['与服务器连接发生错误，请重试', '网络连接已经断开', '已与服务器断开了连接', '网络异常，请重新登录'])('识别完整连接失败短语：%s', text => expect(isDisconnect(text)).toBe(true))
  it.each(['服务器连接中', '网络', '拍卖行与服务器连接发生错误', '聊天 服务器连接中断', '交易 网络连接断开'])('不把普通提示当成掉线：%s', text => expect(isDisconnect(text)).toBe(false))
})

function minimap(dots: Array<[number, number]>): Pixels {
  const width = 100, height = 80, data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i += 4) data.set([93, 126, 102, 255], i)
  for (const [cx, cy] of dots) for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 3; x <= cx + 3; x++) {
    if ((x - cx) ** 2 + (y - cy) ** 2 <= 9) data.set([255, 255, 75, 255], (y * width + x) * 4)
  }
  return { width, height, data }
}
describe('掉台观测', () => {
  it('只接受符合尺寸的黄点，保留多个点的歧义', () => {
    expect(findDots(minimap([]))).toHaveLength(0)
    expect(findDots(minimap([[30, 20]]))[0]).toMatchObject({ cx: 30, cy: 20 })
    expect(findDots(minimap([[30, 20], [60, 50]]))).toHaveLength(2)
  })
  it('黄点移动不会使地图失效，大面积地图变化会失效', () => {
    const first = minimap([[30, 20]]), next = minimap([[30, 30]])
    expect(backgroundChanged(first, next)).toBe(false)
    const changed = { ...next, data: next.data.map(value => 255 - value) }
    expect(backgroundChanged(first, changed)).toBe(true)
  })
})
