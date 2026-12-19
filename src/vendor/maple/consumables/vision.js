// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
export const slotNames = {
    keyboard: ['Shift', 'Ins', 'Home', 'PgUp', 'Ctrl', 'Del', 'End', 'PgDn'],
    keyboard12: ['1', '2', '3', '4', 'Ctrl', 'Shift', 'PgUp', 'Home', 'Del', 'End', 'PgDn', 'Ins'],
    controller: ['◀ 1', '▲ 1', '▼ 1', '▶ 1', '◀ 2', '▲ 2', '▼ 2', '▶ 2'],
};
const pad = [[0, .5], [1, 0], [1, 1], [2, .5], [3, .5], [4, 0], [4, 1], [5, .5]];
export function slotRect(layout, region, index) {
    const [col, row] = layout === 'controller' ? pad[index] : [index % 4, Math.floor(index / 4)];
    const w = region.width / (layout === 'controller' ? 6 : 4), h = region.height / (layout === 'keyboard12' ? 3 : 2);
    return { x: region.x + col * w, y: region.y + row * h, width: w, height: h };
}
export function suggestedBar(layout) {
    if (layout === 'controller')
        return { x: .641, y: .824, width: .151, height: .088 };
    return { x: .887, y: layout === 'keyboard12' ? .761 : .806, width: .104, height: layout === 'keyboard12' ? .135 : .09 };
}
export function actualSlot(bar, config, slot) {
    return config.slots[slot]?.rect ?? slotRect(bar.layout, config.region ?? bar.region, slot);
}
// Scan the bottom of the game for the four blue and two red HUD buttons. The
// button pitch measures in-game UI scale independently of video or monitor size.
function hasKeyboardRowAbove(image, region) {
    const { width, height, data } = image;
    const rowHeight = region.height * height / 2, slotWidth = region.width * width / 4;
    const top = region.y * height - rowHeight;
    if (top < 0)
        return false;
    const light = (x, y) => {
        const i = 4 * (Math.round(y) * width + Math.round(x));
        return Math.min(data[i], data[i + 1], data[i + 2]);
    };
    // A third row repeats the light key faces and dark vertical dividers at the
    // measured pitch. A bright patch of scenery alone has no such dividers.
    let aligned = 0;
    for (let col = 0; col < 4; col++) {
        const left = region.x * width + col * slotWidth;
        let contrast = 0;
        for (const dy of [.16, .28, .54, .72]) {
            const y = top + rowHeight * dy;
            contrast += light(left + .15 * slotWidth, y) + light(left + .82 * slotWidth, y)
                - light(left + .02 * slotWidth, y) - light(left + .96 * slotWidth, y);
        }
        if (contrast / 8 > 38)
            aligned++;
    }
    return aligned >= 3;
}
export function locateBar(image, cropped = false) {
    const { width: w, height: h, data } = image;
    const rgb = (x, y) => 4 * (Math.round(y) * w + Math.round(x));
    function color(i) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (r > 125 && g < 100 && b < 125 && r - g > 75)
            return 2;
        return b > 115 && b - r > 65 && g > 54 ? 1 : 0;
    }
    for (let y = h - 1; y >= (cropped ? 0 : h * .65); y--) {
        let runs = [], start = cropped ? 0 : Math.floor(w * .40), last = 0;
        for (let x = start; x < w; x++) {
            const c = color(rgb(x, y));
            if (c === last)
                continue;
            if (last && x - start >= 6) {
                runs.push({ c: last, mid: (start + x - 1) / 2, length: x - start });
                if (runs.length > 6)
                    runs.shift();
                if (runs.length === 6 && runs.every((r, i) => r.c === (i < 4 ? 1 : 2))) {
                    const right = runs[5].mid, pitch = (right - runs[0].mid) / 5;
                    if (pitch >= 10 && pitch <= 120 && runs.every((r, i) => Math.abs(right - (5 - i) * pitch - r.mid) < pitch * .10 && r.length > pitch * .52)) {
                        const candidates = [];
                        for (const layout of ['keyboard', 'controller']) {
                            const [dx, dy, bw, bh] = layout === 'controller' ? [-6.32, -3.08, 6.92, 2.27] : [-4.12, -3.18, 4.45, 2.18];
                            const region = { x: (right + pitch * dx) / w, y: (y + pitch * dy) / h, width: pitch * bw / w, height: pitch * bh / h };
                            if (region.x < 0 || region.y < 0 || region.x + region.width > 1 || region.y + region.height > 1)
                                continue;
                            // White upper corners and the dark outer frame distinguish the rectangular grid from the two crosses.
                            let score = 0;
                            for (let slot = 0; slot < 8; slot++) {
                                const r = slotRect(layout, region, slot);
                                for (const fx of [.15, .35, .7, .84]) {
                                    const i = rgb((r.x + r.width * fx) * w, (r.y + r.height * .15) * h);
                                    score += Math.min(data[i], data[i + 1], data[i + 2]) / 255;
                                    const j = rgb((r.x + r.width * fx) * w, (r.y + r.height * .02) * h);
                                    score += (255 - Math.max(data[j], data[j + 1], data[j + 2])) / 255;
                                }
                            }
                            candidates.push({ bar: { layout, region }, score });
                        }
                        candidates.sort((a, b) => b.score - a.score);
                        const best = candidates[0];
                        if (best && best.score > 32) {
                            const bar = best.bar;
                            if (bar.layout === 'keyboard' && hasKeyboardRowAbove(image, bar.region)) {
                                const { x, y, width, height } = bar.region;
                                return { layout: 'keyboard12', region: { x, y: y - height / 2, width, height: height * 1.5 } };
                            }
                            return bar;
                        }
                    }
                }
            }
            start = x;
            last = c;
        }
    }
    return null;
}
export function signature(image) {
    const result = [];
    for (let y = 0; y < 5; y++)
        for (let x = 0; x < 8; x++) {
            const i = 4 * (Math.floor((.10 + .11 * x) * image.width) + image.width * Math.floor((.14 + .105 * y) * image.height));
            result.push(image.data[i], image.data[i + 1], image.data[i + 2]);
        }
    return result;
}
export function signatureDistance(a, b) {
    if (a.length !== b.length || !a.length)
        return Infinity;
    return a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
}
// A cropped screenshot can end above the counter and include opaque slot background.
// Align the crop inside the slot and require matching detail above the digits.
export function croppedIconError(slot, icon) {
    let best = Infinity;
    for (const fraction of [.50, .65, .80, .95]) {
        const width = slot.width * fraction, height = width * icon.height / icon.width;
        for (const cx of [.46, .53, .6])
            for (const cy of [.40, .48, .56]) {
                let error = 0, sum = 0, squares = 0, n = 0;
                for (let y = 0; y < 8; y++)
                    for (let x = 0; x < 8; x++) {
                        const u = (x + .5) / 8, v = (y + .5) / 8;
                        const sx = Math.floor(slot.width * cx + (u - .5) * width), sy = Math.floor(slot.height * cy + (v - .5) * height);
                        if (sx < 1 || sx >= slot.width - 1 || sy < slot.height * .1 || sy > slot.height * .7)
                            continue;
                        const a = 4 * (Math.floor(v * icon.height) * icon.width + Math.floor(u * icon.width)), b = 4 * (sy * slot.width + sx);
                        if (icon.data[a + 3] < 220)
                            continue;
                        const luminance = (icon.data[a] + icon.data[a + 1] + icon.data[a + 2]) / 3;
                        sum += luminance;
                        squares += luminance * luminance;
                        n++;
                        for (let c = 0; c < 3; c++)
                            error += Math.abs(icon.data[a + c] - slot.data[b + c]);
                    }
                if (n >= 24 && squares / n - (sum / n) ** 2 > 320)
                    best = Math.min(best, error / (3 * n));
            }
    }
    return best;
}
// Booklet sprites have transparent padding and are bottom-aligned in a key.
// Compare the opaque part above the counter, allowing small HUD alignment differences.
export function iconError(slot, icon) {
    let best = Infinity;
    for (const size of [.85, .95, 1.04])
        for (const dx of [-.045, .045])
            for (const dy of [-.04, .04]) {
                const scale = slot.width * size / 32;
                let sum = 0, n = 0;
                for (let y = 0; y < icon.height; y += 2)
                    for (let x = 0; x < icon.width; x += 2) {
                        const i = (y * icon.width + x) * 4;
                        if (icon.data[i + 3] < 220)
                            continue;
                        const sx = Math.round(slot.width * (.5 + dx) + (x - icon.width / 2) * scale);
                        const sy = Math.round(slot.height * (.93 + dy) + (y - icon.height) * scale);
                        if (sy < slot.height * .1 || sy > slot.height * .70 || sx < 1 || sx >= slot.width - 1)
                            continue;
                        // A downscaled video can move a one-pixel outline into the neighbouring texel.
                        let distance = 120;
                        const radius = Math.max(1, Math.round(slot.width / 45));
                        const center = sy * slot.width + sx;
                        for (let neighbor = 0; neighbor < 5; neighbor++) {
                            const offset = neighbor === 1 ? -radius : neighbor === 2 ? radius : neighbor === 3 ? -radius * slot.width : neighbor === 4 ? radius * slot.width : 0;
                            const j = (center + offset) * 4;
                            const delta = (Math.abs(icon.data[i] - slot.data[j]) + Math.abs(icon.data[i + 1] - slot.data[j + 1]) + Math.abs(icon.data[i + 2] - slot.data[j + 2])) / 3;
                            distance = Math.min(distance, delta);
                        }
                        sum += distance;
                        n++;
                    }
                if (n >= 8)
                    best = Math.min(best, sum / n);
            }
    return best;
}
