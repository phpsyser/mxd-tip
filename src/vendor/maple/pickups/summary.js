// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { normalizePickupName } from './presets.js';
import { pickupGapReasons } from './types.js';
export class PickupTotals {
    onEvent;
    reportGap;
    constructor(onEvent, reportGap) {
        this.onEvent = onEvent;
        this.reportGap = reportGap;
    }
    issue(issue) {
        if (!this.reportGap)
            this.issues.push(issue);
    }
    initialized = false;
    gapRevision = 0;
    mesos = 0;
    items = new Map();
    customPrices = new Map();
    repairedIds = new Set();
    customPriceServer;
    movedItems = new WeakMap();
    pendingDrops = new Map();
    editRevision = 0;
    gaps = [];
    issues = [];
    lastSequence = 0;
    acceptedCount = 0;
    recent = [];
    reserved = new Set();
    reserve(sequence) { this.reserved.add(sequence); }
    cancelReservation(sequence) { this.reserved.delete(sequence); }
    add(event, namePending = false) {
        const deferred = this.reserved.delete(event.sequence);
        if (!deferred && event.sequence <= this.lastSequence)
            return;
        this.lastSequence = Math.max(this.lastSequence, event.sequence);
        if (event.kind === 'mesos') {
            if (!Number.isSafeInteger(this.mesos + event.amount)) {
                this.gap({ startedAt: event.capturedAt, endedAt: event.capturedAt, reason: 'overflow' });
                return;
            }
            this.mesos += event.amount;
        }
        else {
            const key = namePending ? `pending:${event.sequence}` : `${event.truncated ? 1 : 0}:${normalizePickupName(event.name)}`;
            if (namePending)
                this.movedItems.set(event, key);
            const prior = this.items.get(key);
            const quantity = (prior?.quantity ?? 0) + (event.quantity ?? 0);
            const unknownQuantity = (prior?.unknownQuantity ?? 0) + Number(event.quantity === null);
            if (!Number.isSafeInteger(quantity) || !Number.isSafeInteger(unknownQuantity)) {
                this.gap({ startedAt: event.capturedAt, endedAt: event.capturedAt, reason: 'overflow' });
                return;
            }
            const first = !prior || event.capturedAt < prior.firstAt ? { firstAt: event.capturedAt, firstSequence: event.sequence } : {};
            this.items.set(key, this.applyCustomPrice({ ...prior, ...first, name: event.name, ...(namePending && { namePending: true }), truncated: event.truncated, quantity, unknownQuantity }));
            if (!event.truncated && !prior?.repair)
                this.rememberDrop(event.sequence, { key, at: event.capturedAt, quantity: event.quantity });
        }
        this.onEvent?.(event);
        this.recent = [namePending ? { ...event, namePending: true } : event, ...this.recent].sort((a, b) => b.capturedAt - a.capturedAt || b.sequence - a.sequence).slice(0, 20);
        return ++this.acceptedCount;
    }
    rememberDrop(sequence, drop) {
        let drops = this.pendingDrops.get(drop.key);
        if (!drops)
            this.pendingDrops.set(drop.key, drops = new Map());
        drops.set(sequence, drop);
    }
    beginQuantityEdit(original) {
        const entry = [...this.items].find(([, item]) => item === original);
        if (!entry)
            return;
        const [key] = entry;
        const drops = Array.from(this.pendingDrops.get(key)?.values() ?? []);
        const revision = this.editRevision;
        return (quantity, repair, server) => {
            if (revision !== this.editRevision || (quantity === undefined ? !repair : !nonnegativeInteger(quantity)))
                return false;
            const currentKey = drops[0]?.key ?? key;
            const current = this.items.get(currentKey);
            // A split into different identities needs a new choice of source.
            if (!current || drops.some(drop => drop.key !== currentKey))
                return false;
            const next = quantity === undefined ? current.quantity : current.quantity - original.quantity + quantity;
            const unknownQuantity = quantity === undefined ? current.unknownQuantity : current.unknownQuantity - original.unknownQuantity;
            if (!nonnegativeInteger(next) || !nonnegativeInteger(unknownQuantity))
                return false;
            if (repair) {
                // Keep this source intact. Delayed OCR must not move its drops to a different identity.
                if (currentKey !== key && current.repair !== original.repair)
                    return false;
                this.pendingDrops.delete(currentKey);
                this.items.set(currentKey, { ...current, repair, quantity: next, unknownQuantity });
                this.reindexPrices(server ?? repair.catalog?.preset ?? this.customPriceServer);
                this.editRevision++;
                return true;
            }
            if (quantity === undefined)
                return false;
            // Preserve earlier known drops where possible. Later resolutions must
            // move exactly the confirmed total, even when it was corrected to zero.
            let remaining = quantity;
            const extra = drops.find(drop => drop.quantity === null) ?? drops.at(-1);
            for (const drop of drops) {
                drop.quantity = Math.min(drop.quantity ?? 0, remaining);
                remaining -= drop.quantity;
            }
            if (extra)
                extra.quantity = (extra.quantity ?? 0) + remaining;
            this.items.set(currentKey, { ...current, quantity: next, unknownQuantity });
            this.editRevision++;
            return true;
        };
    }
    reindexPrices(server) {
        this.customPriceServer = server;
        this.repairedIds = repairedCatalogIds([...this.items.values()]);
        this.customPrices.clear();
        for (const row of this.items.values()) {
            if (row.customPrice !== undefined)
                this.customPrices.set(pickupGroupKey(row, server, this.repairedIds), row.customPrice);
        }
        for (const [key, row] of this.items) {
            if (row.customPrice === undefined)
                this.items.set(key, this.applyCustomPrice(row));
        }
    }
    applyCustomPrice(item) {
        if (!this.customPrices.size || (item.namePending && !item.repair))
            return item;
        const customPrice = this.customPrices.get(pickupGroupKey(item, this.customPriceServer, this.repairedIds));
        if (customPrice === undefined)
            return item;
        return item.customPrice === customPrice ? item : { ...item, customPrice };
    }
    setCustomPrice(groupKey, price, server) {
        if (price !== undefined && !nonnegativeInteger(price))
            return;
        if (server !== undefined)
            this.customPriceServer = server;
        if (price === undefined)
            this.customPrices.delete(groupKey);
        else
            this.customPrices.set(groupKey, price);
        for (const [key, item] of this.items) {
            if (pickupGroupKey(item, this.customPriceServer, this.repairedIds) !== groupKey)
                continue;
            if (price === undefined) {
                const { customPrice: _, ...rest } = item;
                this.items.set(key, rest);
            }
            else {
                this.items.set(key, { ...item, customPrice: price });
            }
        }
    }
    resolveItem(event, name, catalog, displayIcon) {
        const previous = this.movedItems.get(event);
        if (catalog && previous === `id:${catalog.preset}:${catalog.id}`) {
            const row = this.items.get(previous);
            if (!row || row.catalog?.sellPrice != null || catalog.sellPrice === null)
                return false;
            this.items.set(previous, this.applyCustomPrice({ ...row, catalog }));
            return true;
        }
        // A representative icon or corrected name can later acquire a map-confirmed identity.
        if (previous && (previous.startsWith('id:') || !catalog && !(previous.startsWith('pending:') && displayIcon)))
            return false;
        const oldKey = previous ?? '0:' + normalizePickupName(event.name);
        const newKey = catalog ? `id:${catalog.preset}:${catalog.id}`
            : displayIcon ? `icon:${displayIcon.preset}:${displayIcon.id}:${normalizePickupName(name)}` : '0:' + normalizePickupName(name);
        const prior = this.items.get(oldKey);
        if (!prior || prior.repair || oldKey === newKey || event.truncated)
            return false;
        const drops = this.pendingDrops.get(oldKey);
        const drop = drops?.get(event.sequence);
        if (!drops || !drop)
            return false;
        const n = drop.quantity ?? 0, unknown = Number(drop.quantity === null);
        const target = this.items.get(newKey);
        if (prior.quantity < n || prior.unknownQuantity < unknown || !Number.isSafeInteger((target?.quantity ?? 0) + n)
            || !Number.isSafeInteger((target?.unknownQuantity ?? 0) + unknown))
            return false;
        this.movedItems.set(event, newKey);
        drops.delete(event.sequence);
        drop.key = newKey;
        if (!catalog)
            this.rememberDrop(event.sequence, drop);
        if (!drops.size) {
            this.pendingDrops.delete(oldKey);
            this.items.delete(oldKey);
        }
        else {
            let { firstSequence, firstAt } = prior;
            if (firstSequence === event.sequence) {
                firstAt = Infinity;
                for (const [seq, { at }] of drops)
                    if (at < firstAt) {
                        firstSequence = seq;
                        firstAt = at;
                    }
            }
            this.items.set(oldKey, { ...prior, firstSequence, firstAt, quantity: prior.quantity - n, unknownQuantity: prior.unknownQuantity - unknown });
        }
        const inheritedPrice = target?.customPrice ?? prior.customPrice;
        this.items.set(newKey, this.applyCustomPrice({ name, truncated: false, quantity: (target?.quantity ?? 0) + n, unknownQuantity: (target?.unknownQuantity ?? 0) + unknown,
            firstAt: Math.min(event.capturedAt, target?.firstAt ?? Infinity),
            firstSequence: target?.firstAt != null && target.firstAt <= event.capturedAt ? target.firstSequence : event.sequence,
            ...(catalog && { catalog: { ...catalog, sellPrice: catalog.sellPrice ?? target?.catalog?.sellPrice ?? null } }),
            ...(displayIcon && !catalog && { displayIcon }),
            ...(target?.repair && { repair: target.repair }),
            ...(inheritedPrice !== undefined && { customPrice: inheritedPrice }) }));
        if (name !== event.name || previous?.startsWith('pending:'))
            this.recent = this.recent.map(row => row.sequence === event.sequence ? { ...event, name } : row);
        return true;
    }
    gap(gap) {
        if (this.reportGap) {
            this.reportGap(gap);
            return;
        }
        this.gapRevision++;
        let merged = gap;
        for (let index = this.gaps.length - 1; index >= 0; index--) {
            const previous = this.gaps[index];
            if (previous.reason !== gap.reason || previous.endedAt + 250 < merged.startedAt || previous.startedAt > merged.endedAt + 250)
                continue;
            merged = { reason: gap.reason, startedAt: Math.min(previous.startedAt, merged.startedAt), endedAt: Math.max(previous.endedAt, merged.endedAt) };
            this.gaps.splice(index, 1);
        }
        this.gaps.push(merged);
    }
    snapshot() {
        return { version: 1, acceptedCount: this.acceptedCount, initialized: this.initialized, mesos: this.mesos, items: [...this.items.values()],
            gaps: [...this.gaps].sort((a, b) => a.startedAt - b.startedAt),
            ...(this.issues.length ? { issues: this.issues.slice() } : {}) };
    }
}
const nonnegativeInteger = (value) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
export function pickupGroupKey(item, server, repairedIds) {
    const resolved = item.repair ? { ...item, name: item.repair.name, truncated: false, namePending: false,
        catalog: item.repair.catalog ?? item.catalog } : item;
    const preset = resolved.bookletPreset ?? server ?? resolved.catalog?.preset ?? resolved.displayIcon?.preset;
    const catalogKey = resolved.catalog && resolved.catalog.preset + ':' + resolved.catalog.id;
    return catalogKey && repairedIds?.has(catalogKey)
        ? JSON.stringify([preset, 'pickup-id', resolved.catalog.id])
        : JSON.stringify([preset, 'pickup', normalizePickupName(resolved.name), resolved.truncated,
            resolved.namePending ? [resolved.firstAt, resolved.firstSequence] : null]);
}
export function repairedCatalogIds(items) {
    return new Set(items.flatMap(item => item.repair?.catalog ? [item.repair.catalog.preset + ':' + item.repair.catalog.id] : []));
}
export function withPickupGroupCustomPrice(items, groupKey, customPrice, server) {
    const repairedIds = repairedCatalogIds(items);
    let changed = false;
    const next = items.map(item => {
        if (pickupGroupKey(item, server, repairedIds) !== groupKey)
            return item;
        if (item.customPrice === customPrice)
            return item;
        changed = true;
        if (customPrice === undefined) {
            const { customPrice: _, ...rest } = item;
            return rest;
        }
        return { ...item, customPrice };
    });
    return changed ? next : null;
}
function isObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function validPickupSummary(value) {
    return isObject(value) && value.version === 1 && typeof value.initialized === 'boolean' && nonnegativeInteger(value.mesos)
        && (value.acceptedCount === undefined || nonnegativeInteger(value.acceptedCount))
        && Array.isArray(value.items) && value.items.every(item => isObject(item) && typeof item.name === 'string'
        && item.name.length > 0 && item.name.length <= 160 && typeof item.truncated === 'boolean'
        && nonnegativeInteger(item.quantity) && nonnegativeInteger(item.unknownQuantity)
        && (item.namePending === undefined || typeof item.namePending === 'boolean')
        && (item.repair === undefined || isObject(item.repair) && typeof item.repair.name === 'string'
            && item.repair.name.trim().length > 0 && item.repair.name.length <= 160
            && (item.repair.image === undefined || typeof item.repair.image === 'string' && item.repair.image.length <= 480000
                && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(item.repair.image))
            && (item.repair.catalog === undefined || isObject(item.repair.catalog)
                && (item.repair.catalog.preset === 'mxdc' || item.repair.catalog.preset === 'gcw')
                && nonnegativeInteger(item.repair.catalog.id) && item.repair.catalog.id > 0
                && (item.repair.catalog.sellPrice === null || nonnegativeInteger(item.repair.catalog.sellPrice))))
        && (item.firstAt === undefined || typeof item.firstAt === 'number' && Number.isFinite(item.firstAt) && item.firstAt >= 0)
        && (item.firstSequence === undefined || nonnegativeInteger(item.firstSequence))
        && (item.displayIcon === undefined || isObject(item.displayIcon) && (item.displayIcon.preset === 'mxdc' || item.displayIcon.preset === 'gcw')
            && nonnegativeInteger(item.displayIcon.id) && item.displayIcon.id > 0)
        && (item.catalog === undefined || isObject(item.catalog) && (item.catalog.preset === 'mxdc' || item.catalog.preset === 'gcw')
            && nonnegativeInteger(item.catalog.id) && item.catalog.id > 0 && (item.catalog.sellPrice === null || nonnegativeInteger(item.catalog.sellPrice)))
        && (item.customPrice === undefined || nonnegativeInteger(item.customPrice)))
        && Array.isArray(value.gaps) && value.gaps.every(gap => isObject(gap)
        && pickupGapReasons.some(reason => reason === gap.reason) && nonnegativeInteger(gap.startedAt)
        && nonnegativeInteger(gap.endedAt) && gap.endedAt >= gap.startedAt)
        && (value.issues === undefined || Array.isArray(value.issues) && value.issues.every(issue => isObject(issue) && typeof issue.id === 'string' && issue.id.length <= 100 && (issue.sequence === null || nonnegativeInteger(issue.sequence))
            && (issue.reason === 'quantity' || pickupGapReasons.some(reason => reason === issue.reason))
            && nonnegativeInteger(issue.startedAt) && nonnegativeInteger(issue.endedAt) && issue.endedAt >= issue.startedAt
            && nonnegativeInteger(issue.decidedAt) && nonnegativeInteger(issue.attempts)
            && (issue.item === undefined || typeof issue.item === 'string' && issue.item.length <= 160)
            && (issue.counts === undefined || Array.isArray(issue.counts) && issue.counts.length <= 8 && issue.counts.every(n => typeof n === 'string' && /^\d{1,16}$/.test(n)))
            && (issue.detail === undefined || ['unparsed', 'name conflict', 'low confidence', 'no corroborating view', 'unit missing', 'right edge', 'digits conflict'].some(d => d === issue.detail))));
}
