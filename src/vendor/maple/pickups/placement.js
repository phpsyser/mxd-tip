// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { toPixelRect } from '../core/geometry.js';
export function manualPickupPlacement(id, rect, hudHeight, frameHeight) {
    const fixedRows = id === 'mxdc' || (id === 'gcw' && Math.abs(rect.height / frameHeight - 0.119) < 0.015);
    return {
        fixedRows: fixedRows || undefined,
        uiHeight: (hudHeight ?? 0.052) * frameHeight,
        trayHeight: id === 'mxdc' ? Math.max(6, rect.height - Math.round(2 * rect.height / 86)) : undefined,
    };
}
export function pickupCropScale(rect) {
    return Math.min(1, 960 / rect.width, 580 / rect.height);
}
/** Only compare near misses of the compact six-row tray. A different area is intentional. */
export function compactTrayCandidate(id, hud, saved, automatic, width, height) {
    if (id !== 'mxdc' || hud?.hudVariant !== 'compact' || !automatic)
        return;
    const rect = toPixelRect(automatic, width, height);
    const trayHeight = automatic.trayHeight ?? Math.round(rect.height * 84 / 86);
    const pitch = trayHeight / 6;
    const dy = Math.abs(rect.y - saved.y), dh = Math.abs(rect.height - saved.height);
    if (dy > pitch || dh > pitch || Math.max(dy, dh) < pitch / 4
        || Math.abs(rect.width - saved.width) > rect.width / 4
        || Math.abs(rect.x + rect.width - saved.x - saved.width) > pitch / 2)
        return;
    return { rect, trayHeight };
}
function categoryRows(rows) {
    return rows.some(({ classic }) => classic?.type === 'item' && classic.itemPrefixExtra && classic.closed);
}
/** The two votes must come from separate source frames, never two paints of a preview. */
export class CompactTrayCheck {
    first;
    corrected = false;
    compare(manual, standard, frame) {
        if (this.corrected)
            return 'corrected';
        if (!categoryRows(standard) || categoryRows(manual)) {
            this.first = undefined;
            return 'manual';
        }
        if (this.first !== undefined && frame > this.first) {
            this.corrected = true;
            return 'corrected';
        }
        this.first = frame;
        return 'pending';
    }
}
