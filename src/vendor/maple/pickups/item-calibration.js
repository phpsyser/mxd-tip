// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { sameClassicLabel } from './classic-tray.js';
import { classicPickupText, correctPickupSpelling, normalizePickupName, parsePickup } from './presets.js';
// Right-aligned % before the closing bracket, sampled from the verified 72.8 s scroll.
const percentEdges = [
    -1, 1, -1, -2, 0, -1, 0, -1, 0, 0, -2,
    -6, -6, -5, -2, 0, -2, -1, -1, 0, 0, -2, -6, -1, 1, 3, 0, -3, 0, 2, 1, 1, -2,
    0, 7, 2, 4, -2, -3, 5, 6, 0, 0, -2, 3, 5, -5, 2, -3, 0, 5, -1, -5, -5, -3,
    -1, -2, -8, 1, -2, -2, 0, -5, -4, -4, -1, -2, 1, 1, 3, 1, -2, 3, 2, 0, 0, 4,
    -2, 5, 1, -2, 3, -3, 5, 3, -5, -5, 6, -4, -3, -7, 0, 5, -6, 4, -1, -8, -8, 8,
    -5, -6, -5, 5, 5, -6, 0, -6, -4, -4, 8,
];
export function hasPercentSuffix(row) {
    if (!row.closed || row.type !== 'item')
        return false;
    const w = row.profile.length / 10;
    // The tray origin rounds to whole pixels. A scaled window can move the
    // percentage glyph one scanline relative to the slot.
    for (const dy of [0, -1, 1]) {
        let dot = 0, norm = 0, reference = 0;
        for (let y = Math.max(0, -dy); y < Math.min(10, 10 - dy); y++)
            for (let k = 17; k >= 7; k--) {
                const edge = row.profile[(y + dy + 1) * w + 2 - Math.round(k * row.scale)];
                const template = percentEdges[y * 11 + 17 - k];
                dot += template * edge;
                norm += edge * edge;
                reference += template * template;
            }
        if (dot > .76 * Math.sqrt(norm * reference))
            return true;
    }
    return false;
}
// Recover white ink and its down-right shadow only when the same scenery is still behind this crop.
export function separateItemInk(row, background) {
    const top = row.cropTop, p = row.pixels;
    if (!background || top === undefined || top + p.height > background.height || p.width > background.width)
        return row;
    const left = background.width - p.width;
    let stable = 0;
    for (let x = 0; x < p.width; x++) {
        const b = (top * background.width + left + x) * 4;
        if ([0, 1, 2].every(k => Math.abs(background.data[b + k] - p.data[x * 4 + k]) < 18))
            stable++;
    }
    if (stable < p.width * .85)
        return row;
    const data = p.data.slice();
    for (let y = 0; y < p.height; y++)
        for (let x = 0; x < p.width; x++) {
            const i = (y * p.width + x) * 4, b = ((top + y) * background.width + left + x) * 4;
            const base = Math.min(background.data[b], background.data[b + 1], background.data[b + 2]);
            const gray = Math.min(p.data[i], p.data[i + 1], p.data[i + 2]);
            const ink = Math.max(0, Math.min(1, (gray - base) / Math.max(20, 240 - base)));
            const dx = Number(x + 1 < p.width), dy = Number(y + 1 < p.height);
            const next = i + 4 * (dx + dy * p.width), under = b + 4 * (dx + dy * background.width);
            let shadow = 0;
            for (let k = 0; k < 3; k++) {
                const light = background.data[under + k];
                shadow = Math.max(shadow, (light - p.data[next + k]) / Math.max(80, light));
            }
            data[i] = data[i + 1] = data[i + 2] = Math.min(gray * 1.4, (ink + shadow) * 240);
        }
    return cropItemBody(row, data, 'percent');
}
export function contrastItemInk(row, kind = 'single') {
    const p = row.pixels, data = p.data.slice();
    for (let i = 0; i < data.length; i += 4) {
        const ink = Math.min(data[i], data[i + 1], data[i + 2]);
        data[i] = data[i + 1] = data[i + 2] = (ink - 150) * 3;
    }
    return cropItemBody(row, data, kind);
}
export function colorPercentBody(row) {
    // Keep the original antialiased ink and percent sign when the background is bright.
    return cropItemBody(row, row.pixels.data, 'percent', 6);
}
export function colorItemBody(row) {
    return cropItemBody(row, row.pixels.data, 'single');
}
// On a white background the dark shadow carries strokes which a white threshold erases.
export function shadowCrop(row, left, right, edges = false) {
    const p = row.pixels, width = right - left, data = new Uint8ClampedArray(width * p.height * 4);
    const shift = Math.max(1, Math.round(row.classic.scale));
    for (let y = 0; y < p.height; y++)
        for (let x = 0; x < width; x++) {
            const i = ((Math.min(p.height - 1, y + shift) * p.width) + Math.min(p.width - 1, left + x + shift)) * 4;
            const dst = (y * width + x) * 4;
            const under = Math.min(p.data[i], p.data[i + 1], p.data[i + 2]);
            const src = (y * p.width + left + x) * 4;
            data[dst] = data[dst + 1] = data[dst + 2] = edges ?
                22 + 2 * (Math.min(p.data[src], p.data[src + 1], p.data[src + 2]) - under) : 255 - under;
            data[dst + 3] = 255;
        }
    return { ...row, pixels: new ImageData(data, width, p.height) };
}
function cropItemBody(row, data, kind, end = kind === 'percent' ? 17 : 7) {
    const { width, height } = row.pixels, scale = row.classic.scale;
    const left = Math.round((55 + (row.classic.itemPrefixExtra ?? 0)) * scale);
    const span = width - left - Math.round(end * scale);
    if (span < 1)
        return row;
    const body = new Uint8ClampedArray(span * height * 4);
    for (let y = 0; y < height; y++) {
        const start = (y * width + left) * 4;
        body.set(data.subarray(start, start + span * 4), y * span * 4);
    }
    return { ...row, reviewBody: kind, pixels: new ImageData(body, span, height) };
}
export function singleItemWidth(name) {
    const percent = /^(\p{Script=Han}+)(\d{1,3})%$/u.exec(name);
    if (percent)
        return 61 + percent[1].length * 12 + percent[2].length * 7 + 11;
    return 61 + name.length * 12;
}
export function shortStackNameCrop(row, digits) {
    const visual = row.classic;
    if (visual?.type !== 'item' || !visual.closed || visual.itemSpan === undefined ||
        Math.abs(visual.itemSpan - (100 + 7 * digits)) > 5 || hasPercentSuffix(visual))
        return null;
    const prefixExtra = visual.itemPrefixExtra ?? 0;
    const left = Math.round((56 + prefixExtra) * visual.scale), right = Math.round((81 + prefixExtra) * visual.scale);
    if (left >= right || right > row.pixels.width)
        return null;
    const { height, width, data } = row.pixels;
    const crop = new Uint8ClampedArray((right - left) * height * 4);
    for (let y = 0; y < height; y++)
        crop.set(data.subarray((y * width + left) * 4, (y * width + right) * 4), y * (right - left) * 4);
    return { ...row, pixels: new ImageData(crop, right - left, height),
        sourceRect: row.sourceRect && { ...row.sourceRect, x: row.sourceRect.x + left, width: right - left } };
}
// The fixed tray uses 12 native pixels per Han glyph and 7 per digit.
// Geometry chooses a crop only. OCR must independently identify both fields.
const unitEdges = [
    -3, 0, -1, -3, -1, 5, 4, 0, 0, 0, 0, -2, -3, -1, -3, 0, 7, 0, 1, -2, 1, -1, 0, -2,
    -4, -3, 1, 7, 8, 4, 0, -4, 1, -1, 0, -1, -4, 4, 11, 4, -3, -2, -1, 3, -3, 0, 1, 0,
    9, 11, 9, -8, -3, 6, 0, -1, 6, 11, 5, 0, 7, 3, -7, -11, -1, 10, -2, -4, -2, 2, -4, -5,
    0, -6, -10, -6, 2, 10, -6, -5, 0, -2, -7, -8, 0, -2, -2, -2, 2, 10, -5, -5, 1, -1, -1, -3,
    0, 0, -1, -2, 2, 10, -5, -5, 0, 0, 0, -1, 0, 0, 0, -1, 2, 10, -6, -5, 0, 0, -1, -2,
];
const unitEnergy = unitEdges.reduce((sum, v) => sum + v * v, 0);
export function hasStackUnit(row) {
    const { width, height, data } = row.pixels, scale = row.classic.scale;
    const step = Math.max(1, Math.round(scale));
    for (const dy of [0, -1, 1])
        for (const dx of [0, -1, 1]) {
            let dot = 0, energy = 0;
            for (let i = 0; i < unitEdges.length; i++) {
                const x = width - Math.round((16 - i % 12) * scale) + dx;
                const y = Math.round((2 + Math.floor(i / 12)) * scale) + dy;
                if (x < 0 || x + step >= width || y < 0 || y + step >= height)
                    continue;
                const p = (y * width + x) * 4, q = p + 4 * step * (width + 1);
                const edge = Math.min(data[p], data[p + 1], data[p + 2]) - Math.min(data[q], data[q + 1], data[q + 2]);
                dot += edge * unitEdges[i];
                energy += edge * edge;
            }
            if (energy > 120 * 12 ** 2 && dot > .48 * Math.sqrt(energy * unitEnergy))
                return true;
        }
    return false;
}
export function stackFieldCrops(row) {
    const visual = row.classic;
    if (visual?.type !== 'item' || !visual.closed || visual.itemSpan === undefined || hasPercentSuffix(visual))
        return null;
    if (!hasStackUnit(row))
        return null;
    let bestError = 5, nameCells = 0;
    for (let digits = 1; digits <= 7; digits++) {
        const cells = Math.round((visual.itemSpan - 76 - 7 * digits) / 12);
        const error = Math.abs(visual.itemSpan - 76 - 7 * digits - 12 * cells);
        if (cells > 0 && error < bestError) {
            bestError = error;
            nameCells = cells;
        }
    }
    if (!nameCells)
        return null;
    const { pixels } = row, { scale } = visual;
    function crop(left, right) {
        const width = right - left;
        const data = new Uint8ClampedArray(width * pixels.height * 4);
        for (let y = 0; y < pixels.height; y++) {
            const start = (y * pixels.width + left) * 4;
            data.set(pixels.data.subarray(start, start + width * 4), y * width * 4);
        }
        for (let i = 0; i < data.length; i += 4) {
            const ink = Math.min(data[i], data[i + 1], data[i + 2]);
            data[i] = data[i + 1] = data[i + 2] = (ink - 160) * 2.5;
        }
        return { ...row, pixels: new ImageData(data, width, pixels.height) };
    }
    const prefixExtra = visual.itemPrefixExtra ?? 0;
    const bodyStart = Math.round((55 + prefixExtra) * scale), bodyEnd = pixels.width - Math.round(18 * scale);
    const tailStart = Math.round((57 + prefixExtra + 12 * nameCells) * scale);
    if (bodyEnd <= bodyStart || tailStart >= bodyEnd)
        return null;
    return [crop(bodyStart, bodyEnd), crop(tailStart, pixels.width)];
}
export function readWholeStack(text, row) {
    if (row.type !== 'item' || !row.closed || row.itemSpan === undefined)
        return null;
    const match = /^(?:获取|获得)物品[【(]+(\p{Script=Han}+)([1-9]\d*)个[)】]{0,2}$/u.exec(classicPickupText(text, row.itemPrefixExtra));
    if (!match)
        return null;
    const [, name, digits] = match;
    const width = singleItemWidth(name) + 15 + digits.length * 7;
    const quantity = Number(digits);
    return Number.isSafeInteger(quantity) && Math.abs(row.itemSpan - width) <= 5
        ? { kind: 'item', name: correctPickupSpelling(name), quantity, truncated: false } : null;
}
export function readStackFields(body, tail, visual, whole) {
    const clean = (text) => classicPickupText(text);
    const cropped = /^[【(]?(\p{Script=Han}+)([1-9]\d*)$/u.exec(clean(body));
    const full = /^(?:获取|获得)物品[【(]+(\p{Script=Han}+)([1-9]\d*)个[)】]*$/u.exec(classicPickupText(whole, visual.itemPrefixExtra));
    const suffix = /^([1-9]\d*)(个)?[)】]?$/u.exec(clean(tail));
    const fits = (match) => match && visual.itemSpan !== undefined &&
        Math.abs(visual.itemSpan - singleItemWidth(match[1]) - 15 - match[2].length * 7) <= 5 ? match : null;
    const bodyLabel = fits(cropped), wholeLabel = fits(full);
    const conflicting = bodyLabel && wholeLabel && (correctPickupSpelling(bodyLabel[1]) !== correctPickupSpelling(wholeLabel[1]) || bodyLabel[2] !== wholeLabel[2]);
    const label = conflicting ? null : bodyLabel ?? wholeLabel;
    const digits = label?.[2];
    const quantity = digits && digits === suffix?.[1] && suffix?.[2] && visual.closed ? Number(digits) : null;
    return { name: label ? correctPickupSpelling(label[1]) : null, bodyDigits: digits ?? cropped?.[2] ?? null, digits: suffix?.[1] ?? null, unit: Boolean(suffix?.[2]),
        quantity: Number.isSafeInteger(quantity) ? quantity : null };
}
// The visual prefix and closing stroke independently locate the bracketed body.
export function readClassicBody(text, row) {
    if (row.type !== 'item' || !row.closed || row.itemSpan === undefined)
        return null;
    const input = row.itemPrefixExtra ? classicPickupText(text, row.itemPrefixExtra) : normalizePickupName(text);
    const match = /^[\p{Script=Han}\s]{1,7}[(【]?\s*(\p{Script=Han}+(?:\d{1,3}%)?)(?:\s*(\d+)\s*个)?\s*[)】]{0,2}$/u.exec(input);
    if (!match)
        return null;
    const [, name, digits] = match;
    const width = singleItemWidth(name) + (digits ? 15 + digits.length * 7 : 0);
    if (Math.abs(row.itemSpan - width) > 5)
        return null;
    const item = parsePickup('mxdc', '获取物品(' + name + (digits ? digits + '个' : '') + ')');
    return item?.kind === 'item' && item.quantity !== null ? item : null;
}
function missingIndex(short, full) {
    const letters = Array.from(full);
    if (Array.from(short).length !== letters.length - 1)
        return -1;
    return letters.findIndex((_, i) => letters.filter((_, j) => j !== i).join('') === short);
}
// Compare only the name cells. A quantity or a bracket cannot validate the missing letter.
function namePixels(row, length) {
    const width = row.profile.length / 10;
    const left = width - Math.round((8 + length * 12) * row.scale) + 2;
    const right = width - Math.round(8 * row.scale) + 2;
    if (left < 0 || right > width || left >= right)
        return null;
    const pixels = new Int8Array((right - left) * 10);
    for (let y = 0; y < 10; y++)
        pixels.set(row.profile.subarray(y * width + left, y * width + right), y * (right - left));
    return pixels;
}
export function fitsSingleItem(row, length) {
    return row.itemSpan !== undefined && Math.abs(row.itemSpan - (61 + length * 12)) <= 5;
}
// A numeric tail without the unit may be a real name. Reject it only when its ink span disagrees.
export function suspectStackName(row, item) {
    if (row.type !== 'item' || !row.closed || row.itemSpan === undefined || item?.kind !== 'item' || item.quantity !== null)
        return null;
    const match = /^(\p{Script=Han}+)\s*(\d+)$/u.exec(item.name);
    if (!match || Math.abs(row.itemSpan - (61 + match[1].length * 12 + match[2].length * 7)) <= 5)
        return null;
    return match[1];
}
export function stackReference(row, stem, map, refs) {
    if (!map || !row.label || !row.itemSpan)
        return null;
    const names = new Set();
    for (const ref of refs) {
        if (ref.map !== map || !ref.row.label || !(ref.name === stem || missingIndex(stem, ref.name) >= 0))
            continue;
        const width = Math.round(ref.name.length * 12 * row.scale);
        const extra = row.itemSpan - (61 + ref.name.length * 12);
        if (extra < 18 || width + 3 > Math.min(row.label.length, ref.row.label.length) / 10)
            continue;
        const reference = labelCells(ref.row.label, width, 2);
        if ([1, 2, 3].some(left => sameClassicLabel(reference, labelCells(row.label, width, left), .65)))
            names.add(ref.name);
    }
    return names.size === 1 ? [...names][0] : null;
}
function labelCells(label, width, left) {
    const cells = new Int8Array(width * 10);
    for (let y = 0; y < 10; y++) {
        const start = y * label.length / 10 + left;
        cells.set(label.subarray(start, start + width), y * width);
    }
    return cells;
}
export function confirmsCatalogLabel(view, reference) {
    const name = reference.name;
    if (!view.row.closed || !fitsSingleItem(view.row, name.length) || view.item.name.length !== name.length)
        return false;
    return matchesNameCells(view.row, reference, [...name].flatMap((ch, i) => ch === view.item.name[i] ? [] : [i]));
}
export function visibleNameCells(row, name, positions) {
    const width = Math.round(name.length * 12 * row.scale), start = Math.round(2 * row.scale);
    if (!row.label || !row.closed || !fitsSingleItem(row, name.length) || start + width > row.label.length / 10)
        return false;
    const pixels = labelCells(row.label, width, start);
    return positions.every(index => hasLetter(pixels, name.length, index));
}
export function matchesNameCells(row, reference, disputed) {
    const name = reference.name;
    const measured = row.label, known = reference.row.label;
    if (row.scale !== reference.row.scale || !row.closed || !fitsSingleItem(row, name.length))
        return false;
    if (!measured || !known || !sameClassicLabel(measured, known, .60))
        return false;
    const width = Math.round(name.length * 12 * row.scale);
    const start = Math.round(2 * row.scale);
    if (start + width > measured.length / 10)
        return false;
    const pixels = labelCells(measured, width, start), sample = labelCells(known, width, start);
    return disputed.every(i => {
        const left = Math.round(i * width / name.length), span = Math.round((i + 1) * width / name.length) - left;
        return hasLetter(pixels, name.length, i) && sameClassicLabel(labelCells(pixels, span, left), labelCells(sample, span, left), .72);
    });
}
function hasLetter(pixels, length, index) {
    const width = pixels.length / 10;
    const left = Math.round(index * width / length), right = Math.round((index + 1) * width / length);
    let ink = 0, shadow = 0;
    for (let y = 0; y < 10; y++)
        for (let x = left; x < right; x++) {
            const v = pixels[y * width + x];
            if (v > 35)
                ink++;
            if (v < -30)
                shadow++;
        }
    return ink >= 6 && shadow >= 4;
}
// undefined = ordinary OCR path, null = unresolved missing-character conflict.
export function resolveItemName(views, map, refs) {
    // Test the disputed cell separately. An intact prefix and suffix can dominate a whole-line comparison.
    if (refs.length && views.length && views.every(v => !v.item.truncated &&
        (v.item.quantity === 1 || v.item.quantity === null) && /^\p{Script=Han}+$/u.test(v.item.name))) {
        const matches = new Set();
        let disputed = false;
        let unresolvedReference = false;
        for (const ref of refs) {
            if (ref.map !== map)
                continue;
            const cells = ref.name.length;
            const whole = views.filter(v => v.item.name.length === cells);
            const differences = new Set();
            if (!whole.length || whole.some(v => {
                const positions = [...ref.name].flatMap((ch, i) => ch === v.item.name[i] ? [] : [i]);
                positions.forEach(i => differences.add(i));
                return positions.length > 1;
            }) || differences.size > 1)
                continue;
            if (views.some(v => v.item.name.length !== cells && !whole.some(w => missingIndex(v.item.name, w.item.name) >= 0)))
                continue;
            // A short reading that simply omitted the disputed letter is handled by the missing-letter check below.
            if (differences.size && views.some(v => v.item.name.length < cells && missingIndex(v.item.name, ref.name) < 0)
                && views.some(v => fitsSingleItem(v.row, cells)))
                unresolvedReference = true;
            const reference = namePixels(ref.row, cells);
            if (!reference)
                continue;
            const supported = views.filter(v => {
                if (!fitsSingleItem(v.row, cells) || !v.row.closed || v.row.type !== 'item')
                    return false;
                const pixels = namePixels(v.row, cells);
                if (!pixels || pixels.length !== reference.length || !sameClassicLabel(reference, pixels, .61))
                    return false;
                for (const i of differences) {
                    const width = pixels.length / 10, left = Math.round(width * i / cells);
                    const span = Math.round(width * (i + 1) / cells) - left;
                    if (!hasLetter(pixels, cells, i) || !sameClassicLabel(labelCells(reference, span, left), labelCells(pixels, span, left), .85))
                        return false;
                }
                return true;
            });
            if (new Set(supported.map(v => v.at)).size < 2)
                continue;
            matches.add(ref.name);
            disputed ||= differences.size > 0;
        }
        if (disputed)
            return matches.size === 1 ? { kind: 'item', name: [...matches][0], quantity: 1, truncated: false } : null;
        if (unresolvedReference && !matches.size)
            return null;
    }
    if (views.some(view => view.bodyOnly))
        views = views.filter(view => !view.bodyOnly);
    if (!views.length || views.some(v => v.item.truncated || (v.item.quantity ?? 1) !== 1 || !/^\p{Script=Han}+$/u.test(v.item.name)))
        return;
    const names = [...new Set(views.map(v => v.item.name))].sort((a, b) => a.length - b.length);
    const short = names[0];
    if (names.length > 1 && names.every(name => name.length === short.length)) {
        // Equal-length OCR substitutions need a separate, previously verified label.
        // Compare all cells on two source frames, including the disputed character.
        const matches = new Set();
        for (const ref of refs) {
            if (ref.map !== map || !ref.row.label || ref.name.length !== short.length || !names.includes(ref.name)
                || names.some(name => [...name].filter((letter, i) => ref.name[i] !== letter).length > 1))
                continue;
            const frames = views.filter(v => v.row.closed && fitsSingleItem(v.row, short.length)
                && v.row.label && sameClassicLabel(ref.row.label, v.row.label, .85));
            if (new Set(frames.map(v => v.at)).size >= 2)
                matches.add(ref.name);
        }
        if (matches.size === 1)
            return { kind: 'item', name: [...matches][0], quantity: 1, truncated: false };
        return null;
    }
    const known = map ? refs.filter(ref => ref.map === map && missingIndex(short, ref.name) >= 0) : [];
    const alternatives = new Set([...names.slice(1), ...known.map(ref => ref.name)]);
    if (!alternatives.size) {
        if (views.every(v => !fitsSingleItem(v.row, short.length)) && views.some(v => fitsSingleItem(v.row, short.length + 1)))
            return null;
        return;
    }
    if (names.length === 1 && views.some(v => fitsSingleItem(v.row, short.length)))
        return;
    const matches = [];
    for (const full of alternatives) {
        const missing = missingIndex(short, full);
        if (missing < 0)
            continue;
        const supported = views.filter(v => fitsSingleItem(v.row, full.length)).filter(v => {
            const image = namePixels(v.row, full.length);
            if (!image || !hasLetter(image, full.length, missing))
                return false;
            return known.some(ref => {
                if (ref.name !== full)
                    return false;
                const sample = namePixels(ref.row, full.length);
                return sample && sameClassicLabel(sample, image, .66);
            });
        });
        const votes = views.filter(v => v.item.name === full);
        const direct = votes.some(v => {
            const image = namePixels(v.row, full.length);
            return fitsSingleItem(v.row, full.length) && image && hasLetter(image, full.length, missing);
        });
        // A second source can confirm the disputed glyph even when its OCR skipped it.
        const sameGlyph = votes.some(v => {
            if (!fitsSingleItem(v.row, full.length))
                return false;
            const image = namePixels(v.row, full.length);
            return image && views.some(other => {
                if (other.at === v.at || !fitsSingleItem(other.row, full.length))
                    return false;
                const sample = namePixels(other.row, full.length);
                return sample && hasLetter(sample, full.length, missing) && sameClassicLabel(image, sample, .66);
            });
        });
        if (supported.length || direct && (votes.length >= 2 || sameGlyph))
            matches.push(full);
    }
    if (matches.length !== 1 || names.some(n => n !== short && n !== matches[0]))
        return null;
    const name = matches[0];
    const quantity = views.some(v => v.item.quantity === 1 && v.row.closed && fitsSingleItem(v.row, name.length)) ? 1 : null;
    return { kind: 'item', name, truncated: false, quantity };
}
