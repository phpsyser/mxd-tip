// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { glyphCore } from './vision-glyph-shape.js';
// Mat.data on an ROI can expose only total()*channels bytes, although its
// parent row stride spans more memory. Extend the view within the WASM heap.
export const matByteView = (mat, channels) => {
    const data = mat.data, length = (mat.rows - 1) * mat.step[0] + mat.cols * channels;
    return data.length >= length ? data : new Uint8Array(data.buffer, data.byteOffset, length);
};
const rect = b => ({ x: b[0], y: b[1], width: b[2], height: b[3] });
export const contains = (a, b) => b.x >= a.x && b.y >= a.y && b.x + b.width <= a.x + a.width && b.y + b.height <= a.y + a.height;
export const intersects = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
export const sameDigitBox = (a, b) => {
    if (!a || !b)
        return false;
    const [ax, ay, aw, ah] = a, [bx, by, bw, bh] = b;
    const overlap = Math.max(0, Math.min(ax + aw, bx + bw) - Math.max(ax, bx)) * Math.max(0, Math.min(ay + ah, by + bh) - Math.max(ay, by));
    return overlap / (aw * ah + bw * bh - overlap) >= .65;
};
const bounds = (rgb, r) => ({ x: Math.max(0, Math.floor(r.x)), y: Math.max(0, Math.floor(r.y)), width: Math.min(rgb.cols, Math.ceil(r.x + r.width)) - Math.max(0, Math.floor(r.x)), height: Math.min(rgb.rows, Math.ceil(r.y + r.height)) - Math.max(0, Math.floor(r.y)) });
const aligned = (a, b) => Math.abs(a.y + a.height - b.y - b.height) <= Math.max(2, a.height * .18) && Math.abs(a.height - b.height) <= Math.max(2, a.height * .25);
const adjacent = (a, b) => b.x >= a.x + a.width && b.x - a.x - a.width <= Math.max(a.height, b.height) * .6 && aligned(a, b);
/** Searches pixels and classifies complete groups; no server or time prediction. */
export class BuffDigitRegions {
    constructor(cv, reader) { this.cv = cv; this.reader = reader; }
    searchArea(rgb, box, region) {
        const [, x, y, s] = box;
        return bounds(rgb, region ?? { x: x - s * .5, y: y - s * .5, width: s * 2, height: s * 2 });
    }
    mask(rgb, area, size, method, weak = false) {
        const cv = this.cv;
        if (method.kind === 'gray') {
            const roi = rgb.roi(new cv.Rect(area.x, area.y, area.width, area.height)), gray = new cv.Mat();
            try {
                cv.cvtColor(roi, gray, cv.COLOR_RGB2GRAY);
                return this.reader.foreground(gray, Math.max(3, Math.round(size * .08) | 1), method.threshold, weak ? 8 : 24);
            }
            finally {
                roi.delete();
                gray.delete();
            }
        }
        const mask = cv.Mat.zeros(area.height, area.width, cv.CV_8UC1), bits = mask.data, pixels = matByteView(rgb, 3), stride = rgb.step[0];
        for (let yy = 0; yy < area.height; yy++)
            for (let xx = 0; xx < area.width; xx++) {
                const i = (area.y + yy) * stride + (area.x + xx) * 3, r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], d = method.threshold;
                if (method.kind === 'light') {
                    if (Math.min(r, g, b) >= d && Math.max(r, g, b) - Math.min(r, g, b) < 40)
                        bits[yy * area.width + xx] = 255;
                    continue;
                }
                // Apply the same pigment floor to every hue. Below a quarter of the
                // channel range, compression bleed can close otherwise open strokes.
                // Visibility inspection deliberately retains its lower weak-stroke gate.
                const minimum = method.minimum ?? (weak ? 30 : 64);
                const red = r >= minimum && r - Math.max(g, b) > d;
                const green = g >= minimum && g - Math.max(r, b) > d;
                const yellow = Math.min(r, g) > minimum && Math.min(r, g) - b > d && Math.abs(r - g) < 90;
                const chroma = Math.max(r, g, b) - Math.min(r, g, b), difference = r - g;
                const matches = method.hue === 'red' ? red && difference > chroma * .35 : method.hue === 'green' ? green && -difference > chroma * .35
                    : method.hue === 'yellow' ? yellow && Math.abs(difference) <= chroma * .35 : red || green || yellow;
                if (matches)
                    bits[yy * area.width + xx] = 255;
            }
        return mask;
    }
    ownership(group, box, neighbors, cell) {
        const [, x, y, s] = box, cx = group.x + group.width / 2, cy = group.y + group.height / 2;
        if (cell && !contains({ x: cell[1] - s * .1, y: cell[2] - s * .1, width: cell[3] + s * .2, height: cell[3] + s * .3 }, group))
            return 'outside-cell';
        if (!cell && !contains({ x, y, width: s, height: s }, group))
            return 'ownership-unproven';
        if (cx < x - s * .25 || cx > x + s * 1.25 || cy < y - s * .5 || cy > y + s * 1.5)
            return 'outside-owner';
        for (const other of neighbors) {
            const [, ox, oy, os] = other;
            if (cx >= ox && cx <= ox + os && cy >= oy - os * .1 && cy <= oy + os * 1.2)
                return 'ownership-conflict';
        }
        return null;
    }
    // Only explain wide, off-baseline artwork. Even a weak coloured fragment
    // keeps the original veto; this never supplies a numeral or a time unit.
    proveTrailingBackground(rgb, size, compatibility, result, visibleSource) {
        const evidence = compatibility.incompleteGlyph, read = result.read;
        const diagnostic = { passed: false, originalReason: compatibility.reason, candidate: read?.candidate,
            original: evidence, shared: read && { candidate: read.candidate, score: read.score, margin: read.margin, digitBox: read.digitBox }, blocks: [] };
        const reject = reason => ({ ...diagnostic, reason });
        if (result.pending || compatibility.reason !== 'glyph-incomplete' || !evidence || !read?.usable || !read.complete
            || !Number.isInteger(read.candidate) || read.candidate < 0 || read.candidate > 9
            || compatibility.candidate !== read.candidate || evidence.candidate !== read.candidate || evidence.whole.candidate !== read.candidate
            || evidence.whole.usable === false || !(evidence.whole.score >= .65 && evidence.whole.margin >= .025)
            || !(evidence.score >= .88 && evidence.margin >= .04 && read.score >= .88 && read.margin >= .04)
            || !sameDigitBox(evidence.digitBox, read.digitBox) || !evidence.trailingBoxes.length)
            return reject('ineligible-evidence');
        const digit = rect(evidence.digitBox), source = visibleSource ?? { x: 0, y: 0, width: rgb.cols, height: rgb.rows };
        if (!contains(source, digit))
            return reject('source-region-incomplete');
        const hues = new Map();
        for (const candidate of result.candidates) {
            const r = rect(candidate.digitBox);
            if (candidate.complete && (candidate.candidate >= 10 && candidate.score >= .65 || candidate.usable && candidate.score >= .88 && candidate.margin >= .04)
                && candidate.candidate !== read.candidate && intersects(digit, r)
                && Math.abs(r.y + r.height - digit.y - digit.height) <= Math.max(2, digit.height * .2))
                return reject('credible-number-conflict');
            if (!candidate.usable || !candidate.complete || candidate.candidate !== read.candidate
                || !(candidate.score >= .88 && candidate.margin >= .04) || !sameDigitBox(candidate.digitBox, read.digitBox))
                continue;
            const method = /^color:(12|24|36|60|100):(red|green|yellow)(?:\/binary)?$/.exec(candidate.method);
            if (method) {
                if (!hues.has(method[2]))
                    hues.set(method[2], new Set());
                hues.get(method[2]).add(method[1]);
            }
        }
        const support = [...hues].find(([, thresholds]) => thresholds.size >= 2);
        if (!support)
            return reject('insufficient-colour-support');
        diagnostic.hue = support[0];
        diagnostic.thresholds = [...support[1]].map(Number);
        for (const box of evidence.trailingBoxes) {
            const r = rect(box), block = { box, passed: false };
            diagnostic.blocks.push(block);
            if (!(r.width > digit.height * 1.05 && Math.abs(r.y + r.height - digit.y - digit.height) > Math.max(2, digit.height * .18)))
                return reject('possible-digit-fragment');
            const area = { x: r.x - 1, y: r.y - 1, width: r.width + 2, height: r.height + 2 };
            if (![area.x, area.y, area.width, area.height].every(Number.isInteger) || !contains(source, area))
                return reject('source-region-incomplete');
            for (const method of [{ kind: 'color', threshold: 8, minimum: 30 }, { kind: 'light', threshold: 140 }]) {
                const mask = this.mask(rgb, area, size, method, true);
                try {
                    const count = this.cv.countNonZero(mask);
                    block[method.kind + 'Pixels'] = count;
                    if (count)
                        return reject('unexplained-strokes');
                }
                finally {
                    mask.delete();
                }
            }
            block.passed = true;
        }
        return { ...diagnostic, passed: true, reason: 'off-baseline-background' };
    }
    split(mask, piece) {
        if (piece.width <= piece.height * 1.05 || piece.width > piece.height * 2.2)
            return [piece];
        const pixels = matByteView(mask, 1), stride = mask.step[0];
        const count = x => { let n = 0; for (let y = piece.y; y < piece.y + piece.height; y++)
            n += pixels[y * stride + x] > 0; return n; };
        const columns = Array.from({ length: piece.width }, (_, i) => ({ x: piece.x + i, n: count(piece.x + i) }))
            .filter((_, i) => i >= piece.width * .3 && i <= piece.width * .7).sort((a, b) => a.n - b.n);
        const cut = columns[0];
        if (!cut || cut.n > Math.max(1, piece.height * .15))
            return [piece];
        const crop = (left, right) => {
            let x0 = right, y0 = piece.y + piece.height, x1 = left, y1 = piece.y, area = 0;
            for (let y = piece.y; y < piece.y + piece.height; y++)
                for (let x = left; x < right; x++)
                    if (pixels[y * stride + x]) {
                        x0 = Math.min(x0, x);
                        x1 = Math.max(x1, x + 1);
                        y0 = Math.min(y0, y);
                        y1 = Math.max(y1, y + 1);
                        area++;
                    }
            return { x: x0, y: y0, width: x1 - x0, height: y1 - y0, area };
        };
        const pair = [crop(piece.x, cut.x), crop(cut.x, piece.x + piece.width)];
        if (pair.some(p => p.height < piece.height * .8 || p.width < 2))
            return [piece];
        return pair;
    }
    templateTexture(rgb, group, box, template) {
        if (!template)
            return false;
        const [, bx, by, s] = box, source = template.rgb, alpha = template.alpha;
        if (!contains({ x: bx, y: by, width: s, height: s }, group))
            return false;
        // Embind's data/step properties create typed views. Read them once, outside
        // the pixel loop; retain the parent Mat stride for non-contiguous ROIs.
        const pixels = matByteView(rgb, 3), stride = rgb.step[0], reference = matByteView(source, 3), referenceStride = source.step[0];
        const opacity = alpha ? matByteView(alpha, 1) : undefined, alphaStride = alpha?.step[0], width = source.cols, height = source.rows;
        // Matching jitter and fractional scaling move the reference by about a
        // source pixel. Explain a candidate only with the corresponding local
        // artwork, never by searching another part of the template.
        for (const dx of [-1, 0, 1])
            for (const dy of [-1, 0, 1]) {
                let n = 0, sumX = 0, sumY = 0, sumXX = 0, sumXY = 0, sumYY = 0;
                for (let y = group.y; y < group.y + group.height; y++)
                    for (let x = group.x; x < group.x + group.width; x++) {
                        const sx = Math.min(width - 1, Math.max(0, Math.floor((x - bx + .5) * width / s) + dx)), sy = Math.min(height - 1, Math.max(0, Math.floor((y - by + .5) * height / s) + dy));
                        if (opacity && opacity[sy * alphaStride + sx] < 245)
                            continue;
                        const ri = sy * referenceStride + sx * 3, pi = y * stride + x * 3;
                        for (let c = 0; c < 3; c++) {
                            const a = reference[ri + c], b = pixels[pi + c];
                            n++;
                            sumX += a;
                            sumY += b;
                            sumXX += a * a;
                            sumXY += a * b;
                            sumYY += b * b;
                        }
                    }
                if (n < Math.max(24, group.width * group.height * 3 * .25))
                    continue;
                const xx = sumXX - sumX * sumX / n, xy = sumXY - sumX * sumY / n, yy = sumYY - sumY * sumY / n;
                if (xx / n < 100 || yy / n < 16 || xy <= 0)
                    continue;
                const gain = xy / xx, residual = Math.sqrt(Math.max(0, yy - xy * xy / xx) / n), correlation = xy / Math.sqrt(xx * yy);
                if (gain >= .1 && gain <= 2 && correlation >= .9 && residual <= 18)
                    return true;
            }
        return false;
    }
    readCornerGlyph(rgb, box, template, glyph, visibleSource, deadline) {
        if (glyph?.reason !== 'glyph-incomplete' || glyph.glyphs?.length !== 1 ||
            glyph.segmentation !== 'grayscale' || !glyph.trailingBoxes?.length)
            return null;
        const [, x, y, s] = box, digit = rect(glyph.digitBox), cell = { x, y, width: s, height: s };
        if (!contains(visibleSource ?? { x: 0, y: 0, width: rgb.cols, height: rgb.rows }, cell) ||
            !contains(cell, digit) || digit.x - x > s * .12 || digit.y < y + s * .55)
            return null;
        const area = this.searchArea(rgb, box), cv = this.cv, scaled = new cv.Mat();
        try {
            cv.resize(template, scaled, new cv.Size(s, s), 0, 0, cv.INTER_LINEAR);
            let votes;
            for (const threshold of [.5, .3]) {
                if (performance.now() >= deadline)
                    return null;
                const method = { kind: 'gray', threshold }, mask = this.mask(rgb, area, s, method);
                let reference;
                try {
                    reference = this.mask(scaled, { x: 0, y: 0, width: s, height: s }, s, method, true);
                    const bits = mask.data, clean = reference.data;
                    const pieces = this.reader.components(mask).map(p => ({ ...p, x: p.x + area.x, y: p.y + area.y }));
                    const main = pieces.find(p => sameDigitBox([p.x, p.y, p.width, p.height], glyph.digitBox));
                    if (!main)
                        return null;
                    if (threshold === .5) {
                        votes = this.reader.classifyAll(mask, { ...main, x: main.x - area.x, y: main.y - area.y });
                        if (votes.length !== 2 || votes.some(v => v.digit !== glyph.candidate || v.score < .70 || v.margin < .075))
                            return null;
                    }
                    const coverage = p => {
                        let total = 0, matched = 0;
                        for (let yy = p.y; yy < p.y + p.height; yy++)
                            for (let xx = p.x; xx < p.x + p.width; xx++) {
                                if (!bits[(yy - area.y) * mask.cols + xx - area.x])
                                    continue;
                                total++;
                                if (clean[(yy - y) * s + xx - x])
                                    matched++;
                            }
                        return total ? matched / total : 0;
                    };
                    // The digit must introduce new strokes. The adjacent marks must
                    // already exist at the same pixels of the independently scaled art.
                    if (coverage(main) > .4)
                        return null;
                    const trailing = pieces.filter(p => p.x >= main.x + main.width && p.x <= main.x + main.width + main.height * .6 &&
                        p.area >= 2 && p.height >= main.height * .25 && Math.min(main.y + main.height, p.y + p.height) - Math.max(main.y, p.y) >= main.height * .35);
                    if (!trailing.length || trailing.some(p => !contains(cell, p) || coverage(p) < .90))
                        return null;
                    if (pieces.some(p => p.x + p.width <= main.x && p.x + p.width >= main.x - main.height * .6 &&
                        p.height >= main.height * .35 && Math.min(main.y + main.height, p.y + p.height) - Math.max(main.y, p.y) >= main.height * .4 &&
                        contains(cell, p) && coverage(p) < .90))
                        return null;
                    if (glyph.trailingBoxes.some(b => !trailing.some(p => intersects(rect(b), p))))
                        return null;
                }
                finally {
                    reference?.delete();
                    mask.delete();
                }
            }
            return { candidate: glyph.candidate, digitBox: glyph.digitBox, glyphs: glyph.glyphs,
                score: Math.min(...votes.map(v => v.score)), margin: Math.min(...votes.map(v => v.margin)),
                usable: true, complete: true, value: glyph.candidate, visibility: 'visible', visibilityReason: 'digit-evidence',
                reason: 'template-stroke-evidence', source: 'glyph', classifier: 'template-stroke-consensus' };
        }
        finally {
            scaled.delete();
        }
    }
    templateStroke(mask, boxes, area, box, template, method, cache, visibleSource, diagnostics) {
        if (!template)
            return false;
        const key = JSON.stringify(method), cv = this.cv, s = Math.round(box[3]), tolerance = Math.max(1, box[3] / template.rgb.cols);
        const references = renderSize => {
            const cacheKey = key + ':' + renderSize;
            if (cache.has(cacheKey))
                return cache.get(cacheKey);
            const scaled = new cv.Mat();
            let reference;
            try {
                cv.resize(template.rgb, scaled, new cv.Size(renderSize, renderSize), 0, 0, cv.INTER_AREA);
                reference = this.mask(scaled, { x: 0, y: 0, width: renderSize, height: renderSize }, renderSize, method);
                const ratio = s / renderSize;
                cache.set(cacheKey, this.reader.components(reference).filter(b => b.height >= Math.max(4, renderSize * .18) && b.height <= renderSize * .55 && b.width <= b.height * 1.05)
                    .map(b => ({ ...b, x: b.x * ratio, y: b.y * ratio, width: b.width * ratio, height: b.height * ratio, vector: this.reader.vector(reference, glyphCore(reference, b)) })));
            }
            finally {
                reference?.delete();
                scaled.delete();
            }
            return cache.get(cacheKey);
        };
        // Match complete local strokes against the same artwork location. This
        // handles template edges whose colour has changed in video compression;
        // a flat template has no stroke and cannot explain a new numeral.
        return boxes.every(b => {
            const x = area.x + b.x - box[1], y = area.y + b.y - box[2], vector = this.reader.vector(mask, glyphCore(mask, b));
            const matches = (r, canonical = false) => {
                if (Math.abs(r.x + r.width / 2 - x - b.width / 2) > Math.max(2, s / 32) || Math.abs(r.y + r.height / 2 - y - b.height / 2) > Math.max(2, s / 32)
                    || Math.abs(Math.log(r.height / b.height)) > .35)
                    return false;
                let dot = 0, energy = 0;
                for (let i = 0; i < vector.length; i++) {
                    dot += vector[i] * r.vector[i];
                    energy += vector[i] * vector[i] + r.vector[i] * r.vector[i];
                }
                const similarity = 2 * dot / Math.max(1e-6, energy), ordinary = Math.abs(Math.log(r.width / b.width)) <= .35;
                if (ordinary && !canonical)
                    return similarity >= .85;
                // One source pixel is a large relative change for a thin rasterized edge.
                // Only matching local opaque artwork earns this extra width uncertainty.
                const current = { x: area.x + b.x, y: area.y + b.y, width: b.width, height: b.height };
                const reference = { x: box[1] + r.x, y: box[2] + r.y, width: r.width, height: r.height };
                const visible = visibleSource ?? { x: area.x, y: area.y, width: area.width, height: area.height };
                let opacity = 1;
                if (template.alpha) {
                    const alpha = template.alpha, pixels = matByteView(alpha, 1);
                    let opaque = 0, total = 0;
                    for (let yy = r.y; yy < r.y + r.height; yy++)
                        for (let xx = r.x; xx < r.x + r.width; xx++) {
                            const sx = Math.floor(xx * alpha.cols / s), sy = Math.floor(yy * alpha.rows / s);
                            total++;
                            if (pixels[sy * alpha.step[0] + sx] >= 245)
                                opaque++;
                        }
                    opacity = opaque / Math.max(1, total);
                }
                const reason = Math.abs(r.width - b.width) > tolerance ? 'width-uncertainty-exceeded' : similarity < .95 ? 'shape-mismatch'
                    : opacity < .9 ? 'reference-transparent' : r.x <= 0 || r.y <= 0 || r.x + r.width >= s || r.y + r.height >= s
                        || !contains(visible, current) || !contains(visible, reference) ? 'source-region-incomplete' : 'quantized-template-stroke';
                if (diagnostics && diagnostics.length < 32)
                    diagnostics.push({ path: 'quantization', referenceSampling: canonical ? 'two-samples-per-source-pixel' : 'matched-size', box: current, reference, widthTolerance: tolerance, similarity, opacity, passed: reason === 'quantized-template-stroke', reason });
                return reason === 'quantized-template-stroke';
            };
            if (references(s).some(r => matches(r)))
                return true;
            // Downsampling can erase the template's thin stroke before comparison.
            // Retain its source detail, then map geometry back; only the strict proof
            // may use this reference, never the ordinary .85 artwork gate.
            const canonicalSize = template.rgb.cols * 2;
            return s < canonicalSize && b.width <= tolerance * 2 && references(canonicalSize).some(r => matches(r, true));
        });
    }
    read({ rgb, box, neighbors = [], cell, template, region, budget, visibleSource }) {
        const area = this.searchArea(rgb, box, region), s = box[3], candidates = [], rejected = [], textureCache = new Map(), strokeCache = new Map(), classificationCache = new Map();
        const broadColorPieces = new Map();
        const classify = (mask, box) => {
            const core = glyphCore(mask, box), pixels = matByteView(mask, 1), stride = mask.step[0];
            let key = core.width + ',' + core.height + ':';
            for (let y = core.y; y < core.y + core.height; y++)
                for (let x = core.x; x < core.x + core.width; x++)
                    key += pixels[y * stride + x] ? '1' : '0';
            if (!classificationCache.has(key))
                classificationCache.set(key, this.reader.classifyAll ? this.reader.classifyAll(mask, box) : [{ ...this.reader.classify(mask, box), method: 'shape-linear' }]);
            return classificationCache.get(key);
        };
        if (area.width <= 0 || area.height <= 0)
            return { read: null, candidates: [], reason: 'number-region-incomplete' };
        // Separate pigments before connected components. Joining a red counter to
        // yellow/green artwork behind its open strokes can close a 6 into an 8.
        // Hue only extracts strokes; it never selects a font or a time unit.
        const methods = [...['red', 'green', 'yellow'].flatMap(hue => [...[12, 24, 36, 60, 100].map(threshold => ({ kind: 'color', hue, threshold })), { kind: 'color', hue, threshold: 12, minimum: 80 }]), ...[.5, .3].map(threshold => ({ kind: 'gray', threshold })), { kind: 'light', threshold: 140 }];
        let completed = 0;
        for (const method of methods) {
            if (budget && budget.remaining() <= 0)
                return { read: null, candidates, rejected, area, pending: true, completed, total: methods.length };
            const started = performance.now(), mask = this.mask(rgb, area, s, method);
            try {
                const components = this.reader.components(mask), pieces = components.flatMap(piece => this.split(mask, piece)), eligible = pieces.filter(b => b.height >= Math.max(4, s * .18) && b.height <= s * .55 && b.width <= b.height * 1.05 && b.area >= 3).sort((a, b) => a.x - b.x);
                if (method.kind === 'color' && method.threshold === 12 && !method.minimum)
                    broadColorPieces.set(method.hue, components);
                for (const first of eligible) {
                    if (budget && performance.now() - started >= budget.remaining())
                        return { read: null, candidates, rejected, area, pending: true, completed, total: methods.length };
                    // A suffix of a longer group is never a second independent proposal.
                    if (eligible.some(b => b !== first && adjacent(b, first)))
                        continue;
                    const boxes = [first];
                    while (boxes.length <= 2) {
                        const next = eligible.find(b => !boxes.includes(b) && adjacent(boxes.at(-1), b));
                        if (!next)
                            break;
                        boxes.push(next);
                    }
                    if (boxes.length > 2)
                        continue;
                    const last = boxes.at(-1), top = Math.min(...boxes.map(b => b.y)), bottom = Math.max(...boxes.map(b => b.y + b.height));
                    const group = { x: area.x + first.x, y: area.y + top, width: last.x + last.width - first.x, height: bottom - top };
                    const ownership = this.ownership(group, box, neighbors, cell);
                    if (ownership) {
                        rejected.push({ box: group, reason: ownership });
                        continue;
                    }
                    if (method.kind === 'color' && (method.threshold > 12 || method.minimum) && boxes.some(b => (broadColorPieces.get(method.hue) ?? []).some(parent => contains(parent, b)
                        && parent.width > b.width * 1.7 && parent.height > b.height * 1.4))) {
                        rejected.push({ box: group, reason: 'segmentation-fragment' });
                        continue;
                    }
                    const fragments = pieces.filter(b => !boxes.includes(b) && b.area >= 2 && b.height >= first.height * .25
                        && Math.min(b.y + b.height, bottom) - Math.max(b.y, top) >= first.height * .35
                        && (b.x + b.width <= first.x && first.x - b.x - b.width <= first.height * .6 || b.x >= last.x + last.width && b.x - last.x - last.width <= first.height * .6));
                    const clipped = boxes.some(b => b.x <= 0 || b.y <= 0 || b.x + b.width >= mask.cols || b.y + b.height >= mask.rows);
                    const classified = boxes.map(b => classify(mask, b));
                    for (const classifier of ['shape-linear', 'shape-binary']) {
                        if (classified.some(variants => !variants.some(g => g.method === classifier)))
                            continue;
                        const glyphs = boxes.map((b, i) => ({ ...classified[i].find(g => g.method === classifier), box: [area.x + b.x, area.y + b.y, b.width, b.height] }));
                        if (glyphs.some(g => g.digit < 0))
                            continue;
                        const score = Math.min(...glyphs.map(g => g.score)), margin = Math.min(...glyphs.map(g => g.margin)), complete = !clipped && !fragments.length;
                        if (complete && score >= .88 && margin >= .04 && template) {
                            const key = [group.x, group.y, group.width, group.height].join(',');
                            if (!textureCache.has(key))
                                textureCache.set(key, this.templateTexture(rgb, group, box, template));
                            const templateEvidence = [];
                            const texture = textureCache.get(key), stroke = !texture && this.templateStroke(mask, boxes, area, box, template, method, strokeCache, visibleSource ?? { x: 0, y: 0, width: rgb.cols, height: rgb.rows }, templateEvidence);
                            if (texture || stroke) {
                                rejected.push({ box: group, reason: 'template-texture', path: texture ? 'texture' : templateEvidence.some(e => e.passed) ? 'quantization' : 'stroke', ...(templateEvidence.length ? { templateEvidence } : {}) });
                                continue;
                            }
                            if (templateEvidence.length)
                                rejected.push({ box: group, reason: 'template-stroke-unproven', templateEvidence });
                        }
                        candidates.push({ candidate: Number(glyphs.map(g => g.digit).join('')), score, margin, value: null, usable: complete && score >= .88 && margin >= .04, complete,
                            digitBox: [group.x, group.y, group.width, group.height], glyphs, source: 'glyph', segmentation: method.kind === 'color' ? 'chromatic' : 'grayscale',
                            classifier, method: `${method.kind}:${method.threshold}${method.hue ? `:${method.hue}` : ''}${method.minimum ? `:min${method.minimum}` : ''}${classifier === 'shape-binary' ? '/binary' : ''}`, reason: !complete ? 'glyph-incomplete' : score < .88 || margin < .04 ? 'weak-glyph' : 'glyph-evidence' });
                    }
                }
            }
            finally {
                mask.delete();
                budget?.spend(performance.now() - started);
                completed++;
            }
        }
        const same = (a, b) => {
            const ar = rect(a.digitBox), br = rect(b.digitBox);
            return intersects(ar, br) && Math.abs(ar.y + ar.height - br.y - br.height) <= Math.max(2, ar.height * .2);
        };
        // A threshold which lost the neighbouring digit did not observe a complete
        // group. This is a completeness failure, not an independent numeric vote.
        for (const candidate of candidates)
            if (candidate.candidate < 10 && candidates.some(c => c !== candidate && c.candidate >= 10 && c.complete && c.score >= .65 && same(c, candidate))) {
                candidate.complete = false;
                candidate.usable = false;
                candidate.reason = 'glyph-incomplete';
            }
        const credible = candidates.filter(c => c.usable);
        for (const candidate of credible) {
            const conflict = credible.some(c => c !== candidate && same(c, candidate) && c.candidate !== candidate.candidate);
            const longer = candidates.some(c => c.candidate >= 10 && candidate.candidate < 10 && c.complete && c.score >= .65 && same(c, candidate));
            if (conflict || longer)
                return { read: { ...candidate, usable: false, source: 'conflict', reason: conflict ? 'glyph-mask-conflict' : 'tens-digit-conflict' }, candidates, rejected, area };
        }
        const groups = [];
        for (const candidate of credible) {
            const group = groups.find(g => same(g[0], candidate));
            if (group)
                group.push(candidate);
            else
                groups.push([candidate]);
        }
        if (groups.length > 1)
            return { read: null, candidates, rejected, area, reason: 'number-ownership-ambiguous' };
        const group = groups[0];
        if (!group)
            return { read: null, candidates, rejected, area, reason: candidates.some(c => !c.complete) ? 'glyph-incomplete' : 'weak-number-evidence' };
        // Each representation passes its own gates. Prefer the existing linear
        // representation when qualified; never rank its scores against binary.
        const linear = group.filter(c => c.classifier === 'shape-linear'), comparable = linear.length ? linear : group.filter(c => c.classifier === 'shape-binary');
        comparable.sort((a, b) => b.score - a.score);
        return { read: { ...comparable[0], candidateSources: [...new Set(group.map(c => c.method))] }, candidates, rejected, area, completed, total: methods.length };
    }
    inspect(rgb, region, size) {
        const area = this.searchArea(rgb, [1, region.x, region.y, size], region);
        if (!contains({ x: 0, y: 0, width: rgb.cols, height: rgb.rows }, region))
            return 'unknown';
        for (const method of [{ kind: 'color', threshold: 8 }, { kind: 'gray', threshold: .3 }]) {
            const mask = this.mask(rgb, area, size, method, true);
            try {
                if (this.reader.components(mask).some(b => b.area >= 2))
                    return 'unknown';
            }
            finally {
                mask.delete();
            }
        }
        return 'blank';
    }
}
