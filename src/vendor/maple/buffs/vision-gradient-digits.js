// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import bank from './gradient-digit-bank.json' with { type: 'json' };
import { contains, intersects, matByteView } from './vision-number-regions.js';
const HEIGHT = 11;
const WIDTH = 8;
const NARROW_WIDTH = 5;
const narrowStem = Array.from({ length: 9 }, (_, row) => (row === 1 ? [0, 1, 2, 3, 4] : [2, 3, 4]).map(col => (row + 1) * WIDTH + col)).flat();
function normalize(pixels, positions) {
    let mean = 0;
    for (const i of positions)
        mean += pixels[2 * i];
    mean /= positions.length;
    const vector = new Float32Array(positions.length * 2);
    let energy = 0;
    for (let index = 0; index < positions.length; index++) {
        const i = positions[index];
        const red = pixels[2 * i] - mean;
        const warm = positions === narrowStem ? 0 : .3 * pixels[2 * i + 1];
        vector[2 * index] = red;
        vector[2 * index + 1] = warm;
        energy += red * red + warm * warm;
    }
    const length = Math.sqrt(energy) || 1;
    for (let i = 0; i < vector.length; i++)
        vector[i] /= length;
    return vector;
}
const allPixels = Array.from({ length: WIDTH * HEIGHT }, (_, i) => i);
const references = bank.references.map(({ rows }) => normalize(rows.flat(), allPixels));
const narrowOne = normalize(bank.references[1].rows.flat(), narrowStem);
function similarity(a, b) {
    let score = 0;
    for (let i = 0; i < a.length; i++)
        score += a[i] * b[i];
    return score;
}
function warmStrokes(pixels, x, y, width) {
    let upper = 0, lower = 0;
    for (let row = 1; row < HEIGHT; row++)
        for (let col = 0; col < width; col++) {
            const i = ((y + row) * 32 + x + col) * 3;
            const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
            if (row < 5)
                upper += Number(r >= 125 && r - b >= 25 && g - b >= 8);
            else
                lower += Number(r >= 80 && r - b >= 20 && r - g >= 20);
        }
    return { upper, lower };
}
function glyphPixels(pixels, x, y) {
    const patch = new Uint8Array(WIDTH * HEIGHT * 2);
    for (let row = 0; row < HEIGHT; row++)
        for (let col = 0; col < WIDTH; col++) {
            const i = ((y + row) * 32 + x + col) * 3;
            const j = (row * WIDTH + col) * 2;
            patch[j] = pixels[i];
            patch[j + 1] = Math.max(0, pixels[i] - pixels[i + 2]);
        }
    return patch;
}
export function readGradientDigits(rgb, box, visibleSource, neighbors, previous, deadline, clippedLegacy) {
    const [, left, top, size] = box;
    const scale = size / 32;
    const area = { x: left, y: top + 18 * scale, width: 21 * scale, height: 13 * scale };
    if (!contains({ x: 0, y: 0, width: rgb.cols, height: rgb.rows }, area)
        || visibleSource && !contains(visibleSource, area)
        || neighbors.some(([, x, y, width]) => intersects(area, { x, y, width, height: width })))
        return { reason: 'digit-area-unavailable' };
    const stride = rgb.step[0], source = matByteView(rgb, 3);
    const pixels = new Uint8Array(32 * 32 * 3);
    for (let y = 18; y <= 30; y++)
        for (let x = 0; x <= 20; x++) {
            const index = Math.floor(top + (y + .5) * scale) * stride + Math.floor(left + (x + .5) * scale) * 3;
            const target = (y * 32 + x) * 3;
            pixels[target] = source[index];
            pixels[target + 1] = source[index + 1];
            pixels[target + 2] = source[index + 2];
        }
    const colors = warmStrokes(pixels, 0, 19, 20);
    if (colors.upper < 3)
        return { reason: 'no-gradient-strokes' };
    const candidates = new Map();
    const offer = (candidate, score, glyphs, x, y) => {
        if (score > (candidates.get(candidate)?.score ?? -Infinity))
            candidates.set(candidate, { candidate, score, glyphs, x, y });
    };
    const classify = (patch, narrow = false) => {
        const vector = normalize(patch, allPixels);
        const scores = references.map(ref => similarity(vector, ref));
        if (narrow)
            scores[1] = similarity(normalize(patch, narrowStem), narrowOne);
        return scores;
    };
    const hasGradient = colors => colors.upper >= 3 && colors.lower >= 2;
    const incomplete = /incomplete|tens-digit-conflict/.test(previous.reason ?? '') || previous.complete === false;
    for (const y of [19, 18, 20])
        for (const x of [1, 2, 0, 3]) {
            if (performance.now() >= deadline)
                return { reason: 'search-budget' };
            const first = glyphPixels(pixels, x, y);
            const firstColors = warmStrokes(pixels, x, y, WIDTH);
            if (firstColors.upper < 3)
                continue;
            const scores = classify(first, true);
            for (const width of [WIDTH, NARROW_WIDTH]) {
                const narrow = width === NARROW_WIDTH;
                const next = x + width;
                const secondColors = warmStrokes(pixels, next, y, WIDTH);
                const tens = (narrow ? [1] : hasGradient(firstColors) ? [2, 3, 4, 5] : [])
                    .filter(digit => scores[digit] >= (narrow ? .89 : .76));
                if (tens.length && hasGradient(secondColors)) {
                    const second = classify(glyphPixels(pixels, next, y));
                    for (const digit of tens) {
                        for (const [unit, score] of second.entries()) {
                            if (score >= .76)
                                offer(digit * 10 + unit, (scores[digit] + score) / 2, [
                                    { digit, score: scores[digit], x, width }, { digit: unit, score, x: next, width: WIDTH }
                                ], x, y);
                        }
                    }
                }
                // Missing or weak trailing ink can be a second digit. Only clean slots
                // may provide a single glyph, and never after a legacy completeness veto.
                if (incomplete || secondColors.upper + secondColors.lower >= 3
                    || !narrow && !hasGradient(firstColors))
                    continue;
                const digits = narrow ? [1] : [0, 2, 3, 4, 5, 6, 7, 8, 9];
                for (const digit of digits) {
                    if (scores[digit] >= (narrow ? .92 : .88))
                        offer(digit, scores[digit], [{ digit, score: scores[digit], x, width }], x, y);
                }
            }
        }
    const [best, alternative] = [...candidates.values()].sort((a, b) => b.score - a.score);
    if (!best)
        return { reason: 'weak-gradient-glyphs' };
    const margin = best.score - (alternative?.score ?? .76);
    const toBox = (x, width) => [left + x * scale, top + best.y * scale, width * scale, HEIGHT * scale];
    const glyphs = best.glyphs.map(({ digit, score, x, width }) => ({ digit, score, box: toBox(x, width) }));
    const digitBox = toBox(best.x, best.glyphs.reduce((sum, glyph) => sum + glyph.width, 0));
    if (best.score < .84 || margin < .04)
        return { reason: 'ambiguous-gradient-glyphs', ...best, glyphs, margin };
    if (clippedLegacy && best.candidate !== previous.candidate) {
        const unit = best.glyphs[1];
        const [x, y, width, height] = previous.digitBox;
        const bottom = Math.ceil((y + height - top) / scale);
        let unseenStrokes = 0;
        if (unit && best.score >= .9 && intersects({ x, y, width, height }, { x: digitBox[0], y: digitBox[1], width: digitBox[2], height: digitBox[3] })) {
            for (let row = Math.max(bottom, best.y + 5); row < best.y + HEIGHT; row++) {
                for (let col = unit.x; col < unit.x + unit.width; col++) {
                    const index = (row * 32 + col) * 3;
                    const r = pixels[index], g = pixels[index + 1], b = pixels[index + 2];
                    unseenStrokes += Number(r >= 80 && r - b >= 20 && r - g >= 20);
                }
            }
        }
        if (unseenStrokes < 3)
            return { reason: 'legacy-glyph-conflict', glyphs };
    }
    if (incomplete && previous.digitBox) {
        const [x, y, width, height] = previous.digitBox;
        const [gx, gy, gw, gh] = digitBox;
        if (!intersects({ x, y, width, height }, { x: gx, y: gy, width: gw, height: gh })
            || Math.abs(y + height - gy - gh) > 5 * scale || x + width > gx + gw + 4 * scale)
            return { reason: 'gradient-glyphs-outside-original-region', glyphs };
    }
    return { read: { candidate: best.candidate, value: best.candidate, score: best.score, margin, complete: true,
            usable: true, digitBox, glyphs, visibility: 'visible', visibilityReason: 'digit-evidence',
            source: 'glyph', reason: 'gradient-glyph-evidence', classifier: 'gradient-glyphs', candidateSources: ['gradient-glyphs'],
            progress: previous.progress } };
}
