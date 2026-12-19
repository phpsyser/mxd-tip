// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { classicAmount } from './classic-amount.js';
import experienceInk from './classic-experience.json';
import prefixes from './classic-prefixes.json';
import { samePixelBand } from '../core/same-pixels.js';
// Pairs sample ink and its neighboring shadow in the two fixed UI prefixes.
// No names or amounts are stored in the masks.
function scaledPairs(pairs, scale, width, dx = 0, dy = 0) {
    return pairs.map(([x, y, shadowX, shadowY]) => [
        Math.round(y * scale + dy) * width + Math.round(x * scale + dx),
        Math.round(shadowY * scale + dy) * width + Math.round(shadowX * scale + dx),
    ]);
}
const closingPairs = [[2, 3, 4, 4], [2, 11, 4, 12], [3, 6, 5, 7], [3, 9, 5, 10]];
// Ink and shadow pairs for the displayed “获得道具 其他栏” prefix.
const categoryItemPairs = [
    [8, 6, 9, 6], [9, 9, 11, 10], [6, 11, 6, 12], [2, 12, 4, 13], [11, 7, 12, 8], [4, 9, 6, 10], [4, 5, 5, 6],
    [22, 4, 24, 5], [22, 1, 24, 2], [20, 3, 21, 4], [17, 4, 18, 4], [21, 8, 22, 8], [16, 9, 18, 10], [14, 12, 16, 13],
    [31, 6, 31, 7], [31, 2, 32, 3], [28, 11, 29, 11], [35, 6, 36, 6], [30, 8, 31, 9], [26, 1, 28, 2], [35, 10, 36, 11],
    [45, 1, 47, 2], [45, 5, 46, 5], [39, 7, 41, 8], [43, 3, 44, 4], [45, 8, 46, 8], [42, 1, 44, 2], [40, 3, 42, 4],
    [64, 6, 65, 7], [55, 9, 57, 10], [52, 9, 53, 10], [62, 9, 63, 10], [54, 2, 55, 2], [59, 7, 61, 8], [60, 4, 61, 5],
    [66, 10, 67, 11], [74, 5, 76, 6], [72, 4, 72, 5], [70, 12, 71, 13], [74, 11, 75, 12], [69, 10, 70, 11], [69, 7, 70, 8],
    [82, 4, 84, 5], [87, 12, 88, 13], [79, 4, 80, 5], [81, 2, 83, 3], [85, 2, 86, 3], [79, 8, 80, 9], [88, 8, 90, 9],
];
// Shared “获得道具 … 栏” strokes. Skip the tab-specific middle so 消耗/装备/设置/特殊栏 also match.
const categorySharedPairs = [
    ...categoryItemPairs.slice(0, 28),
    ...categoryItemPairs.slice(42),
];
function scaleTrayTemplates(width, scale) {
    const masks = ['currency', 'item'].map(type => ({ type, pairs: scaledPairs(prefixes[type], scale, width), phased: false, extra: 0 }));
    masks.push({ type: 'item', pairs: scaledPairs(categoryItemPairs, scale, width), phased: false, extra: 45 });
    masks.push({ type: 'item', pairs: scaledPairs(categorySharedPairs, scale, width), phased: false, extra: 45 });
    // Resampling can place the ink and its shadow on opposite sides of a rounded
    // pixel. Only probe alternate phases at widths consistent with a single item.
    const phaseColumns = [];
    if (scale < 1)
        for (let x = 1; x < width - 58 * scale; x++) {
            const cells = ((width - x) / scale - 61) / 12;
            if (cells >= 3.8 && Math.abs(cells - Math.round(cells)) <= .17)
                phaseColumns.push(x);
        }
    if (phaseColumns.length)
        for (const dx of [-1 / 3, 1 / 3])
            for (const dy of [-1 / 3, 1 / 3]) {
                masks.push({ type: 'item', pairs: scaledPairs(prefixes.item, scale, width, dx, dy), phased: true, extra: 0 });
            }
    // Right-aligned prefix strokes, in native pixels relative to the start of the numeric suffix.
    const expMasks = experienceInk.map(({ groups, profile }) => ({
        groups: groups.map(points => points.map(([x, y]) => Math.round(x * scale) + Math.round(y * scale) * width)),
        profile, norm: Math.sqrt(profile.reduce((sum, value) => sum + value * value, 0)),
    }));
    const offsets = Array.from({ length: 125 }, (_, i) => Math.round((-63 + i % 25 * 2) * scale)
        + Math.round((2 + Math.floor(i / 25) * 2) * scale) * width);
    return { width, scale, masks, expMasks, offsets, phaseColumns };
}
let templates;
export function readClassicTray(image, trayHeight = image.height, previous) {
    const { width, height, data } = image;
    const pitch = trayHeight / 6, scale = pitch / 14;
    if (!templates || templates.width !== width || templates.scale !== scale)
        templates = scaleTrayTemplates(width, scale);
    const { masks, expMasks, offsets, phaseColumns } = templates;
    const light = new Uint8Array(width * height);
    const white = new Uint8Array(light.length);
    for (let i = 0; i < light.length; i++) {
        const p = i * 4;
        light[i] = (data[p] + data[p + 1]) / 2;
        white[i] = Math.min(data[p], data[p + 1], data[p + 2]);
    }
    const shadow = Math.max(1, Math.round(scale)) * (1 + width);
    const yTol = scale > 1.25 ? Math.min(Math.floor(pitch * .2), Math.max(2, Math.round(2 * scale))) : 2;
    const expDxTol = scale > 1.25 ? Math.max(1, Math.round(2.5 * scale)) : 1;
    function experienceMask(top) {
        for (const [index, mask] of expMasks.entries())
            for (let digits = 1; digits <= 8; digits++) {
                const anchor = width - Math.round(digits * 7 * scale);
                if (anchor < Math.ceil(72 * scale))
                    break;
                for (let dy = -yTol; dy <= yTol; dy++) {
                    if (top + dy < 0 || top + dy >= height)
                        continue;
                    for (let dx = -expDxTol; dx <= expDxTol; dx++) {
                        const origin = (top + dy) * width + anchor + dx;
                        let passed = 0, sum = 0;
                        for (const group of mask.groups) {
                            let contrast = 0;
                            for (const offset of group) {
                                const i = origin + offset;
                                if (i < 0 || i + shadow >= light.length)
                                    continue;
                                contrast += Math.max(-110, Math.min(110, light[i] - light[i + shadow]));
                            }
                            if (contrast > group.length * 34)
                                passed++;
                            sum += contrast;
                            if (passed === 0 && group === mask.groups[1])
                                break;
                        }
                        if (passed < 5 || sum <= 30 * 53)
                            continue;
                        let dot = 0, energy = 0;
                        for (let j = 0; j < offsets.length; j++) {
                            const p = origin + offsets[j];
                            if (p < 0 || p + shadow >= light.length)
                                continue;
                            const edge = Math.max(-127, Math.min(127, light[p] - light[p + shadow]));
                            energy += edge * edge;
                            dot += edge * mask.profile[j];
                        }
                        if (dot > .72 * mask.norm * Math.sqrt(energy))
                            return index * 10 + digits;
                    }
                }
            }
        return undefined;
    }
    const rows = [];
    for (let slot = 0; slot < 6; slot++) {
        const top = Math.round(slot * pitch), bottom = Math.round((slot + 1) * pitch);
        // Prefix searches probe above the slot and compare diagonal shadows below it.
        const margin = Math.ceil(5 * scale) + 3;
        if (previous && samePixelBand(image, previous.pixels, Math.max(0, top - margin), Math.min(height, bottom + margin))) {
            rows.push({ ...previous.rows[slot] });
            continue;
        }
        let nearPrefix = 0, itemScore = 0, itemX = 0, itemExtra = 0;
        let start = 0, textTop = top, type = 'other', quality = 0, prefixExtra = 0;
        for (const mask of masks) {
            // Tight/manual crops can include partial slots. Their height alone cannot
            // locate a subpixel phase; use the ordinary prefix detector in that case.
            if (mask.phased && (trayHeight >= height || type === 'currency' && quality >= 56))
                continue;
            for (let y = top - yTol; y <= top + yTol; y++) {
                if (y < -1 || y + Math.round(13 * scale) >= (mask.type === 'item' ? height : trayHeight))
                    continue;
                // Even a 16-digit safe integer with grouping separators fits within 224 native pixels.
                // Scenery farther left can otherwise outscore the actual item prefix in the same slot.
                const left = mask.type === 'currency' ? Math.max(1, Math.floor(width - 224 * scale)) : 1;
                const end = mask.phased ? phaseColumns.length : width - (58 + mask.extra) * scale;
                for (let column = mask.phased ? 0 : left; column < end; column++) {
                    const x = mask.phased ? phaseColumns[column] : column;
                    const offset = y * width + x;
                    let sum = 0;
                    for (let i = 0; i < mask.pairs.length; i++) {
                        const [ink, shadow] = mask.pairs[i];
                        sum += Math.max(-110, Math.min(110, white[offset + ink] - white[offset + shadow]));
                        if (i === 7 && sum < 140)
                            break;
                    }
                    const score = sum / mask.pairs.length;
                    if (mask.phased && score <= 47)
                        continue;
                    if (mask.extra && score <= 56)
                        continue;
                    if (mask.type === 'item' && score > itemScore) {
                        itemScore = score;
                        itemX = x;
                        itemExtra = mask.extra;
                    }
                    nearPrefix = Math.max(nearPrefix, score);
                    if (score > quality && score > 40) {
                        quality = score;
                        start = x;
                        textTop = y;
                        type = mask.type;
                        prefixExtra = mask.extra;
                    }
                }
            }
        }
        // A strong pickup prefix takes precedence over similar strokes inside an item name.
        const experience = quality < 56 ? experienceMask(top) : undefined;
        let whiteEdges = 0, yellowEdges = 0;
        for (let y = top; y < bottom - 1; y++)
            for (let x = Math.max(0, width - Math.round(65 * scale)); x < width - 2; x++) {
                const i = y * width + x;
                if (light[i] - light[i + width + 1] < 35)
                    continue;
                if (white[i] >= 140 && light[i] - white[i] < 33)
                    whiteEdges++;
                if (light[i] - data[4 * i + 2] > 62)
                    yellowEdges++;
            }
        if (experience !== undefined) {
            type = 'experience';
            start = 0;
        }
        else if (type === 'other' && nearPrefix >= 34) {
            if (whiteEdges > pitch * 3 && whiteEdges > yellowEdges * 2)
                type = 'unread';
        }
        // 12px “获取金币” can lose pairs against bright scenery. Keep currency only when its
        // template is at least as strong, so a short ore is not rewritten as mesos.
        if (type === 'item' && !prefixExtra && quality < 58) {
            const span = (width - start) / scale;
            if (span >= 88 && span <= 112) {
                for (const mask of masks) {
                    if (mask.type !== 'currency')
                        continue;
                    for (let y = textTop - yTol; y <= textTop + yTol; y++) {
                        if (y < -1 || y + Math.round(13 * scale) >= trayHeight)
                            continue;
                        const offset = y * width + start;
                        let sum = 0;
                        for (const [ink, dark] of mask.pairs)
                            sum += Math.max(-110, Math.min(110, white[offset + ink] - white[offset + dark]));
                        if (sum / mask.pairs.length >= quality) {
                            type = 'currency';
                            prefixExtra = 0;
                            break;
                        }
                    }
                    if (type === 'currency')
                        break;
                }
            }
        }
        // Dense yellow family / KOOK lines have no category prefix. A weak item prefix in that ink is not an anchor.
        if (experience === undefined && !prefixExtra && type !== 'currency'
            && yellowEdges > pitch * 8 && yellowEdges > whiteEdges * 2
            && (type === 'other' && nearPrefix < 34 && quality < 40 || type === 'item' && quality < 58)) {
            type = 'experience';
            start = 0;
        }
        // Compare the same right-aligned strokes even as the scenery behind them scrolls.
        const profileWidth = Math.min(width - 2, Math.round(91 * scale));
        const profile = new Int8Array(profileWidth * 10);
        for (let y = 0; y < 10; y++) {
            const sy = Math.min(height - 2, Math.max(0, top + Math.round((y + 1) * pitch / 13)));
            for (let x = 0; x < profileWidth; x++) {
                const i = sy * width + width - profileWidth - 2 + x;
                profile[y * profileWidth + x] = Math.max(-110, Math.min(110, light[i] - light[i + width + 1]));
            }
        }
        if (type === 'item' || type === 'currency') {
            // A shorter feature inside the name can look like a prefix. On a dark backing
            // the full ink extent is directly observable, even with a different UI raster.
            let dark = 0;
            for (let x = 0; x < width; x++)
                if (light[top * width + x] < 35)
                    dark++;
            if (dark > width * .75) {
                let first = start, spaces = 0;
                for (let x = start - 1; x >= 0 && spaces < pitch * .8; x--) {
                    let hasInk = false;
                    for (let y = top; y < bottom; y++)
                        if (white[y * width + x] > 115) {
                            hasInk = true;
                            break;
                        }
                    if (hasInk) {
                        first = x;
                        spaces = 0;
                    }
                    else
                        spaces++;
                }
                if (first < start - 4 * scale) {
                    start = first;
                    type = 'unread';
                }
            }
        }
        const x0 = Math.max(0, start - Math.ceil(4 * scale));
        const y0 = Math.max(0, textTop), y1 = Math.min(height, Math.max(bottom, textTop + Math.round(pitch)));
        const w = width - x0, h = y1 - y0;
        let pixels;
        if (x0 === 0) {
            pixels = data.slice(y0 * width * 4, y1 * width * 4);
        }
        else {
            pixels = new Uint8ClampedArray(w * h * 4);
            for (let y = y0; y < y1; y++) {
                const offset = (y * width + x0) * 4;
                pixels.set(data.subarray(offset, offset + w * 4), (y - y0) * w * 4);
            }
        }
        // Keep the variable part of the line, including the count and closing parenthesis.
        const labelStart = Math.min(width - 1, start + Math.round((53 + prefixExtra) * scale));
        const labelWidth = width - labelStart - 1;
        let label;
        let nameContrast;
        if (type === 'item' && labelWidth > 0) {
            label = new Int8Array(labelWidth * 10);
            const firstCells = Math.min(labelWidth, Math.round(24 * scale));
            let dark = 0;
            for (let y = 0; y < 10; y++) {
                const sy = Math.min(height - 2, Math.max(0, textTop + Math.round((y + 2) * scale)));
                for (let x = 0; x < labelWidth; x++) {
                    const at = sy * width + labelStart + x;
                    if (x < firstCells && white[at] < 85)
                        dark++;
                    label[y * labelWidth + x] = Math.max(-110, Math.min(110, white[at] - white[at + width + 1]));
                }
            }
            // On longer lines the prefix can be perfectly legible while scenery washes out the name.
            if (labelWidth > 7 * pitch) {
                nameContrast = dark / (firstCells * 10);
                quality += 110 * Math.min(nameContrast, .3);
            }
        }
        // The native font ends with a bright curved stroke and a dark shadow.
        let closed = false;
        for (let x = Math.max(0, width - Math.ceil(12 * scale)); x < width - Math.ceil(3 * scale); x++) {
            let sum = 0;
            for (const [inkX, inkY, darkX, darkY] of closingPairs) {
                const ink = Math.min(height - 1, Math.max(0, textTop + Math.round(inkY * scale))) * width + x + Math.round(inkX * scale);
                const dark = Math.min(height - 1, Math.max(0, textTop + Math.round(darkY * scale))) * width + x + Math.round(darkX * scale);
                if (x + Math.round(darkX * scale) < width)
                    sum += Math.max(-130, Math.min(130, white[ink] - white[dark]));
            }
            if (sum > 190) {
                closed = true;
                break;
            }
        }
        rows.push({ y: top + pitch / 2, height: h, linesBelow: 5 - slot, quality, glyphs: new Uint8Array(0),
            cropLeft: x0, cropTop: y0, pixels: new ImageData(pixels, w, h), classic: { type, start, scale, profile, label, closed, nameContrast, experienceMask: experience,
                itemPrefixExtra: prefixExtra || undefined, itemSpan: itemScore >= 30 ? (width - itemX) / scale - itemExtra : undefined,
                amount: type === 'currency' ? classicAmount(white, width, start, textTop, scale) : null } });
    }
    return rows;
}
export function classicSimilarity(a, b) {
    if (a.profile.length !== b.profile.length)
        return 0;
    if (a.type !== 'unread' && b.type !== 'unread' && (a.type !== b.type || a.type !== 'other' && Math.abs(a.start - b.start) > 2))
        return 0;
    if (a.amount && b.amount && a.amount !== b.amount)
        return 0;
    return strokeSimilarity(a, b, a.type === 'currency' ? 26 : a.type === 'item' ? 40 : 70);
}
function strokeSimilarity(a, b, span, maxEnergyGain = Infinity) {
    if (a.profile.length !== b.profile.length)
        return 0;
    const width = a.profile.length / 10;
    let best = 0;
    for (const dy of [0, -1, 1]) {
        let dot = 0, aa = 0, bb = 0;
        const suffix = Math.round(span * a.scale);
        for (let row = 1; row < 9; row++)
            for (let i = row * width + Math.max(0, width - suffix); i < (row + 1) * width; i++) {
                const x = a.profile[i], y = b.profile[i + dy * width];
                dot += x * y;
                aa += x * x;
                bb += y * y;
            }
        if (!aa && !bb)
            return .60;
        if (aa && bb && bb <= aa * maxEnergyGain)
            best = Math.max(best, dot / Math.sqrt(aa * bb));
    }
    return best;
}
export function sameExperienceNotice(a, b) {
    return a.experienceMask !== undefined && a.experienceMask === b.experienceMask &&
        strokeSimilarity(a, b, 70) >= .80 && strokeSimilarity(a, b, 22) >= .76;
}
export function mixedClassicShift(previous, current) {
    if (previous.filter((row, i) => row.closed && current[i].closed && row.type !== current[i].type).length < 2)
        return;
    // A burst can move a mixed run even when identical items happen to stay in the same slots.
    const moves = [2, 3, 4].filter(offset => {
        const overlap = previous.slice(offset);
        return overlap.some(row => row.type === 'currency') && overlap.some(row => row.type === 'item')
            && overlap.every((row, i) => row.closed && current[i].closed
                && (row.type === 'currency' || row.type === 'item') && classicSimilarity(row, current[i]) >= .65);
    });
    if (moves.length === 1)
        return moves[0];
}
// Shift the whole tray together. Every slot left below the overlap is a new message.
export function classicScroll(previous, current) {
    let bestShift = 0, best = -Infinity;
    let fallbackShift = 6, fallbackScore = 0;
    for (let shift = 0; shift < 6; shift++) {
        let score = 0, weakAmountMatches = 0;
        for (let i = shift; i < 6; i++) {
            const before = previous[i], after = current[i - shift];
            const similarity = classicSimilarity(before, after);
            const readable = before.type === 'item' || before.type === 'currency';
            const aligned = readable && before.type === after.type && Math.abs(before.start - after.start) <= 2;
            if (readable && (after.type === 'currency' || after.type === 'item') && Math.abs(before.start - after.start) <= 2
                && before.type !== after.type) {
                // Scenery can flip the prefix classification while its text origin stays fixed.
                score += .40;
            }
            else if (aligned && (before.type === 'item' || before.amount && before.amount === after.amount)) {
                score += .5 + similarity;
            }
            else if (before.type === 'other' && after.type === 'other') {
                score += (similarity - .58) * .35;
            }
            else {
                score += similarity - .58;
                if (aligned && similarity > .8 && (!before.amount || !after.amount))
                    weakAmountMatches++;
            }
        }
        if (score > best) {
            best = score;
            bestShift = shift;
        }
        // Before discarding the whole tray, try an aligned, clear suffix with unreadable digits.
        // Keep weak evidence out of comparisons between already-supported shifts.
        const fallback = score + weakAmountMatches;
        if (weakAmountMatches && fallback > fallbackScore) {
            fallbackScore = fallback;
            fallbackShift = shift;
        }
    }
    const shift = best > 0 ? bestShift : fallbackShift;
    if ((shift <= 1 || shift === 6) && stationaryClassicPair(previous, current))
        return 0;
    if (shift <= 1) {
        const moved = mixedClassicShift(previous, current);
        if (moved !== undefined)
            return moved;
    }
    if (shift === 6 || shift === 0) {
        const old = previous[5], upper = current[4], fresh = current[5];
        // Scenery can hide the old prefix while its right-aligned text is still visibly moving one slot.
        if (previous[4].type === 'other' && fresh.type === 'item' && fresh.closed
            && (old.itemSpan !== undefined || upper.itemSpan !== undefined)
            && (old.itemSpan === undefined || upper.itemSpan === undefined || Math.abs(old.itemSpan - upper.itemSpan) <= 2)
            && strokeSimilarity(old, upper, 70) > .77 && strokeSimilarity(previous[4], upper, 70) < .55)
            return 1;
    }
    return shift;
}
export function repeatedClassicBottom(previous, current) {
    const old = previous[5], moved = current[4], fresh = current[5];
    return previous[4].type === 'other' && moved.closed && fresh.closed && !!old.label && !!moved.label && !!fresh.label
        && sameClassicLabel(old.label, moved.label, .65) && sameClassicLabel(old.label, fresh.label, .65)
        && !stationaryClassicPair(previous, current);
}
// A fading upper line can briefly lose its prefix while both original rows stay in place.
function stationaryClassicPair(previous, current) {
    return previous[4].type === 'other' && current[4].type === 'item'
        && current[5].type === 'item' && previous[5].type === 'item'
        // A fresh copy moving over a faded identical line restores its contrast.
        && strokeSimilarity(previous[4], current[4], 90, 2) > .85 && strokeSimilarity(previous[5], current[5], 90) > .85;
}
export function sameClassicPosition(a, b) {
    return strokeSimilarity(a, b, 90) > .91;
}
// Every character-sized section, including the suffix, must match a confirmed screen reading.
export function sameClassicLabel(a, b, minimum = .78) {
    if (a.length !== b.length)
        return false;
    const width = a.length / 10;
    for (let left = 0; left < width; left += 12) {
        let best = 0;
        for (const dy of [0, 1, -1]) {
            let dot = 0, aa = 0, bb = 0;
            for (let y = 1; y < 9; y++)
                for (let x = left; x < Math.min(left + 12, width); x++) {
                    const av = a[y * width + x], bv = b[(y + dy) * width + x];
                    aa += av * av;
                    bb += bv * bv;
                    dot += av * bv;
                }
            if (aa && bb)
                best = Math.max(best, dot / Math.sqrt(aa * bb));
        }
        if (best < minimum)
            return false;
    }
    return true;
}
