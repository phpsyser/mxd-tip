// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { createDrawingCanvas, getDrawingContext2d } from '../core/drawing-canvas.js';
// Sample the fixed tray's 12px Han cells, preserving the shadow on bright scenery.
export function nameCells(row, length, stack = false) {
    const { pixels, classic } = row;
    if (!classic?.closed || length < (stack ? 2 : 3) || length > 24)
        return null;
    const cells = new Uint8Array(length * 144);
    const left = stack ? 57 * classic.scale : pixels.width - (7 + length * 12) * classic.scale;
    for (let i = 0; i < cells.length; i++) {
        const x = Math.round(left + (Math.floor(i / 144) * 12 + i % 12) * classic.scale);
        const y = Math.round((1.5 + Math.floor(i % 144 / 12)) * classic.scale);
        if (x < 0 || x >= pixels.width || y >= pixels.height)
            return null;
        const at = (y * pixels.width + x) * 4;
        cells[i] = Math.min(pixels.data[at], pixels.data[at + 1], pixels.data[at + 2]);
    }
    return cells;
}
// Render the candidate independently of the observation. An unavailable/mismatched
// system font must pass the same per-cell tests before it can support a correction.
const references = new Map();
function glyphReference(letter, dark = false) {
    const key = dark ? 'dark:' + letter : letter;
    const cached = references.get(key);
    if (cached)
        return cached;
    const ctx = getDrawingContext2d(createDrawingCanvas(16, 18), { willReadFrequently: true });
    ctx.font = '12px SimSun';
    ctx.fillStyle = dark ? '#555' : '#ccc';
    ctx.fillRect(0, 0, 16, 18);
    ctx.fillStyle = '#111';
    ctx.fillText(letter, 4, 14);
    ctx.fillStyle = '#fff';
    ctx.fillText(letter, 2, 12);
    const pixels = ctx.getImageData(0, 0, 16, 18).data;
    const reference = new Float32Array(144);
    for (let y = 0; y < 12; y++)
        for (let x = 0; x < 12; x++) {
            // Capture resampling softens the bitmap. Apply the same small low-pass filter.
            const i = ((y + 2) * 16 + x + 2) * 4;
            reference[y * 12 + x] = (4 * pixels[i] + pixels[i - 4] + pixels[i + 4] + pixels[i - 64] + pixels[i + 64]) / 8;
        }
    if (references.size >= 128)
        references.clear();
    references.set(key, reference);
    return reference;
}
function correlation(pixels, reference) {
    let a = 0, b = 0, aa = 0, bb = 0, ab = 0;
    for (let i = 0; i < pixels.length; i++) {
        const x = pixels[i], y = reference[i];
        a += x;
        b += y;
        aa += x * x;
        bb += y * y;
        ab += x * y;
    }
    const n = pixels.length, energy = aa - a * a / n;
    return energy < n * 12 ** 2 ? 0 : (ab - a * b / n) / (Math.sqrt(energy * (bb - b * b / n)) || 1);
}
export function catalogGlyphScores(cells, name) {
    return Array.from(name, (letter, i) => correlation(cells.subarray(i * 144, (i + 1) * 144), glyphReference(letter)));
}
export function matchShortStack(names, views) {
    if (!names.length || names.length > 32 || new Set(views.map(v => v.sourceAt)).size < 2)
        return null;
    const votes = views.map(view => {
        if (view.nameText && names.includes(view.nameText))
            return view.nameText;
        const ranked = names.map(name => ({
            name, scores: Array.from(name, (letter, i) => {
                const cell = view.cells.subarray(i * 144, (i + 1) * 144);
                return Math.max(correlation(cell, glyphReference(letter)), correlation(cell, glyphReference(letter, true)));
            }),
        }));
        const winners = ranked.filter(candidate => candidate.scores.every(score => score >= .54) &&
            ranked.every(other => other === candidate || candidate.scores.some((score, i) => other.name[i] !== candidate.name[i] && score >= other.scores[i] + .10)));
        return winners.length === 1 ? winners[0].name : null;
    });
    return votes[0] && votes.every(name => name === votes[0]) ? votes[0] : null;
}
