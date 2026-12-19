// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
/** Select pixels before OCR: merged OCR paragraphs must never become job names. */
export function prepareJobLine(prepared, expected) {
    const { source, sourceRect } = prepared;
    let start = 0, end = source.height;
    if (expected) {
        if (sourceRect.x >= expected.x + expected.width || sourceRect.x + sourceRect.width <= expected.x)
            return null;
        start = Math.max(0, Math.floor((expected.y - sourceRect.y) / sourceRect.height * source.height));
        end = Math.min(source.height, Math.ceil((expected.y + expected.height - sourceRect.y) / sourceRect.height * source.height));
        if (end - start < 3)
            return null;
    }
    const bands = [];
    let active;
    for (let y = start; y < end; y++) {
        let bright = 0;
        for (let x = 0; x < source.width; x++) {
            const i = (y * source.width + x) * 4;
            const r = source.data[i], g = source.data[i + 1], b = source.data[i + 2];
            if (Math.min(r, g, b) > 160 && Math.max(r, g, b) - Math.min(r, g, b) < 75)
                bright++;
        }
        // Ignore long window borders and bright backgrounds, retain glyph scanlines.
        if (bright >= 2 && bright < source.width * .7) {
            if (!active || y - active.bottom > 2) {
                active = { top: y, bottom: y };
                bands.push(active);
            }
            else
                active.bottom = y;
        }
    }
    const line = bands.find(band => band.bottom - band.top >= 3);
    if (!line)
        return null;
    const top = Math.max(start, line.top - 1), bottom = Math.min(end, line.bottom + 2);
    const height = bottom - top;
    const data = new Uint8ClampedArray(source.width * height * 4);
    data.set(source.data.subarray(top * source.width * 4, bottom * source.width * 4));
    const image = new ImageData(data, source.width, height);
    return {
        source: image, processed: image,
        sourceRect: { ...sourceRect, y: sourceRect.y + top / source.height * sourceRect.height, height: height / source.height * sourceRect.height },
        transform: { contentX: 0, contentY: 0, contentWidth: source.width, contentHeight: height },
    };
}
