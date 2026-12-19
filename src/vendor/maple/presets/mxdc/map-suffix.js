// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { formatRomanNumeral, normalizeRomanNumerals, romanNumeralPattern as roman } from '../../utils/roman-numerals.js';
import { splitMapName } from './map-name.js';
import { mapLinePixels } from './map-line.js';
// Shape templates, not map names. Matching uses the whole glyph (including empty
// space), its aspect ratio and baseline; a Chinese vertical stroke is not an I.
const shapes = {
    I: ['1', '1', '1', '1', '1', '1', '1', '1'],
    V: ['1001', '1001', '1001', '1001', '0110', '0110', '0110', '0110'],
    X: ['1001', '1001', '0110', '0110', '0110', '0110', '1001', '1001'],
    L: ['1000', '1000', '1000', '1000', '1000', '1000', '1000', '1111'],
    C: ['0111', '1000', '1000', '1000', '1000', '1000', '1000', '0111'],
    D: ['1110', '1001', '1001', '1001', '1001', '1001', '1001', '1110'],
    M: ['10001', '11011', '11011', '10101', '10101', '10001', '10001', '10001'],
    '0': ['01110', '11011', '10001', '10001', '10001', '10001', '11011', '01110'],
    '1': ['00100', '01100', '00100', '00100', '00100', '00100', '00100', '01110'],
    '2': ['01110', '10001', '00001', '00010', '00100', '01000', '10000', '11111'],
    '3': ['01110', '10001', '00001', '00110', '00001', '00001', '10001', '01110'],
    '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010', '00010'],
    '5': ['11111', '10000', '10000', '11110', '00001', '00001', '10001', '01110'],
    '6': ['00110', '01000', '10000', '11110', '10001', '10001', '10001', '01110'],
    '7': ['11111', '00001', '00010', '00010', '00100', '00100', '01000', '01000'],
    '8': ['01110', '10001', '10001', '01110', '10001', '10001', '10001', '01110'],
    '9': ['01110', '10001', '10001', '10001', '01111', '00001', '00010', '01100'],
};
// Alternate bitmap fonts retain their own dimensions. The nine-row V occurs
// in the original cloud-park capture; the older four-column V remains valid.
const alternateShapes = {
    V: ['100001', '100001', '100001', '110011', '010010', '010010', '011010', '001100', '001100'],
    '0': ['0110', '1001', '1001', '1001', '1001', '1001', '1001', '0110'],
    '1': ['010', '110', '010', '010', '010', '010', '010', '111'],
    '2': ['0110', '1001', '0001', '0010', '0100', '1000', '1001', '1111'],
    '3': ['0110', '1001', '0001', '0010', '0110', '0001', '1001', '0110'],
    '4': ['00010', '00110', '00110', '01010', '10010', '11111', '00010', '00111'],
    '5': ['1111', '1000', '1000', '1110', '0001', '0001', '1001', '0110'],
    '6': ['0111', '0101', '1000', '1110', '1001', '1001', '1001', '0110'],
    '7': ['1111', '1001', '0001', '0010', '0010', '0100', '0100', '0100'],
    '8': ['0110', '1001', '1001', '0110', '0110', '1001', '1001', '0110'],
    '9': ['0110', '1001', '1001', '1001', '0111', '0001', '0010', '1110'],
};
/** Group split Han strokes before interpreting any of them as a trailing digit.
 * Measure advance from the preceding characters, not from glyph height alone. */
function hanBodyBounds(runs, count) {
    if (count < 2 || runs.length < count)
        return null;
    const height = Math.max(...runs.slice(0, count).map(run => run.height));
    const cells = [];
    let cursor = 0;
    for (let index = 0; index < count; index++) {
        const first = runs[cursor++];
        if (!first)
            return null;
        let right = first.x + first.width, top = first.y, bottom = first.y + first.height;
        const advances = cells.slice(1).map((cell, index) => cell.x - cells[index].x).sort((a, b) => a - b);
        const prefixPitch = advances[Math.floor(advances.length / 2)];
        // Complete split middle Han cells without absorbing a numeral after the last cell.
        while (right - first.x < height * .75 || index < count - 1 && prefixPitch !== undefined
            && runs[cursor] && runs[cursor].x + runs[cursor].width <= first.x + prefixPitch) {
            const next = runs[cursor++];
            if (!next || next.x - right > height * .3)
                return null;
            right = next.x + next.width;
            top = Math.min(top, next.y);
            bottom = Math.max(bottom, next.y + next.height);
        }
        if (right - first.x > height * 1.35 || bottom - top < height * .8)
            return null;
        cells.push({ x: first.x, y: top, width: right - first.x, height: bottom - top });
    }
    const advances = cells.slice(1).map((cell, index) => cell.x - cells[index].x);
    // The last cell does not determine the pitch: a possible number cannot enlarge it.
    const prefix = advances.slice(0, Math.max(1, advances.length - 1)).sort((a, b) => a - b);
    const pitch = prefix[Math.floor(prefix.length / 2)];
    if (pitch < height * .8 || pitch > height * 1.5
        || advances.some(advance => Math.abs(advance - pitch) > Math.max(1, pitch * .2)))
        return null;
    const last = cells.at(-1);
    if (last.width > pitch || cells.some(cell => Math.abs(cell.y - cells[0].y) > height * .2))
        return null;
    return { x: cells[0].x, y: Math.min(...cells.map(cell => cell.y)),
        width: last.x + last.width - cells[0].x,
        height: Math.max(...cells.map(cell => cell.y + cell.height)) - Math.min(...cells.map(cell => cell.y)) };
}
/** Pure, bounded pixel check. Always pass the complete, authorized map ROI. */
export function verifyMapSuffix(source, value) {
    const original = verifyMapSuffixPixels(source, value);
    if (!/^[\u3400-\u9fff]+川$/.test(value))
        return original;
    // 川 can be III or a genuine Han character. Compare both boundaries; uncertain
    // numeral pixels must not confirm either reading.
    const alternative = verifyMapSuffixPixels(source, value.slice(0, -1));
    const han = original.value !== null && original.diagnostic.kind === 'none' && original.diagnostic.evidence === 'pixels';
    const roman = alternative.value !== null && alternative.diagnostic.evidence === 'pixels' && alternative.diagnostic.suffix === 'Ⅲ';
    if (roman && !han)
        return { ...alternative, diagnostic: { ...alternative.diagnostic, state: 'corrected', ocrSuffix: '川' } };
    if (han && alternative.diagnostic.state === 'not-applicable')
        return original;
    const state = original.diagnostic.state === 'clipped' || alternative.diagnostic.state === 'clipped' ? 'clipped' : 'ambiguous';
    return { value: null, diagnostic: { ...alternative.diagnostic, state, kind: 'unknown', ocrSuffix: '川',
            reason: state === 'clipped' ? 'edge' : han && roman ? 'conflict' : 'unrecognized' } };
}
function verifyMapSuffixPixels(source, value) {
    const candidate = splitMapName(value);
    const body = candidate.body;
    const ocrSuffix = candidate.suffix || undefined;
    const expected = ocrSuffix ? normalizeRomanNumerals(ocrSuffix) : undefined;
    const pass = () => ({ value, diagnostic: { state: 'not-applicable' } });
    if (!/^[\u3400-\u9fff]+$/.test(body))
        return pass();
    const image = mapLinePixels(source);
    const fail = (state, rect) => ({
        value: null, diagnostic: { state, kind: 'unknown', evidence: 'none', reason: state === 'clipped' ? 'edge' : 'unrecognized',
            ...(ocrSuffix ? { ocrSuffix } : {}), ...(rect ? { rect } : {}) },
    });
    const { width, height, data } = image;
    if (width < 4 || height < 6)
        return expected ? fail('clipped') : pass();
    const histogram = new Uint32Array(256);
    const light = new Float32Array(width * height);
    for (let i = 0; i < light.length; i++) {
        const p = i * 4;
        const l = .299 * data[p] + .587 * data[p + 1] + .114 * data[p + 2];
        light[i] = l;
        histogram[Math.round(l)]++;
    }
    let background = 0;
    for (let i = 1; i < 256; i++)
        if (histogram[i] > histogram[background])
            background = i;
    const upper = [...light].filter(l => l > background + 10).sort((a, b) => a - b);
    const white = upper[Math.floor(upper.length * .8)] ?? background;
    if (white - background < 18)
        return expected ? fail('ambiguous') : pass();
    const ink = new Float32Array(light.length);
    for (let i = 0; i < light.length; i++)
        ink[i] = Math.max(0, Math.min(1, (light[i] - background) / (white - background)));
    const rowInk = new Uint32Array(height);
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++)
            if (ink[y * width + x] >= .18)
                rowInk[y]++;
    // A panel divider spans the ROI and has a blank row on its text side. Never
    // erase an edge stroke connected to the text; its clipping must stay visible.
    for (const edge of [0, height - 1]) {
        const step = edge === 0 ? 1 : -1;
        let end = edge;
        while (end >= 0 && end < height && rowInk[end] > width * .8)
            end += step;
        if (end === edge || end < 0 || end >= height || rowInk[end] !== 0)
            continue;
        for (let y = edge; y !== end; y += step) {
            ink.fill(0, y * width, (y + 1) * width);
            light.fill(background, y * width, (y + 1) * width);
        }
    }
    let runs = [];
    let start = -1, top = height, bottom = -1;
    for (let x = 0; x <= width; x++) {
        let count = 0, lo = height, hi = -1;
        if (x < width)
            for (let y = 0; y < height; y++)
                if (ink[y * width + x] >= .18) {
                    count++;
                    lo = Math.min(lo, y);
                    hi = y;
                }
        if (count >= Math.max(2, Math.ceil(height * .14))) {
            if (start < 0)
                start = x;
            top = Math.min(top, lo);
            bottom = Math.max(bottom, hi);
        }
        else if (start >= 0) {
            runs.push({ x: start, y: top, width: x - start, height: bottom - top + 1 });
            start = -1;
            top = height;
            bottom = -1;
        }
    }
    // Restore short horizontal strokes (L's foot, C/D's caps) discarded by the
    // column-density filter, without connecting faint antialias fringes of II.
    const strongColumn = (x) => {
        for (let y = 0; y < height; y++)
            if (ink[y * width + x] >= .55)
                return true;
        return false;
    };
    runs = runs.map(rect => {
        let left = rect.x, right = rect.x + rect.width;
        while (left > 0 && strongColumn(left - 1))
            left--;
        while (right < width && strongColumn(right))
            right++;
        let top = rect.y, bottom = rect.y + rect.height - 1;
        for (let y = 0; y < height; y++)
            for (let x = left; x < right; x++)
                if (ink[y * width + x] >= .55) {
                    top = Math.min(top, y);
                    bottom = Math.max(bottom, y);
                }
        return { x: left, y: top, width: right - left, height: bottom - top + 1 };
    }).reduce((merged, rect) => {
        const previous = merged.at(-1);
        if (previous && previous.x + previous.width >= rect.x) {
            const x = Math.min(previous.x, rect.x), y = Math.min(previous.y, rect.y);
            merged[merged.length - 1] = { x, y, width: Math.max(previous.x + previous.width, rect.x + rect.width) - x,
                height: Math.max(previous.y + previous.height, rect.y + rect.height) - y };
        }
        else
            merged.push(rect);
        return merged;
    }, []);
    const last = runs.at(-1);
    if (!last || last.height < 5)
        return expected ? fail('ambiguous') : pass();
    const hanBody = hanBodyBounds(runs, body.length);
    const bodyRight = hanBody ? hanBody.x + hanBody.width : null;
    const bodyClipped = hanBody && (hanBody.x <= 0 || hanBody.y <= 0
        || bodyRight >= width || hanBody.y + hanBody.height >= height);
    if (!expected && hanBody && last.x + last.width <= bodyRight) {
        if (bodyClipped)
            return { value: null, diagnostic: { state: 'clipped', kind: 'none', evidence: 'pixels', reason: 'edge', rect: hanBody } };
        return { value, diagnostic: { state: 'not-applicable', kind: 'none', evidence: 'pixels' } };
    }
    const letters = [];
    for (let index = runs.length - 1; index >= 0 && letters.length < 15; index--) {
        const rect = runs[index];
        if (bodyRight !== null && rect.x < bodyRight)
            break;
        if (Math.abs(rect.y - last.y) > last.height * .2 || Math.abs(rect.height - last.height) > last.height * .2)
            break;
        const right = letters.at(-1)?.rect;
        if (right && right.x - rect.x - rect.width > last.height * .55)
            break;
        const glyph = matchGlyph(ink, width, rect, candidate.kind);
        if (!glyph)
            break;
        letters.push({ ...glyph, rect });
    }
    const suffix = letters.map(l => l.letter).reverse().join('');
    const bodyRuns = runs.slice(0, runs.length - letters.length);
    const heights = bodyRuns.map(run => run.height).sort((a, b) => a - b);
    const bodyHeight = heights[Math.floor(heights.length / 2)] ?? last.height;
    const bodyStart = runs[0].x;
    const hanEnd = bodyRuns.at(-1);
    const completeBody = bodyRight !== null || hanEnd && hanEnd.x + hanEnd.width - bodyStart >= body.length * bodyHeight * .99;
    const clipped = (rect) => rect.x <= 0 || rect.y <= 0
        || rect.x + rect.width >= width || rect.y + rect.height >= height;
    const tailRuns = bodyRight === null ? [] : runs.filter(run => run.x >= bodyRight);
    const tailRect = tailRuns.length ? {
        x: tailRuns[0].x, y: Math.min(...tailRuns.map(run => run.y)),
        width: last.x + last.width - tailRuns[0].x,
        height: Math.max(...tailRuns.map(run => run.y + run.height)) - Math.min(...tailRuns.map(run => run.y)),
    } : undefined;
    // A matched rightmost substring is not a complete numeral. In particular,
    // an unfamiliar V before a perfectly matched I must not become body text.
    // Check before every fallback so OCR cannot bypass unexplained tail pixels.
    if (letters.length && tailRuns.length > letters.length) {
        return fail(tailRect && clipped(tailRect) ? 'clipped' : 'ambiguous', tailRect);
    }
    // A full OCR numeral may survive an unfamiliar font. It still needs two high
    // confidence frames, visible numeral pixels and an intact source boundary.
    const ocrFallback = () => {
        if (clipped(tailRect ?? last))
            return fail('clipped', tailRect ?? last);
        if (expected && bodyRight === null)
            return fail('ambiguous');
        const tailPresent = (bodyRight !== null ? last.x >= bodyRight : last.x + last.width - bodyStart > body.length * bodyHeight * 1.05)
            && last.width < bodyHeight && last.height >= bodyHeight * .6;
        const allHeights = runs.map(run => run.height).sort((a, b) => a - b);
        const hanHeight = allHeights[Math.floor(allHeights.length * .8)];
        const hanTop = Math.min(...runs.map(run => run.y));
        let lastHan = -1;
        for (let index = 0; index < runs.length; index++) {
            if (runs[index].height >= hanHeight * .92 && runs[index].y <= hanTop + hanHeight * .1)
                lastHan = index;
        }
        const fallbackRuns = bodyRight === null ? runs.slice(lastHan + 1) : tailRuns;
        // In particular, an unreadable V or an extra upright is a contradiction to
        // OCR "II", not permission to confirm a shortened numeral on two frames.
        const compatible = fallbackRuns.length > 0 && fallbackRuns.length === expected?.length
            && (!/^I+$/.test(expected ?? '') || fallbackRuns.every(run => run.width / run.height <= .28
                && run.height >= hanHeight * .65));
        if (expected && candidate.kind !== 'unknown' && tailPresent && compatible)
            return { value: candidate.value,
                diagnostic: { state: 'verified', kind: candidate.kind, evidence: 'ocr', ocrSuffix, suffix: candidate.value.slice(body.length), rect: tailRect ?? last } };
        return expected || tailPresent && fallbackRuns.some(run => run.width < hanHeight * .7 && run.height < hanHeight * .94)
            ? fail('ambiguous', tailRect ?? last) : pass();
    };
    if (!letters.length)
        return ocrFallback();
    // Detached strokes still belonging to the final Han cell must never become I.
    if (!expected && (!completeBody || /^I+$/.test(suffix) && last.height > bodyHeight * .94))
        return pass();
    if (bodyRight === null)
        return fail('ambiguous');
    const arabic = /^\d+$/.test(suffix);
    if (!arabic && !roman.test(suffix))
        return ocrFallback();
    const first = letters.at(-1).rect;
    const rect = { x: first.x, y: last.y, width: last.x + last.width - first.x, height: last.height };
    // The body must still be present to the left; do not parse a suffix-only crop.
    const preceding = runs[runs.length - letters.length - 1];
    if (!preceding || first.x - preceding.x - preceding.width > last.height * .8)
        return fail('ambiguous', rect);
    if (preceding.width < last.height * .6 && Math.abs(preceding.height - last.height) <= last.height * .2
        && Math.abs(preceding.y - last.y) <= last.height * .2)
        return fail('ambiguous', rect);
    if (clipped(rect))
        return fail('clipped', rect);
    // A faint final I can disappear from the white mask while its shadow remains.
    // Never confirm the shorter prefix when significant ink is still to its right.
    for (let x = Math.ceil(rect.x + rect.width + rect.height * .2); x < width; x++) {
        let remaining = 0, outside = 0;
        for (let y = 0; y < height; y++)
            if (Math.abs(light[y * width + x] - background) > 15) {
                if (y >= rect.y && y < rect.y + rect.height)
                    remaining++;
                else
                    outside++;
            }
        // Full-height minimap borders are not another character.
        if (remaining > rect.height * .35 && outside < (height - rect.height) * .5)
            return fail('ambiguous', rect);
    }
    const score = Math.min(...letters.map(l => l.score));
    const formatted = arabic ? suffix : formatRomanNumeral(suffix);
    return { value: body + formatted, diagnostic: {
            state: suffix === expected ? 'verified' : 'corrected', kind: arabic ? 'arabic' : 'roman', evidence: 'pixels',
            ocrSuffix: ocrSuffix ?? '', suffix: formatted, score, rect,
        } };
}
function matchGlyph(ink, stride, rect, kind) {
    const aspect = rect.width / rect.height;
    if (kind !== 'arabic' && aspect >= 1.05 && aspect <= 1.65 && joinedThree(ink, stride, rect)) {
        return { letter: 'III', score: 1 };
    }
    const levels = [];
    for (let y = rect.y; y < rect.y + rect.height; y++)
        for (let x = rect.x; x < rect.x + rect.width; x++)
            levels.push(ink[y * stride + x]);
    levels.sort((a, b) => a - b);
    const peak = levels[Math.floor(levels.length * .85)];
    if (peak < .22)
        return null;
    const candidates = [];
    for (const [letter, shape] of Object.entries(shapes)) {
        if (kind === 'arabic' && !/[0-9I]/.test(letter))
            continue;
        if (kind === 'roman' && /[02-9]/.test(letter))
            continue;
        if (letter === 'I' ? aspect > .28 : aspect < .29 || aspect > .95)
            continue;
        // D has a straight left stem reaching both caps; 0 has two rounded ends.
        if (letter === 'D' && (ink[rect.y * stride + rect.x] < peak * .5
            || ink[(rect.y + rect.height - 1) * stride + rect.x] < peak * .5))
            continue;
        let score = 0;
        for (const rows of alternateShapes[letter] ? [shape, alternateShapes[letter]] : [shape]) {
            let error = 0, total = 0;
            // Sample at normalized pixel centers; templates remain independent of DPI.
            for (let y = 0; y < 16; y++)
                for (let x = 0; x < (letter === 'I' ? 2 : 8); x++) {
                    const columns = letter === 'I' ? 2 : 8;
                    const px = rect.x + Math.min(rect.width - 1, Math.floor((x + .5) / columns * rect.width));
                    const py = rect.y + Math.min(rect.height - 1, Math.floor((y + .5) / 16 * rect.height));
                    const row = rows[Math.floor((y + .5) / 16 * rows.length)];
                    const target = Number(row[Math.min(row.length - 1, Math.floor((x + .5) / columns * row.length))]);
                    let observed = ink[py * stride + px];
                    if (letter === 'I') {
                        observed = 0;
                        for (let column = rect.x; column < rect.x + rect.width; column++)
                            observed = Math.max(observed, ink[py * stride + column]);
                    }
                    error += Math.abs(Math.min(1, observed / peak) - target);
                    total++;
                }
            score = Math.max(score, 1 - error / total);
        }
        if (score >= (letter === 'I' ? .64 : /\d/.test(letter) ? .78 : .67))
            candidates.push({ letter, score });
    }
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    return best && (!candidates[1] || best.score - candidates[1].score >= .08) ? best : null;
}
function joinedThree(ink, stride, { x, y, width, height }) {
    if (width < 6 || height < 5)
        return false;
    const bright = (column, row) => ink[(y + row) * stride + x + column] >= .65;
    const hasCap = (row) => {
        let lit = 0;
        for (let column = 0; column < width; column++)
            if (bright(column, row))
                lit++;
        return lit >= width * .85;
    };
    if (!hasCap(0) || !hasCap(height - 1))
        return false;
    const start = Math.ceil(height * .22), end = Math.floor(height * .78);
    let stems = 0, inStem = false;
    for (let column = 0; column < width; column++) {
        let lit = 0;
        for (let row = start; row < end; row++)
            if (bright(column, row))
                lit++;
        const stem = lit >= (end - start) * .8;
        if (stem && !inStem)
            stems++;
        inStem = stem;
    }
    return stems === 3;
}
