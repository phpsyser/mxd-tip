import type { PickupEvent, PickupSummary } from '../vendor/maple/pickups/types'
export type Loot = PickupSummary & { recent: readonly PickupEvent[] }
export type LootItem = PickupSummary['items'][number]
export type LootEdit = { token: string; item: LootItem }
export const emptyLoot: Loot = { version: 1, initialized: false, mesos: 0, items: [], gaps: [], recent: [] }
