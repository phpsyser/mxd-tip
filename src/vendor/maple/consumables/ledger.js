// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { debugEvent } from '../services/debug-capture.js';
export const barLayouts = ['keyboard', 'keyboard12', 'controller'];
export const isCatalogId = (id) => typeof id === 'string' && /^\d{1,12}$/.test(id);
export const validWatchId = (id) => isCatalogId(id) || typeof id === 'string' && /^local-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
export const watchCatalogId = (item) => item.catalogId ?? (isCatalogId(item.id) ? item.id : undefined);
const integer = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
export function validPrices(value) {
    const p = value;
    return !!p && integer(p.at) && (p.sellPrice === null || integer(p.sellPrice))
        && Array.isArray(p.offers) && p.offers.length <= 256 && p.offers.every(q => q && typeof q.merchant === 'string'
        && typeof q.merchantId === 'string' && integer(q.amount) && q.kind === 'npc-buy' && q.currency === 'mesos' && q.unit === 1);
}
export function validConsumption(value) {
    const s = value;
    return !!s && Array.isArray(s.items) && s.items.every(item => item && validWatchId(item.id)
        && typeof item.name === 'string' && (item.current === null || integer(item.current)) && integer(item.consumed)
        && (item.firstUsedAt === undefined || Number.isFinite(item.firstUsedAt) && item.firstUsedAt >= 0)
        && (item.catalogId === undefined || isCatalogId(item.catalogId))
        && (item.iconKey === undefined || typeof item.iconKey === 'string' && item.iconKey.length <= 200)
        && (item.prices === null || validPrices(item.prices))) && integer(s.totalGaps) && Array.isArray(s.gaps)
        && s.gaps.length <= 128 && s.gaps.every(g => g && integer(g.at) && typeof g.itemId === 'string' && typeof g.reason === 'string');
}
// A still-visible counter may briefly lose its rightmost glyph on multiple frames.
export function shortenedCounter(previous, candidate) {
    return previous !== undefined && candidate !== null && previous !== candidate &&
        String(previous).length >= 3 && String(previous).startsWith(String(candidate));
}
export class ConsumptionLedger {
    summary = { items: [], gaps: [], totalGaps: 0 };
    baselines = new Map();
    get snapshot() { return this.summary.items.length ? this.summary : undefined; }
    reset() { this.baselines.clear(); this.summary = { items: [], gaps: [], totalGaps: 0 }; }
    observe(item, value, at = Date.now()) {
        if (!integer(value))
            return 0;
        const previous = this.baselines.get(item.id);
        if (shortenedCounter(previous, value))
            return 0;
        const row = this.summary.items.find(r => r.id === item.id);
        if (previous === value && row && (row.prices || !item.prices) && row.iconKey === item.iconKey && row.catalogId === item.catalogId)
            return 0;
        const used = Math.max(0, (previous ?? value) - value);
        const next = { id: item.id, name: item.name, current: value,
            ...(item.iconKey && { iconKey: item.iconKey }), ...(item.catalogId && { catalogId: item.catalogId }),
            firstUsedAt: row?.firstUsedAt ?? (used ? at : undefined),
            consumed: (row?.consumed ?? 0) + used,
            prices: row?.prices ?? (item.prices ? { ...item.prices, offers: item.prices.offers.map(q => ({ ...q })) } : null) };
        this.baselines.set(item.id, value);
        this.summary = { ...this.summary, items: row ? this.summary.items.map(r => r.id === item.id ? next : r) : [...this.summary.items, next] };
        return used;
    }
    setConsumed(item, consumed, at = Date.now()) {
        if (!integer(consumed))
            return false;
        const row = this.summary.items.find(r => r.id === item.id);
        if (row && row.consumed === consumed)
            return false;
        if (!row && consumed === 0)
            return false;
        const next = row
            ? {
                ...row,
                consumed,
                ...(consumed === 0 ? { firstUsedAt: undefined } : row.firstUsedAt === undefined ? { firstUsedAt: at } : {}),
            }
            : {
                id: item.id,
                name: item.name,
                current: null,
                consumed,
                ...(item.iconKey && { iconKey: item.iconKey }),
                ...(item.catalogId && { catalogId: item.catalogId }),
                firstUsedAt: at,
                prices: item.prices ? { ...item.prices, offers: item.prices.offers.map(q => ({ ...q })) } : null,
            };
        this.summary = { ...this.summary, items: row ? this.summary.items.map(r => r.id === item.id ? next : r) : [...this.summary.items, next] };
        return true;
    }
    gap(at, reason, itemId) {
        for (const id of itemId ? [itemId] : [...this.baselines.keys()]) {
            if (!this.baselines.delete(id))
                continue;
            const gap = { at: Math.round(at), itemId: id, reason };
            debugEvent('consumables', 'gap', gap, 'issue', id + ':' + reason, undefined, at);
        }
    }
}
// Each callback represents one fresh source frame. Duplicate shortcuts are compared before voting.
export class QuantityConfirmation {
    previous = null;
    at = -Infinity;
    read(at, quantities) {
        if (at <= this.at)
            return null;
        this.at = at;
        const value = quantities[0] ?? null;
        const agreed = value !== null && quantities.every(q => q === value) ? value : null;
        const result = agreed === this.previous ? agreed : null;
        this.previous = agreed;
        return result;
    }
}
