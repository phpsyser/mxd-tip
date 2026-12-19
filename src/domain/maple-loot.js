// Published fj.need.run grouping, quantity labels and bigint valuation.
import { pickupGroupKey, repairedCatalogIds } from '../vendor/maple/pickups/summary.js';
export function badgeQuantity(quantity, unknown = false, spent = false) {
    if (!quantity)
        return unknown ? '?' : '';
    const n = quantity > 1000 ? Math.floor(quantity / 100) / 10 + 'k' : String(quantity);
    return (spent && quantity > 0 ? '−' : '') + n + (unknown ? '+?' : '');
}
export function pickupAmount(quantity, unknown, locale) {
    if (!quantity && unknown)
        return '?';
    return '×' + quantity.toLocaleString(locale) + (unknown ? '+?' : '');
}
export function groupPickupItems(items, server) {
    const groups = new Map();
    const repairedIds = repairedCatalogIds(items);
    for (const raw of items) {
        const item = raw.repair ? { ...raw, name: raw.repair.name, truncated: false, namePending: false,
            catalog: raw.repair.catalog ?? raw.catalog } : raw;
        const preset = item.bookletPreset ?? server ?? item.catalog?.preset ?? item.displayIcon?.preset;
        const key = pickupGroupKey(raw, server, repairedIds);
        const other = groups.get(key);
        const price = item.customPrice ?? item.catalog?.sellPrice ?? null;
        const priced = price === null ? 0 : item.quantity;
        const first = (item.firstAt ?? Infinity) < (other?.firstAt ?? Infinity) ? item : other ?? item;
        const sources = other?.sources ?? [];
        if (raw.source)
            sources.push(raw.source);
        groups.set(key, {
            ...first, key, bookletPreset: preset,
            name: item.repair?.name ?? other?.repair?.name ?? first.name,
            repair: item.repair ?? other?.repair,
            sources,
            quantity: (other?.quantity ?? 0) + item.quantity,
            unknownQuantity: (other?.unknownQuantity ?? 0) + item.unknownQuantity,
            catalog: first.catalog ?? item.catalog ?? other?.catalog,
            displayIcon: first.displayIcon ?? item.displayIcon ?? other?.displayIcon,
            sellValue: (other?.sellValue ?? 0n) + (price === null ? 0n : BigInt(price) * BigInt(priced)),
            pricedQuantity: (other?.pricedQuantity ?? 0) + priced,
            unitPrice: !other?.pricedQuantity ? price : !priced || other.unitPrice === price ? other.unitPrice : null,
            customPrice: item.customPrice !== undefined && (!other || other.customPrice === item.customPrice) ? item.customPrice : undefined,
            hasCustomPrice: Boolean(other?.hasCustomPrice || item.customPrice !== undefined),
        });
    }
    return [...groups.values()];
}
export function pickupValuation(items, netMesos, server) {
    let sales = 0n;
    let pending = 0;
    let hasPrice = false;
    for (const item of groupPickupItems(items, server)) {
        if (item.pricedQuantity > 0) {
            sales += item.sellValue;
            hasPrice = true;
        }
        if (item.pricedQuantity < item.quantity || item.unknownQuantity)
            pending++;
    }
    return {
        sales,
        pending,
        total: netMesos != null || hasPrice ? BigInt(netMesos ?? 0) + sales : null,
    };
}
