// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { glyphCore, glyphHoles } from './vision-glyph-shape.js';
// A local fallback for the game's outlined numerals. References are individual
// glyphs from the existing development corpus, not skill-specific timers.
export class BuffGlyphReader {
    constructor(cv, bank) {
        this.cv = cv;
        this.references = [];
        for (const { digit, width, height, pixels } of bank.references) {
            const gray = cv.matFromArray(height, width, cv.CV_8UC1, pixels);
            try {
                // Generate interpolation variants from development references only.
                // Fractional display scales change strokes before binarization, not just
                // the bounding rectangle after it.
                for (const scale of [1, 1.5, 2]) {
                    const resized = new cv.Mat();
                    cv.resize(gray, resized, new cv.Size(Math.round(width * scale), Math.round(height * scale)), 0, 0, cv.INTER_LINEAR);
                    const mask = this.foreground(resized, Math.max(3, Math.round(3 * scale) | 1));
                    try {
                        const components = this.components(mask).filter(b => b.x < 6 * scale && b.height >= 5 * scale && b.width <= 8 * scale);
                        for (const box of components) {
                            const core = glyphCore(mask, box);
                            this.references.push({ digit, ratio: box.width / box.height, vector: this.vector(mask, box), coreRatio: core.width / core.height, coreVector: this.vector(mask, core), holes: glyphHoles(mask, core) });
                        }
                    }
                    finally {
                        resized.delete();
                        mask.delete();
                    }
                }
            }
            finally {
                gray.delete();
            }
        }
    }
    foreground(gray, size, threshold = .5, minimum = 24) {
        const cv = this.cv, kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(size, size)), top = new cv.Mat(), mask = new cv.Mat();
        try {
            cv.morphologyEx(gray, top, cv.MORPH_TOPHAT, kernel);
            cv.threshold(top, mask, Math.max(minimum, cv.minMaxLoc(top).maxVal * threshold), 255, cv.THRESH_BINARY);
            return mask;
        }
        finally {
            kernel.delete();
            top.delete();
        }
    }
    components(mask) {
        const cv = this.cv, labels = new cv.Mat(), stats = new cv.Mat(), centers = new cv.Mat();
        try {
            cv.connectedComponentsWithStats(mask, labels, stats, centers, 8, cv.CV_32S);
            return Array.from({ length: stats.rows - 1 }, (_, i) => {
                const j = (i + 1) * 5, s = stats.data32S;
                return { x: s[j], y: s[j + 1], width: s[j + 2], height: s[j + 3], area: s[j + 4] };
            });
        }
        finally {
            labels.delete();
            stats.delete();
            centers.delete();
        }
    }
    vector(mask, box) {
        const cv = this.cv, crop = mask.roi(new cv.Rect(box.x, box.y, box.width, box.height)), resized = new cv.Mat();
        try {
            cv.resize(crop, resized, new cv.Size(12, 18), 0, 0, cv.INTER_LINEAR);
            return Float32Array.from(resized.data, v => v / 255);
        }
        finally {
            crop.delete();
            resized.delete();
        }
    }
    classify(mask, box) {
        const vector = this.vector(mask, box), scores = new Map();
        for (const ref of this.references) {
            if (Math.abs(Math.log(box.width / box.height / ref.ratio)) > .45)
                continue;
            let dot = 0, a = 0, b = 0;
            for (let i = 0; i < vector.length; i++) {
                dot += vector[i] * ref.vector[i];
                a += vector[i] ** 2;
                b += ref.vector[i] ** 2;
            }
            const score = 2 * dot / Math.max(1e-6, a + b);
            scores.set(ref.digit, Math.max(scores.get(ref.digit) ?? 0, score));
        }
        const ranked = [...scores].sort((a, b) => b[1] - a[1]);
        return { digit: ranked[0]?.[0] ?? -1, score: ranked[0]?.[1] ?? 0, margin: (ranked[0]?.[1] ?? 0) - (ranked[1]?.[1] ?? 0) };
    }
    read(rgb, artwork) {
        // The bright neutral corner of a HUD cell can set the threshold or join a
        // numeral. Keep the original grayscale masks for white counters; the extra
        // masks remove neutral pixels, without assigning a unit to any colour.
        const reads = [.5, .3].flatMap(threshold => [0, 12, 20, 28].map(chromatic => this.readMask(rgb, artwork, threshold, chromatic))).filter(Boolean);
        if (!reads.length)
            return null;
        return this.consensus(reads);
    }
    consensus(reads) {
        // Anti-aliasing can separate a digit into fragments. A complete second
        // glyph seen at either threshold rules out a shorter interpretation.
        const digits = Math.max(...reads.map(read => read.glyphs.length));
        const variants = reads.filter(read => read.glyphs.length === digits);
        // Anti-aliasing affects each stroke differently. Select the clearest mask
        // for each *same* digit at the same location, not a different number or a
        // neighbouring icon. Scores remain the weakest digit's original score.
        const sameGlyph = (a, b) => {
            const [ax, ay, aw, ah] = a.box, [bx, by, bw, bh] = b.box;
            const area = Math.max(0, Math.min(ax + aw, bx + bw) - Math.max(ax, bx)) * Math.max(0, Math.min(ay + ah, by + bh) - Math.max(ay, by));
            return area / (aw * ah + bw * bh - area) >= .65;
        };
        const complete = variants.map(read => {
            if (!read.complete)
                return read;
            // A colour mask can hide a neighbour or split its strokes into a false digit.
            const damaged = read.glyphs.length === 1 && variants.find(v => !v.complete && (v.candidate === read.candidate && sameGlyph(v.glyphs[0], read.glyphs[0])
                || v.trailingBoxes?.some(([x, y, w, h]) => { const [gx, gy, gw, gh] = read.glyphs[0].box; return gx >= x && gy >= y && gx + gw <= x + w && gy + gh <= y + h; })));
            if (damaged)
                return { ...read, complete: false, usable: false, reason: 'glyph-incomplete', trailingBoxes: damaged.trailingBoxes };
            const glyphs = read.glyphs.map((digit, index) => {
                const choices = variants.filter(v => v.complete && v.candidate === read.candidate).map(v => v.glyphs[index])
                    .filter(d => d.digit === digit.digit && sameGlyph(d, digit));
                choices.sort((a, b) => Number(b.score >= .82 && b.margin >= .04) - Number(a.score >= .82 && a.margin >= .04) || b.score - a.score);
                return choices[0] ?? digit;
            });
            const score = Math.min(...glyphs.map(d => d.score)), margin = Math.min(...glyphs.map(d => d.margin));
            const methods = new Set(glyphs.map(d => d.segmentation));
            return { ...read, glyphs, score, margin, segmentation: methods.size > 1 ? 'mixed' : glyphs[0].segmentation, usable: score >= .82 && margin >= .04 };
        }).sort((a, b) => Number(b.usable) - Number(a.usable) || b.score - a.score);
        const best = complete[0], conflict = complete.some(read => read.usable && best.usable && read.candidate !== best.candidate);
        return { ...best, alternatives: complete, ...(conflict ? { usable: false, reason: 'glyph-mask-conflict' } : {}) };
    }
    // Interpolation changes segmentation of tiny strokes, not the source evidence.
    // Only complete two-digit reads corroborated by the original whole patch qualify.
    readEnlarged(rgb, artwork, whole) {
        const cv = this.cv, [, x, y, size] = artwork, started = performance.now();
        const diagnostic = { reason: 'enlarged-region-incomplete', variants: [] };
        const done = read => { diagnostic.elapsedMs = performance.now() - started; return { read, diagnostic }; };
        if (![x, y, size].every(Number.isFinite) || size < 24 || size > 40)
            return done(null);
        const left = Math.floor(x - size * .3), top = Math.max(0, Math.floor(y));
        // Even dimensions make both resampling factors exact in both axes.
        const width = Math.ceil(size * 1.6 / 2) * 2, height = Math.ceil(size * 1.3 / 2) * 2;
        if (left < 0 || left + width > rgb.cols || top + height > rgb.rows || Math.floor(y + size * .45) < top)
            return done(null);
        diagnostic.region = [left, top, width, height];
        const area = rgb.roi(new cv.Rect(left, top, width, height)), candidates = [];
        try {
            for (const scale of [1.5, 2]) {
                const enlarged = new cv.Mat();
                try {
                    cv.resize(area, enlarged, new cv.Size(width * scale, height * scale), 0, 0, cv.INTER_CUBIC);
                    const raw = this.read(enlarged, [artwork[0], (x - left) * scale, (y - top) * scale, size * scale]);
                    const mapBox = box => box ? [left + box[0] / scale, top + box[1] / scale, box[2] / scale, box[3] / scale] : box;
                    const mapRead = read => read ? { ...read, digitBox: mapBox(read.digitBox),
                        glyphs: read.glyphs.map(g => ({ ...g, box: mapBox(g.box) })),
                        ...(read.trailingBoxes ? { trailingBoxes: read.trailingBoxes.map(mapBox) } : {}),
                        ...(read.alternatives ? { alternatives: read.alternatives.map(mapRead) } : {}) } : null;
                    const read = mapRead(raw);
                    const eligible = read?.usable === true && read.complete === true && read.glyphs.length === 2
                        && Number.isInteger(read.candidate) && read.candidate >= 10 && read.candidate <= 59 && read.score >= .88 && read.margin >= .04;
                    diagnostic.variants.push({ scale, read, eligible });
                    if (eligible)
                        candidates.push({ scale, read });
                }
                finally {
                    enlarged.delete();
                }
            }
        }
        finally {
            area.delete();
        }
        if (!candidates.length) {
            diagnostic.reason = 'enlarged-weak-evidence';
            return done(null);
        }
        if (candidates.some(c => c.read.candidate !== candidates[0].read.candidate)) {
            diagnostic.reason = 'enlarged-scale-conflict';
            return done(null);
        }
        if (candidates[0].read.candidate !== whole.candidate) {
            diagnostic.reason = 'enlarged-whole-conflict';
            return done(null);
        }
        candidates.sort((a, b) => b.read.score - a.read.score);
        diagnostic.reason = 'enlarged-glyph-evidence';
        diagnostic.selectedScale = candidates[0].scale;
        return done(candidates[0].read);
    }
    // Reconsider only the completeness veto, never the glyph pixels or candidates.
    // The caller must first establish independent icon and whole-number agreement.
    explainTemplateBackground(rgb, artwork, source, sourceAlpha, original) {
        const cv = this.cv, [, x, y, size] = artwork;
        const diagnostic = { reason: 'background-unexplained', rows: [], blocks: [] };
        const unchanged = () => ({ read: original, diagnostic });
        if (![x, y, size].every(Number.isInteger) || size < 12 || x < 0 || y < 0 || x + size > rgb.cols || y + size > rgb.rows) {
            diagnostic.reason = 'background-region-incomplete';
            return unchanged();
        }
        const reference = new cv.Mat(), alpha = new cv.Mat(), models = new Map(), checks = new Map();
        try {
            cv.resize(source, reference, new cv.Size(size, size), 0, 0, cv.INTER_AREA);
            cv.resize(sourceAlpha, alpha, new cv.Size(size, size), 0, 0, cv.INTER_AREA);
            const actual = (xx, yy, c) => rgb.data[(y + yy) * rgb.step[0] + (x + xx) * 3 + c];
            const expected = (xx, yy, c) => reference.data[(yy * size + xx) * 3 + c];
            const model = yy => {
                if (models.has(yy))
                    return models.get(yy);
                const row = { y: y + yy, samples: 0, reason: 'insufficient-reference' }, xs = [];
                diagnostic.rows.push(row);
                models.set(yy, null);
                for (let xx = Math.ceil(size * 21 / 32); xx < Math.floor(size * 29 / 32); xx++)
                    if (alpha.data[yy * size + xx] >= 245)
                        xs.push(xx);
                row.samples = xs.length;
                if (xs.length < 4)
                    return null;
                const means = fn => [0, 1, 2].map(c => xs.reduce((n, xx) => n + fn(xx, yy, c), 0) / xs.length);
                const a = means(expected), b = means(actual);
                let covariance = 0, energy = 0;
                for (const xx of xs)
                    for (let c = 0; c < 3; c++) {
                        const centered = expected(xx, yy, c) - a[c];
                        energy += centered * centered;
                        covariance += centered * (actual(xx, yy, c) - b[c]);
                    }
                row.energy = energy;
                if (energy < 100) {
                    row.reason = 'reference-without-texture';
                    return null;
                }
                const gain = covariance / energy;
                row.gain = gain;
                if (!Number.isFinite(gain) || gain < .05 || gain > 1.5) {
                    row.reason = 'invalid-background-gain';
                    return null;
                }
                const offset = b.map((v, c) => v - gain * a[c]);
                const error = xx => Math.max(...[0, 1, 2].map(c => Math.abs(actual(xx, yy, c) - (gain * expected(xx, yy, c) + offset[c]))));
                row.maxError = Math.max(...xs.map(error));
                if (row.maxError > 8) {
                    row.reason = 'reference-mismatch';
                    return null;
                }
                row.reason = 'fitted';
                models.set(yy, error);
                return error;
            };
            const explained = box => {
                const key = box.join(',');
                if (checks.has(key))
                    return checks.get(key);
                const [bx, by, w, h] = box, check = { box, explained: false, reason: 'background-region-incomplete', maxError: 0 };
                diagnostic.blocks.push(check);
                checks.set(key, false);
                if (bx < x || by < y || bx + w > x + size || by + h > y + size)
                    return false;
                // Check the entire rectangle, including dark outlines and holes, not
                // only foreground pixels that happened to survive this threshold.
                for (let yy = by - y; yy < by - y + h; yy++) {
                    const error = model(yy);
                    if (!error) {
                        check.reason = 'background-fit-failed';
                        return false;
                    }
                    for (let xx = bx - x; xx < bx - x + w; xx++) {
                        if (alpha.data[yy * size + xx] < 245) {
                            check.reason = 'transparent-background';
                            return false;
                        }
                        check.maxError = Math.max(check.maxError, error(xx));
                    }
                }
                check.explained = check.maxError <= 12;
                check.reason = check.explained ? 'template-background' : 'unexplained-strokes';
                checks.set(key, check.explained);
                return check.explained;
            };
            let unexplained = false;
            const variants = (original.alternatives ?? [original]).map(read => {
                if (read.complete || read.glyphs.length !== 1 || !read.trailingBoxes?.length)
                    return read;
                const background = read.trailingBoxes.map(explained);
                if (!background.every(Boolean))
                    unexplained = true;
                return background.every(Boolean) ? { ...read, complete: true, usable: read.score >= .82 && read.margin >= .04, reason: 'glyph-evidence' } : read;
            });
            if (unexplained)
                return unchanged();
            const read = this.consensus(variants);
            diagnostic.reason = read.usable && read.complete && read.candidate === original.candidate ? 'template-background-explained' : read.reason;
            return { read, diagnostic };
        }
        finally {
            reference.delete();
            alpha.delete();
        }
    }
    // Negative evidence uses the same masks as recognition, including fragments
    // too small to classify. A clipped or noisy region cannot prove a blank.
    inspectVisibility(rgb, artwork) {
        const probes = [.5, .3].map(threshold => {
            const probe = {};
            this.readMask(rgb, artwork, threshold, 0, probe);
            return probe;
        });
        return probes.every(p => p.complete && p.fragments === 0) ? 'blank' : 'unknown';
    }
    readMask(rgb, artwork, threshold, chromatic = 0, probe) {
        const cv = this.cv, [, x, y, size] = artwork;
        const left = Math.max(0, Math.floor(x - size * .25)), top = Math.max(0, Math.floor(y + size * .45));
        const right = Math.min(rgb.cols, Math.ceil(x + size * .8)), bottom = Math.min(rgb.rows, Math.ceil(y + size * 1.2));
        if (probe)
            probe.complete = Number.isFinite(x + y + size) && size >= 12 && left === Math.floor(x - size * .25)
                && top === Math.floor(y + size * .45) && right === Math.ceil(x + size * .8) && bottom === Math.ceil(y + size * 1.2);
        if (right <= left || bottom <= top)
            return null;
        const area = rgb.roi(new cv.Rect(left, top, right - left, bottom - top)), gray = new cv.Mat();
        cv.cvtColor(area, gray, cv.COLOR_RGB2GRAY);
        area.delete();
        const kernelSize = Math.max(3, Math.round(size * .08) | 1), mask = this.foreground(gray, kernelSize, threshold, probe ? 12 : 24);
        try {
            if (chromatic) {
                const pixels = rgb.data, stride = rgb.step[0], bits = mask.data;
                for (let yy = 0; yy < mask.rows; yy++)
                    for (let xx = 0; xx < mask.cols; xx++) {
                        const i = (top + yy) * stride + (left + xx) * 3, r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
                        if (Math.max(r, g, b) - Math.min(r, g, b) < chromatic)
                            bits[yy * mask.cols + xx] = 0;
                    }
            }
            const pieces = this.components(mask);
            if (probe) {
                probe.fragments = pieces.filter(b => b.area >= 2).length;
                return null;
            }
            const components = pieces.filter(b => b.height >= size * .22 && b.height <= size * .48 && b.width <= b.height && b.y + b.height < mask.rows);
            const candidates = [];
            for (const first of components.filter(b => b.x + left >= x - size * .2 && b.x + left <= x + size * .1)) {
                const rest = components.filter(b => b.x >= first.x + first.width && b.x - first.x - first.width <= first.height * .5 && Math.abs(b.y + b.height - first.y - first.height) <= Math.max(2, first.height * .15) && Math.abs(b.height - first.height) <= Math.max(2, first.height * .2)).sort((a, b) => a.x - b.x);
                const boxes = [first, ...rest.slice(0, 1)], reads = boxes.map(b => ({ ...this.classify(mask, b), box: [left + b.x, top + b.y, b.width, b.height], segmentation: chromatic ? 'chromatic' : 'grayscale' }));
                if (reads.some(r => r.digit < 0))
                    continue;
                // A fragmented neighbour is still evidence of another digit. Never
                // promote only the intact tens/units glyph as a complete single digit.
                const last = boxes.at(-1), trailing = pieces.filter(b => !boxes.includes(b)
                    && b.x >= last.x + last.width && b.x - last.x - last.width <= first.height * .5
                    && b.height >= first.height * .35 && b.area >= Math.max(3, first.area * .15)
                    && Math.min(b.y + b.height, first.y + first.height) - Math.max(b.y, first.y) >= first.height * .4);
                const complete = trailing.length === 0;
                const score = Math.min(...reads.map(r => r.score)), margin = Math.min(...reads.map(r => r.margin));
                candidates.push({ candidate: Number(reads.map(r => r.digit).join('')), score, margin, value: null, usable: complete && score >= .82 && margin >= .04, reason: complete ? 'glyph-evidence' : 'glyph-incomplete', source: 'glyph', segmentation: chromatic ? 'chromatic' : 'grayscale', complete, digitBox: [left + first.x, top + first.y, last.x + last.width - first.x, first.height], glyphs: reads, ...(trailing.length ? { trailingBoxes: trailing.map(b => [left + b.x, top + b.y, b.width, b.height]) } : {}) });
            }
            return candidates.sort((a, b) => Number(b.usable) - Number(a.usable) || b.score - a.score)[0] ?? null;
        }
        finally {
            gray.delete();
            mask.delete();
        }
    }
}
