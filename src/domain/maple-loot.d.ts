import type { LootItem } from './loot'
export type LootGroup = LootItem & { key: string; sellValue: bigint; pricedQuantity: number; unitPrice: number | null; hasCustomPrice: boolean; sources: { index: number; original: LootItem }[] }
export function groupPickupItems(items: readonly (LootItem & { source?: { index: number; original: LootItem } })[], server?: string): LootGroup[]
export function pickupValuation(items: readonly LootItem[], netMesos?: number | null, server?: string): { sales: bigint; pending: number; total: bigint | null }
export function badgeQuantity(quantity: number, unknown?: boolean, spent?: boolean): string
export function pickupAmount(quantity: number, unknown: boolean, locale: string): string
