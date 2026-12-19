// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import samples from './compressed-glyphs.json' with { type: 'json' };
// Low-resolution video blends individual strokes with the icon. These single-glyph
// examples are from the annotated 720p captures, independent of the item or its quantity.
const compressed = samples.map(([digit, width, hex]) => ({
    digit: Number(digit), width: Number(width), pixels: Array.from(String(hex), c => parseInt(c, 16) * 17),
}));
function compressedCounter(image) {
    const { width: w, height: h, data } = image;
    if (w < 28 || w > 40)
        return null;
    const scale = w / 33;
    const light = (x, y) => {
        const i = 4 * (Math.round(x * scale) + w * Math.round((y - 32) * scale + h));
        return .4 * data[i] + .6 * data[i + 2];
    };
    let best = 0, result = null;
    for (let y = 16; y <= 20; y++)
        for (let start = 1; start <= 4; start++) {
            let x = start, count = 0, value = 0, weakest = 1;
            while (x < 31 && count < 5) {
                let winner = -1, similarity = 0, width = 0;
                for (const ref of compressed) {
                    if (x + ref.width > 33)
                        continue;
                    for (const offset of [0, -1, 1]) {
                        let error = 0;
                        for (let n = 0; n < ref.pixels.length; n++)
                            error += Math.abs(ref.pixels[n] - light(Math.round(x) + offset + n % ref.width, y + Math.floor(n / ref.width)));
                        const score = 1 - error / (255 * ref.pixels.length);
                        if (score > similarity) {
                            similarity = score;
                            winner = ref.digit;
                            width = ref.width;
                        }
                    }
                }
                if (similarity < .895)
                    break;
                value = value * 10 + winner;
                count++;
                weakest = Math.min(weakest, similarity);
                x += width === 5 ? 4.65 : 7.48;
            }
            if (!count)
                continue;
            // An unread suffix often contains another black top or bottom outline.
            let edge = 0;
            for (let i = Math.round(x); i < 30; i++)
                if (light(i, y + 2) - light(i, y) > 60 || light(i, y + 7) - light(i, y + 9) > 55)
                    edge++;
            if (edge >= 3)
                continue;
            const score = weakest + .015 * count;
            if (score > best) {
                best = score;
                result = value;
            }
        }
    return result;
}
// Native quickbar counter: nine rows of white-to-blue ink with a one-pixel black outline.
// Encode the foreground only, so unrelated icon pixels inside the glyph do not vote.
const strokes = [
    [30, 33, 33, 33, 33, 33, 33, 33, 30],
    [1, 7, 1, 1, 1, 1, 1, 1, 1],
    [30, 33, 1, 1, 2, 12, 16, 32, 63],
    [30, 33, 1, 1, 14, 1, 1, 33, 30],
    [2, 6, 10, 18, 34, 63, 2, 2, 2],
    [63, 32, 32, 62, 1, 1, 1, 33, 30],
    [14, 16, 32, 62, 33, 33, 33, 33, 30],
    [63, 1, 2, 2, 4, 4, 8, 8, 16],
    [30, 33, 33, 33, 30, 33, 33, 33, 30],
    [30, 33, 33, 33, 33, 31, 1, 1, 30],
];
const glyphs = strokes.map((rows, digit) => {
    const width = digit === 1 ? 3 : 6, ink = [], border = [];
    const filled = (x, y) => x >= 0 && x < width && y >= 0 && y < 9 && !!(rows[y] & 1 << (width - 1 - x));
    for (let y = -1; y <= 9; y++)
        for (let x = -1; x <= width; x++) {
            if (filled(x, y))
                ink.push([x, y]);
            else if (filled(x + 1, y) || filled(x - 1, y) || filled(x, y + 1) || filled(x, y - 1))
                border.push([x, y]);
        }
    return { width, ink, border };
});
function nativeCounter(image, inset) {
    const { data, width: w, height: h } = image;
    const faceWidth = w - inset;
    const faceHeight = h - Math.round(inset * .75);
    let box = counterBand(image);
    let best = -Infinity, bestWeakest = 0, result = null;
    const candidates = new Map();
    for (const size of [33, 34, 35, 36]) {
        const s = faceWidth / size;
        // Sample the slot onto the native pixel lattice before scoring candidate glyphs.
        for (const phase of [0, .5])
            for (const yPhase of [0, .5]) {
                const W = Math.floor(w / s), H = Math.floor(faceHeight / s), pixels = new Uint8Array(W * H);
                for (let y = Math.max(0, H - 17); y < H; y++)
                    for (let x = 0; x < W; x++) {
                        const i = 4 * (Math.min(h - 1, Math.floor((y + .5 + yPhase) * s)) * w + Math.min(w - 1, Math.floor((x + .5 + phase) * s)));
                        pixels[y * W + x] = Math.round(.35 * data[i] + .65 * data[i + 2]);
                    }
                for (let y = H - 14; y <= H - 9; y++) {
                    const scores = new Map();
                    function glyphAt(x) {
                        const cached = scores.get(x);
                        if (cached)
                            return cached;
                        let score = -1, digit = 0;
                        for (let d = 0; d < 10; d++) {
                            const g = glyphs[d];
                            if (x + g.width >= W)
                                continue;
                            let light = 0, dark = 0;
                            for (const [dx, dy] of g.ink)
                                light += pixels[(y + dy) * W + x + dx] ?? 0;
                            for (const [dx, dy] of g.border)
                                dark += pixels[(y + dy) * W + x + dx] ?? 255;
                            const n = (light / g.ink.length - dark / g.border.length) / 255;
                            if (n > score) {
                                score = n;
                                digit = d;
                            }
                        }
                        const pair = [digit, score];
                        scores.set(x, pair);
                        return pair;
                    }
                    for (let left = 1; left <= 5; left++) {
                        let x = left, sum = 0, count = 0, value = 0, weakest = 1;
                        while (x < W - 3 && count < 6) {
                            const [d, score] = glyphAt(x);
                            if (score < .39)
                                break;
                            value = value * 10 + d;
                            count++;
                            sum += score;
                            weakest = Math.min(weakest, score);
                            x += glyphs[d].width + 2;
                        }
                        if (!count)
                            continue;
                        // Blue ink with a dark edge immediately after the last matched glyph
                        // means a partial string; never accept the shorter numerical prefix.
                        let tail = 0;
                        for (let i = x; i < W - 2; i++)
                            for (let j = y + 5; j < y + 9; j++) {
                                const k = 4 * (Math.min(h - 1, Math.floor((j + .5 + yPhase) * s)) * w + Math.min(w - 1, Math.floor((i + .5 + phase) * s)));
                                if (data[k + 2] > 145 && data[k + 2] - data[k] > 27 && data[k] > 75 && pixels[(j - 1) * W + i] < 100)
                                    tail++;
                            }
                        const rank = sum / count * .6 + weakest * .4 + .055 * Math.min(count, 4) - (tail >= 2 ? .22 : 0);
                        const prev = candidates.get(value);
                        if (!prev || rank > prev.rank)
                            candidates.set(value, { rank, weakest });
                        if (rank > best) {
                            best = rank;
                            bestWeakest = weakest;
                            result = value;
                            const start = Math.max(0, Math.floor((left - 1) * s)), top = Math.max(0, Math.floor((y - 1) * s));
                            box = { x: start, y: top, width: Math.min(w, Math.ceil(x * s)) - start, height: Math.min(h, Math.ceil((y + 10) * s)) - top };
                        }
                    }
                }
            }
    }
    const text = result === null ? '' : String(result);
    const competing = Math.max(0, ...[...candidates]
        .filter(([n]) => n !== result && !(bestWeakest >= .55 && text.startsWith(String(n))))
        .map(([, entry]) => entry.rank));
    return { value: best >= .62 && best - competing > .024 ? result : null, candidate: result, box, inset, score: best };
}
// Include room for another digit when a count changes length or needs OCR.
export function counterBand(image) {
    const y = Math.floor(image.height * .52);
    return { x: 0, y, width: image.width, height: Math.max(1, Math.ceil(image.height * .94) - y) };
}
// Look for outlined ink on the same baseline, between the proposed end and the
// last complete counter's right edge. Icon art above this band is irrelevant.
export function hasCounterSuffix(image, current, previous) {
    const step = Math.max(1, Math.round(image.width / 34));
    const left = current.x + current.width;
    const right = Math.min(image.width, previous.x + previous.width);
    if (right - left < 3 * step)
        return false;
    let rows = 0;
    for (let y = previous.y + Math.floor(previous.height * .4); y < Math.min(image.height - step, previous.y + previous.height); y++) {
        for (let x = left; x < right; x++) {
            const i = 4 * (y * image.width + x), below = i + 4 * image.width * step, d = image.data;
            if (d[i] > 80 && d[i + 1] > 105 && d[i + 2] > 140 && d[i + 2] - d[i] > 18 && d[below + 2] < 100) {
                if (++rows >= 2)
                    return true;
                break;
            }
        }
    }
    return false;
}
function ocrBox(image) {
    const band = counterBand(image), { width, height, data } = image;
    const step = Math.max(1, Math.round(width / 34));
    let right = 0, bottom = 0;
    for (let y = band.y; y < band.y + band.height; y++)
        for (let x = 1; x < width - 1; x++) {
            const i = 4 * (y * width + x);
            // The lower strokes of the counter are pale blue with a dark outline.
            if (data[i] < 78 || data[i + 2] - data[i] < 20 || data[i + 1] < 100)
                continue;
            const below = i + 4 * step * width;
            if (data[below + 2] < 105) {
                right = Math.max(right, x);
                bottom = Math.max(bottom, y);
            }
        }
    if (!right)
        return band;
    const top = Math.max(0, bottom - 11 * step);
    return { x: 0, y: top, width: Math.min(width, right + 4 * step + 1), height: Math.min(height, bottom + 3 * step + 1) - top };
}
export function inspectCounter(image, previousInset = 0) {
    const compressedValue = compressedCounter(image);
    if (compressedValue !== null)
        return { value: compressedValue, candidate: compressedValue, box: counterBand(image), inset: 0 };
    // Slot pitch includes the bevel and gutter. Match the digit lattice against
    // the key face as well, keeping the full source width to check the last digit.
    const insets = new Set([previousInset, 0, Math.round(image.width * .075)]);
    let accepted;
    let failed;
    for (const inset of insets) {
        const reading = nativeCounter(image, inset);
        if (reading.value !== null) {
            if (!accepted || reading.score > accepted.score)
                accepted = reading;
        }
        else if (!failed || reading.score > failed.score) {
            failed = reading;
        }
    }
    if (accepted) {
        const { score: _, ...reading } = accepted;
        return reading;
    }
    const { score: _, ...fallback } = failed;
    return { ...fallback, box: ocrBox(image) };
}
export function readCounter(image) {
    return inspectCounter(image).value;
}
