// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
// Source pixels, not desktop resolution or devicePixelRatio, define the search scale.
export const SCALE_RATIO = 2 ** (1 / 8);
export const MIN_ICON_SIZE = 12;
// Leave time for panel/number evidence and delivery within the 250 ms budget.
export const SEARCH_BUDGET_MS = 150;
const masks = [[.4, [3, 3, 29, 14]], [.35, [14, 13, 29, 23]], [.25, [17, 23, 29, 29]]];
const round = value => { const floor = Math.floor(value); return value - floor === .5 ? floor + floor % 2 : Math.round(value); };
export function searchScales(width, height, preferred = 32, ratio = SCALE_RATIO) {
    const maximum = Math.min(width, height), values = new Set();
    for (let size = MIN_ICON_SIZE; size < maximum; size *= ratio)
        values.add(Math.round(size));
    if (maximum >= MIN_ICON_SIZE) {
        values.add(maximum);
        values.add(Math.min(maximum, Math.max(MIN_ICON_SIZE, Math.round(preferred))));
    }
    return [...values].sort((a, b) => Math.abs(Math.log(a / preferred)) - Math.abs(Math.log(b / preferred)) || a - b);
}
/** Tiles overlap by an entire icon, including room for scale refinement. */
export function searchTiles(width, height, size) {
    const edge = Math.ceil(size * 6), overlap = Math.ceil(size * 1.3), step = edge - overlap;
    const xs = [], ys = [];
    for (let x = Math.max(0, width - edge);; x = Math.max(0, x - step)) {
        xs.push(x);
        if (!x)
            break;
    }
    for (let y = 0;; y += step) {
        ys.push(y);
        if (y + edge >= height)
            break;
    }
    return ys.flatMap(y => xs.map(x => ({ x, y, width: Math.min(edge, width - x), height: Math.min(edge, height - y), size })));
}
export function overlap(a, b) {
    const area = Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1])) * Math.max(0, Math.min(a[2] + a[3], b[2] + b[3]) - Math.max(a[2], b[2]));
    return area / Math.max(1, a[3] ** 2 + b[3] ** 2 - area);
}
export class BuffTemplateCache {
    constructor(cv, icons, regions = masks, smoothing = 0) {
        this.regions = regions;
        this.smoothing = smoothing;
        this.cv = cv;
        this.sources = new Map();
        this.alpha = new Map();
        this.sourceAlpha = new Map();
        this.entries = new Map();
        this.bytes = 0;
        for (const icon of icons) {
            const rgba = cv.matFromArray(icon.height, icon.width, cv.CV_8UC4, icon.pixels), rgb = new cv.Mat();
            const side = Math.max(icon.width, icon.height), square = new cv.Mat(), mask = new cv.Mat(), channels = new cv.MatVector();
            cv.split(rgba, channels);
            const channel = channels.get(3);
            const left = Math.floor((side - icon.width) / 2), top = Math.floor((side - icon.height) / 2);
            cv.copyMakeBorder(channel, mask, top, side - icon.height - top, left, side - icon.width - left, cv.BORDER_CONSTANT, new cv.Scalar(0));
            channel.delete();
            channels.delete();
            const normalized = new cv.Mat();
            cv.resize(mask, normalized, new cv.Size(32, 32), 0, 0, cv.INTER_AREA);
            this.alpha.set(icon.id, Array.from(normalized.data));
            this.sourceAlpha.set(icon.id, mask);
            normalized.delete();
            for (let i = 0; i < rgba.data.length; i += 4) {
                const a = rgba.data[i + 3] / 255;
                for (let c = 0; c < 3; c++)
                    rgba.data[i + c] = Math.round(rgba.data[i + c] * a + 255 * (1 - a));
            }
            cv.copyMakeBorder(rgba, square, top, side - icon.height - top, left, side - icon.width - left, cv.BORDER_CONSTANT, new cv.Scalar(255, 255, 255, 255));
            cv.cvtColor(square, rgb, cv.COLOR_RGBA2RGB);
            square.delete();
            rgba.delete();
            this.sources.set(icon.id, rgb);
        }
    }
    get(id, size) {
        const key = `${id}:${size}`, cached = this.entries.get(key);
        if (cached) {
            this.entries.delete(key);
            this.entries.set(key, cached);
            return cached;
        }
        const cv = this.cv, rgb = this.sources.get(id), scaled = new cv.Mat(), g8 = new cv.Mat(), gray = new cv.Mat(), dx = new cv.Mat(), regions = [];
        try {
            cv.resize(rgb, scaled, new cv.Size(size, size), 0, 0, cv.INTER_AREA);
            if (this.smoothing)
                cv.GaussianBlur(scaled, scaled, new cv.Size(this.smoothing, this.smoothing), 0, 0, cv.BORDER_REPLICATE);
            cv.cvtColor(scaled, g8, cv.COLOR_RGB2GRAY);
            g8.convertTo(gray, cv.CV_32F);
            cv.Sobel(gray, dx, cv.CV_32F, 1, 0, 3);
            for (const [weight, rect] of this.regions) {
                const [x, y, endx, endy] = rect.map(v => round(size * v / 32));
                const g = gray.roi(new cv.Rect(x, y, endx - x, endy - y)), d = dx.roi(new cv.Rect(x, y, endx - x, endy - y));
                regions.push({ weight, x, y, gray: g.clone(), dx: d.clone() });
                g.delete();
                d.delete();
            }
            const color = size === 32 ? [] : null, weights = size === 32 ? [] : null;
            if (color)
                for (let y = 0; y < 32; y++)
                    for (let x = 0; x < 32; x++)
                        if ((y >= 3 && y < 14 && x >= 3 && x < 29) || (y >= 13 && y < 23 && x >= 14 && x < 29) || (y >= 23 && y < 29 && x >= 17 && x < 29)) {
                            const i = (y * 32 + x) * 3;
                            color.push(scaled.data[i] / 255, scaled.data[i + 1] / 255, scaled.data[i + 2] / 255);
                            weights.push(...Array(3).fill(this.alpha.get(id)[y * 32 + x] / 255));
                        }
            const bytes = regions.reduce((n, r) => n + r.gray.rows * r.gray.cols * 8, 0), entry = { size, regions, bytes, color, weights };
            // Oversized features are scratch memory, never retained by the bounded LRU.
            if (bytes > 32 * 1024 * 1024)
                return { ...entry, scratch: true };
            while (this.entries.size && (this.entries.size >= 128 || this.bytes + bytes > 32 * 1024 * 1024))
                this.remove(this.entries.keys().next().value);
            this.entries.set(key, entry);
            this.bytes += bytes;
            return entry;
        }
        catch (error) {
            for (const r of regions) {
                r.gray.delete();
                r.dx.delete();
            }
            throw error;
        }
        finally {
            scaled.delete();
            g8.delete();
            gray.delete();
            dx.delete();
        }
    }
    release(entry) { if (entry.scratch)
        for (const r of entry.regions) {
            r.gray.delete();
            r.dx.delete();
        } }
    remove(key) { const entry = this.entries.get(key); if (!entry)
        return; for (const r of entry.regions) {
        r.gray.delete();
        r.dx.delete();
    } this.bytes -= entry.bytes; this.entries.delete(key); }
    clear() { for (const key of this.entries.keys())
        this.remove(key); }
    dispose() { this.clear(); for (const source of this.sources.values())
        source.delete(); this.sources.clear(); for (const mask of this.sourceAlpha.values())
        mask.delete(); this.sourceAlpha.clear(); }
}
