// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
// Native getImageData buffers and row boundaries are four-byte aligned.
export function samePixelBand(a, b, top = 0, bottom = a.height) {
    if (a.width !== b.width || a.height !== b.height)
        return false;
    const start = top * a.width * 4;
    const length = (bottom - top) * a.width;
    const left = new Uint32Array(a.data.buffer, a.data.byteOffset + start, length);
    const right = new Uint32Array(b.data.buffer, b.data.byteOffset + start, length);
    for (let i = 0; i < length; i++)
        if (left[i] !== right[i])
            return false;
    return true;
}
