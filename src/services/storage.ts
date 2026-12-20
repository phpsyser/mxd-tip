import { openDB } from 'idb'
import { z } from 'zod'
import { defaults, defaultBuffReminders, type Settings } from '../domain/types'
import { defaultSpeech } from '../domain/buff-audio'
import { parseBarkLink } from './bark'
import { lanTarget } from './lan'

const rect = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), width: z.number().positive().max(1), height: z.number().positive().max(1) })
  .refine(r => r.x + r.width <= 1.001 && r.y + r.height <= 1.001, '选区超出画面')
const item = z.object({ id: z.string(), name: z.string().min(1), image: z.string(), region: rect.optional(), signature: z.array(z.number().int().min(0).max(255)).length(120).optional(), catalog: z.object({ kind: z.enum(['skills', 'items']), id: z.string() }).optional(), threshold: z.number().nonnegative() })
const schema = z.object({
  version: z.literal(1), unit: z.enum(['hour', 'minute']), eta: z.enum(['realtime', 'average']),
  lootEnabled: z.boolean(), vitalsEnabled: z.boolean(), sound: z.boolean(), notifications: z.boolean(), volume: z.number().min(0).max(100),
  mesosEnabled: z.boolean().default(defaults.mesosEnabled),
  chatEnabled: z.boolean().default(defaults.chatEnabled),
  captureFps: z.union([z.literal(4), z.literal(8), z.literal(10), z.literal(20), z.literal(30)]).default(defaults.captureFps),
  speech: z.object({ voice: z.string(), rate: z.number().min(.5).max(2), volume: z.number().min(0).max(100) }).default(defaultSpeech),
  bark: z.object({ enabled: z.boolean(), link: z.string().refine(link => { if (!link) return true; try { parseBarkLink(link); return true } catch { return false } }, 'Bark 链接格式无效') }).refine(bark => !bark.enabled || !!bark.link, '启用 Bark 前请先填写链接').default(defaults.bark),
  lan: z.object({ enabled: z.boolean(), target: lanTarget.nullable() }).refine(lan => !lan.enabled || lan.target !== null, '请先选择局域网接收端').default(defaults.lan),
  alerts: z.object({ lie: z.boolean(), fall: z.boolean(), disconnect: z.boolean(), scroll: z.boolean() }),
  fallMargin: z.number().min(1).max(30),
  regions: z.object({ game: rect.optional(), exp: rect.optional(), hp: rect.optional(), mp: rect.optional(), loot: rect.optional(), minimap: rect.optional(), buffs: rect.optional(), chatCompact: rect.optional(), chatExpanded: rect.optional() }),
  buffs: z.array(item.extend({ threshold: z.number().int().min(1).max(59), enabled: z.boolean().default(true), customAudioEnabled: z.boolean().optional(), customAudioId: z.string().regex(/^[a-f0-9]{64}$/).optional(), missingCustomAudioId: z.string().regex(/^[a-f0-9]{64}$/).optional(), reminders: z.object({ nearing: z.boolean(), missing: z.boolean(), missingDelaySeconds: z.number().int().min(1).max(86400), speech: z.boolean() }).default(defaultBuffReminders), manualTimer: z.object({ enabled: z.boolean(), seconds: z.number().int().min(1).max(86400) }).optional() })), consumables: z.array(item),
})
const db = openDB('fjweb', 1, { upgrade(database) { database.createObjectStore('preferences') } })
export async function readSettings(): Promise<Settings> {
  const saved = await (await db).get('preferences', 'settings')
  return saved === undefined ? structuredClone(defaults) : schema.parse(saved)
}
export async function saveSettings(settings: Settings) {
  await (await db).put('preferences', schema.parse(settings), 'settings')
}
