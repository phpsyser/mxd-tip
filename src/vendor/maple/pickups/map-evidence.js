// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { mapLinePixels } from '../presets/mxdc/map-line.js';
// Keep the full line, including a one-stroke map suffix. Ignore antialiasing near the ink threshold.
export function pickupMapInk(pixels, national) {
    const line = national ? mapLinePixels(pixels) : pixels;
    const ink = new Uint8Array(line.width * line.height);
    let strokes = 0, rows = 0;
    for (let y = 0; y < line.height; y++) {
        let edges = 0;
        for (let x = 0; x < line.width; x++) {
            const p = y * line.width + x, i = p * 4;
            const value = Math.min(line.data[i], line.data[i + 1], line.data[i + 2]);
            ink[p] = value >= 210 ? 2 : value >= 190 ? 1 : 0;
            if (ink[p] === 2) {
                strokes++;
                if (x && !ink[p - 1])
                    edges++;
            }
        }
        if (edges >= 2)
            rows++;
    }
    return rows >= 3 && strokes >= 12 && strokes < ink.length * .65 ? { width: line.width, ink } : null;
}
export function sameMapInk(a, b) {
    if (a.width !== b.width || a.ink.length !== b.ink.length)
        return false;
    for (let i = 0; i < a.ink.length; i++)
        if (Math.abs(a.ink[i] - b.ink[i]) === 2)
            return false;
    return true;
}
