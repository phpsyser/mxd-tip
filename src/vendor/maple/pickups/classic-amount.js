// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import digits from './classic-digits.json';
import fiveSix from './classic-five-six.json';
// Native '+' ink and shadow from the game HUD. Only consulted for disputed OCR digits.
const plusEdges = [
    0, -2, -7, 1, 3, 3, -3, -3, -11, 11, 4, 2, -2, -1, -11, 11, 2, 1,
    -11, -11, -11, 0, -11, -8, 8, 11, 0, 11, 11, 11, 3, 0, -11, 11, 0, 0, 2, 0, -8, 11, -1, -1,
];
const plusNorm = Math.sqrt(plusEdges.reduce((sum, v) => sum + v * v, 0));
export function hasClassicPlus(row) {
    const visual = row.classic;
    if (visual?.type !== 'currency' || !visual.closed)
        return false;
    const { data, width, height } = row.pixels, scale = visual.scale;
    const ink = (p) => Math.min(data[p], data[p + 1], data[p + 2]);
    for (const dy of [0, -1, 1])
        for (const dx of [0, -1, 1]) {
            let dot = 0, energy = 0;
            for (let k = 0; k < plusEdges.length; k++) {
                const x = Math.min(visual.start, Math.ceil(4 * scale)) + Math.round((55 + k % 6) * scale) + dx;
                const y = Math.round((3 + Math.floor(k / 6)) * scale) + dy;
                if (x < 0 || x + 1 >= width || y < 0 || y + 1 >= height)
                    return false;
                const p = 4 * (y * width + x);
                const edge = Math.max(-127, Math.min(127, ink(p) - ink(p + 4 * (width + 1))));
                dot += edge * plusEdges[k];
                energy += edge * edge;
            }
            if (energy > 42 * 18 ** 2 && dot > .68 * plusNorm * Math.sqrt(energy))
                return true;
        }
    return false;
}
function glyphTemplates(bank) {
    return Object.entries(bank).flatMap(([digit, shapes]) => shapes.map(bits => ({
        digit: Number(digit), bits, norm: Math.sqrt(bits.reduce((sum, v) => sum + v * v, 0)),
    })));
}
const templates = glyphTemplates(digits);
const fiveSixTemplates = glyphTemplates(fiveSix);
const largeZeroTemplates = glyphTemplates({ 0: [[
            -2, -6, -13, -13, -7, -1, -1, -8, -15, 3, 9, -1, 5, 5, -13, -6, 19, 8, -6, 5, 8,
            -15, 2, 15, -2, -11, -3, 15, -16, 6, 14, 1, -9, -6, 19, -12, 6, 13, 0, -14, -7, 17,
            -14, 1, 13, -1, -17, -6, 14, -13, -3, 11, -4, -20, -1, 14, -7, -3, 1, -14, -15, 14, 12,
            0, 6, 12, 13, 15, 16, -1,
        ]] });
function scoreGlyph(feature, norm, bank, scores) {
    for (const template of bank) {
        let dot = 0;
        for (let k = 0; k < feature.length; k++)
            dot += feature[k] * template.bits[k];
        scores[template.digit] = Math.max(scores[template.digit], dot / (template.norm * norm));
    }
}
function sample(image, width, x, y) {
    const x0 = Math.floor(x), y0 = Math.floor(y), dx = x - x0, dy = y - y0, i = y0 * width + x0;
    return (image[i] * (1 - dx) + image[i + 1] * dx) * (1 - dy)
        + (image[i + width] * (1 - dx) + image[i + width + 1] * dx) * dy;
}
// The prefix and tray edge independently constrain the number of complete fixed-width digits.
export function classicAmount(image, width, start, top, scale, maxDigits = 3) {
    const length = (width - start) / scale;
    const count = Math.round((length - 69) / 7);
    if (count < 1 || count > maxDigits || Math.abs(length - (69 + 7 * count)) > 2.3)
        return null;
    if (top < 0 || top + 12 * scale + 1 >= image.length / width)
        return null;
    let amount = 0;
    const feature = new Float32Array(70);
    for (let index = 0; index < count; index++) {
        const x0 = start + (62 + index * 7) * scale;
        let norm = 0, i = 0;
        for (let y = 2; y < 12; y++)
            for (let x = 0; x < 7; x++) {
                const v = sample(image, width, x0 + x * scale, top + y * scale)
                    - sample(image, width, x0 + (x + 1) * scale, top + (y + 1) * scale);
                feature[i++] = v;
                norm += v * v;
            }
        const scores = new Float32Array(10);
        const featureNorm = Math.sqrt(norm || 1);
        scoreGlyph(feature, featureNorm, templates, scores);
        if (index > 0 && scale >= 1.5) {
            const scoresForLargeZero = new Float32Array(10);
            scoreGlyph(feature, featureNorm, largeZeroTemplates, scoresForLargeZero);
            // In larger captures, the rounded outline also resembles a six over bright scenery.
            if (scoresForLargeZero[0] >= .90)
                scores[0] = Math.max(scores[0], scoresForLargeZero[0]);
        }
        const best = Math.max(...scores);
        let digit = scores.indexOf(best);
        if (best < .63 || index === 0 && !digit)
            return null;
        scores[digit] = 0;
        const runnerUp = Math.max(...scores);
        if (best - runnerUp < .065) {
            const second = scores.indexOf(runnerUp);
            if (!(digit === 5 && second === 6 || digit === 6 && second === 5))
                return null;
            const originalWinner = digit;
            scores[5] = scores[6] = 0;
            scoreGlyph(feature, featureNorm, fiveSixTemplates, scores);
            digit = scores[5] > scores[6] ? 5 : 6;
            const reviewed = scores[digit];
            scores[digit] = 0;
            // On normalized strokes, 1 - cosine is proportional to squared distance.
            // Require a close match and a clear advantage over every competing digit.
            const competitor = Math.max(digit === originalWinner ? runnerUp : best, ...scores);
            if (reviewed < .95 || 1 - reviewed >= (1 - competitor) / 3)
                return null;
        }
        amount = amount * 10 + digit;
    }
    return amount;
}
// Applied to retained currency crops only. Every nearby alignment is still one source vote.
export function reviewClassicAmount(row) {
    const visual = row.classic;
    if (!visual || !hasClassicPlus(row))
        return;
    const { width, height, data } = row.pixels;
    const start = Math.min(visual.start, Math.ceil(4 * visual.scale));
    const count = Math.round(((width - start) / visual.scale - 69) / 7);
    if (count < 1 || count > 9 || Math.abs((width - start) / visual.scale - (69 + 7 * count)) > 2.3)
        return;
    const x = Math.round(start + 62 * visual.scale);
    const rect = { x, y: 0, width: Math.min(width - x, Math.round(7 * count * visual.scale)), height };
    const white = new Uint8Array(width * height);
    for (let i = 0; i < white.length; i++)
        white[i] = Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    let amount = null;
    for (const ds of [0, -.02, .02, -.04, .04]) {
        const scale = visual.scale + ds;
        for (const dx of [0, -.5, .5, -1, 1])
            for (const top of [0, .5, 1]) {
                const candidate = classicAmount(white, width, Math.min(visual.start, Math.ceil(4 * scale)) + dx, top, scale, count);
                if (candidate === null || String(candidate).length !== count)
                    continue;
                if (amount !== null && amount !== candidate)
                    return { amount: null, rect };
                amount = candidate;
            }
    }
    return { amount, rect };
}
