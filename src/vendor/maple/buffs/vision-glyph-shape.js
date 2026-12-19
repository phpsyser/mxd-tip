// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
// Remove only sparsely supported protrusions from the classification crop.
// Completeness and ownership still inspect the original untrimmed components.
const pixelsOf = mask => {
    const data = mask.data, length = (mask.rows - 1) * mask.step[0] + mask.cols;
    return data.length >= length ? data : new Uint8Array(data.buffer, data.byteOffset, length);
};
export function glyphCore(mask, box) {
    const data = pixelsOf(mask), stride = mask.step[0], result = { ...box }, on = (x, y) => data[y * stride + x] >= 128;
    for (let n = 0; n < 2; n++) {
        const { x, y, width: w, height: h } = result;
        if (w < 3 || h < 5)
            break;
        const row = yy => { let count = 0; for (let xx = x; xx < x + w; xx++)
            if (on(xx, yy))
                count++; return count; };
        const col = xx => { let count = 0; for (let yy = y; yy < y + h; yy++)
            if (on(xx, yy))
                count++; return count; };
        if (row(y) <= Math.max(1, w * .2) && row(y + 1) >= Math.max(3, row(y) * 2.5)) {
            result.y++;
            result.height--;
            continue;
        }
        if (row(y + h - 1) <= Math.max(1, w * .2) && row(y + h - 2) >= Math.max(3, row(y + h - 1) * 2.5)) {
            result.height--;
            continue;
        }
        if (col(x) <= Math.max(1, h * .12) && col(x + 1) >= Math.max(3, col(x) * 2.5)) {
            result.x++;
            result.width--;
            continue;
        }
        if (col(x + w - 1) <= Math.max(1, h * .12) && col(x + w - 2) >= Math.max(3, col(x + w - 1) * 2.5)) {
            result.width--;
            continue;
        }
        break;
    }
    return result;
}
export function glyphHoles(mask, box, details = false) {
    const data = pixelsOf(mask), stride = mask.step[0], { x, y, width: w, height: h } = box, seen = new Uint8Array(w * h);
    let holes = 0, centerY = 0;
    const on = (xx, yy) => data[(y + yy) * stride + x + xx] >= 128;
    for (let yy = 0; yy < h; yy++)
        for (let xx = 0; xx < w; xx++) {
            const start = yy * w + xx;
            if (seen[start] || on(xx, yy))
                continue;
            const todo = [start];
            seen[start] = 1;
            let edge = false, area = 0, totalY = 0;
            while (todo.length) {
                const i = todo.pop(), cx = i % w, cy = Math.floor(i / w);
                area++;
                totalY += cy + .5;
                if (cx === 0 || cy === 0 || cx === w - 1 || cy === h - 1)
                    edge = true;
                for (const [nx, ny] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]])
                    if (nx >= 0 && ny >= 0 && nx < w && ny < h && !seen[ny * w + nx] && !on(nx, ny)) {
                        seen[ny * w + nx] = 1;
                        todo.push(ny * w + nx);
                    }
            }
            if (!edge && area >= Math.max(2, w * h * .01)) {
                holes++;
                centerY += totalY / area / h;
            }
        }
    return details ? { count: holes, centerY: holes ? centerY / holes : 0 } : holes;
}
