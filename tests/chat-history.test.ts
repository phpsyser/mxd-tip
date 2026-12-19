import { describe, expect, it } from 'vitest'
import { ChatHistory } from '../src/domain/chat-history'
import type { ChatMessage } from '../src/domain/types'
const row = (order: number, text = `消息 ${order}`): ChatMessage => ({ id: `chat-${order}`, at: order * 1000, order, preset: 'mxdc', type: 'normal', status: 'read', text })
describe('聊天消息与原版历史约定', () => {
  it('异步 OCR 乱序返回仍按源帧排序，补读替换同条消息', () => {
    const history = new ChatHistory()
    history.save(row(3)); history.save(row(1)); history.save(row(2))
    history.save(row(2, '补读完成'))
    expect(history.snapshot().map(item => item.text)).toEqual(['消息 1', '补读完成', '消息 3'])
    history.save(row(1, '消息 1 后续换行'), 'chat-2')
    expect(history.snapshot().map(item => item.id)).toEqual(['chat-1', 'chat-3'])
  })
  it('保留上限 5000 条，晚到的旧消息不会复活', () => {
    const history = new ChatHistory()
    for (let i = 1; i <= 5001; i++) history.save(row(i))
    expect(history.snapshot()).toHaveLength(5000)
    expect(history.isEvicted(row(1))).toBe(true)
    expect(history.save(row(1, '过期补读'))).toBe(false)
    expect(history.snapshot()[0].id).toBe('chat-2')
  })
  it('未确认消息不进入列表，文本限长不截断 Unicode 代理对', () => {
    const history = new ChatHistory()
    history.save({ ...row(1), status: 'reading' }); expect(history.snapshot()).toEqual([])
    history.save(row(1, 'a'.repeat(1023) + '😀'))
    expect(history.snapshot()[0].text).toBe('a'.repeat(1023))
  })
})
