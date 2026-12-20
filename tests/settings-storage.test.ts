import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaults } from '../src/domain/types'
import { readSettings, saveSettings } from '../src/services/storage'

const db = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn().mockResolvedValue(undefined) }))
vi.mock('idb', () => ({ openDB: async () => db }))
beforeEach(() => { db.get.mockReset(); db.put.mockClear() })

describe('提醒配置持久化', () => {
  it('旧存档增加关闭的 Bark 配置，保留用户音量与通知偏好', async () => {
    const legacy: Partial<typeof defaults> = { ...defaults, volume: 70, notifications: false }; delete legacy.bark; delete legacy.lan
    db.get.mockResolvedValue(legacy)
    const saved = await readSettings()
    expect(saved.lan).toEqual({ enabled: false, target: null })
    expect(saved.bark).toEqual({ enabled: false, link: '' }); expect(saved.volume).toBe(70); expect(saved.notifications).toBe(false)
  })
  it('Bark 保存和读取保留配置；不允许启用空链接或非法链接', async () => {
    const next = { ...defaults, bark: { enabled: true, link: 'https://bark.example.test/test-device-key' } }
    await saveSettings(next); expect(db.put).toHaveBeenCalledWith('preferences', next, 'settings')
    db.get.mockResolvedValue(next); expect((await readSettings()).bark).toEqual(next.bark)
    await expect(saveSettings({ ...defaults, bark: { enabled: true, link: '' } })).rejects.toThrow('请先填写链接')
    await expect(saveSettings({ ...defaults, bark: { enabled: true, link: 'not-a-link' } })).rejects.toThrow('链接格式无效')
    expect(db.put).toHaveBeenCalledOnce()
  })
})
