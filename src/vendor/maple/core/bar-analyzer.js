// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { median, toPixelRect } from './geometry.js';
function colorDistance(a, b) {
    return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}
export function analyzeColorBar(image, area, targets, tolerance) {
    const rect = toPixelRect(area, image.width, image.height);
    const rows = [0.28, 0.5, 0.72].map((ratio) => rect.y + Math.floor(rect.height * ratio));
    const results = [];
    for (const y of rows) {
        let lastMatch = -1;
        let matchCount = 0;
        for (let localX = 0; localX < rect.width; localX += 1) {
            const x = rect.x + localX;
            const offset = (y * image.width + x) * 4;
            const pixel = [image.data[offset] ?? 0, image.data[offset + 1] ?? 0, image.data[offset + 2] ?? 0];
            if (targets.some((target) => colorDistance(pixel, target) <= tolerance)) {
                lastMatch = localX;
                matchCount += 1;
            }
        }
        if (lastMatch >= 0 && matchCount >= Math.max(2, rect.width * 0.02)) {
            results.push(Math.min(1, Math.max(0, (lastMatch + 1) / rect.width)));
        }
    }
    const value = median(results);
    const spread = value === null ? 1 : Math.max(...results.map((entry) => Math.abs(entry - value)));
    return {
        ratio: value,
        confidence: value === null ? 0 : Math.max(0, (results.length / rows.length) * (1 - spread * 5)),
        scanlines: results,
    };
}
