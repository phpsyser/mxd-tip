// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
// Native classic HUD masks, one row per cell. A few slots repeat the
// middle column when the game stretches the original 5-column bitmap.
const digits = [
    [14, 17, 17, 17, 17, 17, 17, 14],
    [4, 12, 4, 4, 4, 4, 4, 4],
    [14, 17, 1, 2, 2, 4, 8, 31],
    [14, 17, 1, 6, 6, 1, 17, 14],
    [2, 6, 10, 18, 18, 31, 2, 2],
    [31, 16, 16, 14, 14, 1, 17, 14],
    [14, 17, 16, 30, 30, 17, 17, 14],
    [31, 1, 1, 1, 1, 2, 4, 4],
    [14, 17, 17, 14, 14, 17, 17, 14],
    [14, 17, 17, 15, 15, 1, 17, 14],
];
const wideDigits = digits.map(rows => rows.map(row => ((row & 28) << 1) | (row & 7)));
const label = [0x3f413e, 0x3e673f, 0x303e33, 0x303e33, 0x303e33, 0x3e183f, 0x3e3e3e, 0x303e30, 0x3e6730, 0x3f4530];
const percent = [65, 162, 68, 24, 24, 34, 69, 130];
const integerSlots = [32, 38, 44, 51, 57, 63];
const percentageSlots = [73, 79, 89, 95];
function differences(rows, template) {
    let count = 0;
    for (let i = 0; i < rows.length; i++) {
        let bits = rows[i] ^ template[i];
        while (bits) {
            bits &= bits - 1;
            count++;
        }
    }
    return count;
}
/** A second, pixel-only witness. Only the verified 2x, six-digit layout
 * with two integer percent digits is enabled. Coordinates are local to the
 * owned ROI. No OCR value, previous frame, or level table enters this read. */
export function readClassicExpGlyphs(image) {
    const { data, width, height } = image;
    const scale = 2, stride = width * 4;
    if (width < 112 * scale || height < 10 * scale || width * height > 160_000)
        return { status: 'unsupported' };
    const white = (i) => Math.min(data[i], data[i + 1], data[i + 2]);
    const cell = (i) => (white(i) + white(i + 4) + white(i + stride) + white(i + stride + 4)) / 4;
    const green = (i) => data[i + 1] >= 140 && data[i + 1] - data[i + 2] >= 25;
    let origin = -1;
    // Search for the two lime stems and their inward caps. Check the open
    // interiors too, so a filled bar or an overlay cannot supply the anchors.
    for (let y = 0; y <= height - 20; y++)
        for (let x = 0; x <= width - 224; x++) {
            const p = y * stride + x * 4, left = p + 140 * 4, right = p + 222 * 4;
            if (!green(left) || !green(right) || white(p) < 160 || x && white(p - 4) > 160
                || y && white(p - stride) > 160)
                continue;
            let intact = true;
            for (let row = 0; row < 20 && intact; row++) {
                const l = left + row * stride, r = right + row * stride;
                const cap = row < 2 || row >= 18;
                intact = data[l + 1] > 145 && data[r + 1] > 145
                    && (data[l + 9] > 140) === cap && (data[r - 7] > 140) === cap;
            }
            if (!intact)
                continue;
            if (origin !== -1)
                return { status: 'ambiguous' };
            origin = p;
        }
    if (origin < 0)
        return { status: 'unsupported' };
    const mask = (offset, columns, rows = 8, threshold = 170) => {
        const result = [];
        for (let row = 0; row < rows; row++) {
            let bits = 0;
            const start = origin + scale * (row * stride + offset * 4);
            for (let col = 0; col < columns; col++)
                bits = bits * 2 + Number(cell(start + col * scale * 4) >= threshold);
            result.push(bits);
        }
        return result;
    };
    if (differences(mask(0, 22, 10), label) > 8 || differences(mask(101, 8), percent)
        || differences(mask(85, 4, 8, 150), [0, 0, 0, 0, 0, 8, 12, 0])
        || mask(22, 10).some(Boolean) || [32, 51, 73, 91].some(start => mask(start, 19, 10).slice(8).some(Boolean))) {
        return { status: 'incomplete' };
    }
    function read(slots) {
        let value = 0;
        for (const offset of slots) {
            const wide = offset === 44 || offset === 63;
            const rows = mask(offset, wide ? 6 : 5);
            const bank = wide ? wideDigits : digits;
            // Exact foreground and background, with a margin to every runner-up.
            // Even a one-cell repair could turn a damaged 8 into a 6 or a 9.
            const errors = bank.map(template => differences(rows, template));
            const index = errors.indexOf(0);
            if (index < 0 || errors.some((n, i) => i !== index && n < 2)
                || mask(offset + (wide ? 6 : 5), 1).some(Boolean))
                return null;
            value = value * 10 + index;
        }
        return value;
    }
    const absolute = read(integerSlots), hundredths = read(percentageSlots);
    if (absolute === null || absolute < 100000 || hundredths === null)
        return { status: 'incomplete' };
    return { status: 'read', absolute, hundredths, x: origin % stride / 4, y: Math.floor(origin / stride) };
}
