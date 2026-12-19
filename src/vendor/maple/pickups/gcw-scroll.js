// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
function bits(x) {
    x -= (x >>> 1) & 0x55555555;
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}
export function trayInk({ width, height, data }) {
    const pitch = height * (.01815 / .119);
    const rows = [];
    for (let slot = 0; slot < 6; slot++) {
        const center = height * (.0194 / .119) + (5 - slot) * pitch;
        const top = Math.round(center - pitch * .5);
        const end = Math.min(height - 1, Math.round(center + pitch * .5));
        const mask = new Uint32Array(width);
        for (let y = Math.max(1, top); y < end; y++) {
            const bit = 1 << Math.floor((y - top) * 30 / (end - top));
            for (let x = 1, i = 4 * (y * width + 1); x < width - 1; x++, i += 4) {
                const g = data[i + 1];
                if (g < 120 || Math.abs(data[i] - g) > 50 || data[i + 2] > g + 45)
                    continue;
                // High contrast edge against the text's shadow, insensitive to tint.
                if (g - Math.min(data[i + 5], data[i + 1 + 4 * width], data[i + 5 + 4 * width]) > 55)
                    mask[x] = mask[x] | bit;
            }
        }
        let count = 0;
        for (const x of mask)
            count += bits(x);
        rows.push({ mask, count });
    }
    return { width, height, pitch, rows };
}
function overlap(a, b, min) {
    if (Math.min(a.count, b.count) < min)
        return 0;
    let matches = 0;
    for (let x = 0; x < a.mask.length; x++) {
        const u = a.mask[x], v = b.mask[x];
        if (!u || !v)
            continue;
        matches += bits(u & (v | v >>> 1 | v << 1 | v >>> 2 | v << 2))
            + bits(v & (u | u >>> 1 | u << 1 | u >>> 2 | u << 2));
    }
    return matches / (a.count + b.count);
}
// A single repeated value cannot prove a shift. Require two agreeing slots
// and an unambiguous winner over stationary text and alternate alignments.
export function trayMotion(before, current) {
    if (!before || before.width !== current.width || before.height !== current.height)
        return;
    let best = 0, second = 0, winner;
    for (let shift = 0; shift <= 4; shift++) {
        const scores = [];
        let anchors = 0, sum = 0;
        for (let i = shift; i < 6; i++) {
            const score = overlap(before.rows[i - shift], current.rows[i], current.pitch * 3);
            scores[i] = score;
            if (score >= .57) {
                anchors++;
                sum += score - .45;
            }
        }
        if (anchors < 2)
            continue;
        if (sum > best) {
            second = best;
            best = sum;
            winner = { shift, scores };
        }
        else
            second = Math.max(second, sum);
        if (!shift && anchors >= 5 && sum > 2.8)
            break;
    }
    return best - second > .12 ? winner : undefined;
}
