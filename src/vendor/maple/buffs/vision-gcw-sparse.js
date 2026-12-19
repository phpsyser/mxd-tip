// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { BuffTemplateCache, MIN_ICON_SIZE } from './vision-scale.js';
import { gcwBorderContrasts } from './vision-gcw-border.js';
// Only proposal geometry uses these unobstructed portions. A bottle neck alone
// never authorizes identity: the current frame must also contain its pigment.
const masks = [[.65, [2, 2, 26, 10]], [.35, [20, 24, 30, 30]]];
const warmShapeFloor = .75;
const warmBytes = 9;
const warmProjection = (r, b) => Math.max(0, r - b - 8);
const outsideCounter = (x, y, size) => x < size * .19 || x >= size * .81 || y < size * .23 || y >= size * .69;
const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
const cosine = (a, b) => {
    let dot = 0, aa = 0, bb = 0;
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        aa += a[i] ** 2;
        bb += b[i] ** 2;
    }
    return dot / Math.max(1e-9, Math.sqrt(aa * bb));
};
export class GcwSparseMatcher {
    constructor(engine, icons) {
        this.engine = engine;
        this.cv = engine.cv;
        this.references = new Map();
        this.referenceBytes = 0;
        this.pigments = new Map();
        const sparse = icons.filter(icon => {
            let alpha = 0, energy = 0, supportedEnergy = 0, pigment = 0;
            const directions = [0, 0, 0];
            for (let i = 0; i < icon.pixels.length; i += 4) {
                const opacity = icon.pixels[i + 3];
                alpha += opacity;
                if (opacity < 128)
                    continue;
                const channels = [icon.pixels[i], icon.pixels[i + 1], icon.pixels[i + 2]].sort((a, b) => a - b);
                const mean = channels.reduce((a, b) => a + b) / 3, signal = channels.reduce((n, c) => n + (c - mean) ** 2, 0);
                energy += signal;
                if (channels[1] - channels[0] >= 30 && channels[2] - channels[0] >= 60) {
                    supportedEnergy += signal;
                    pigment++;
                    directions[[icon.pixels[i], icon.pixels[i + 1], icon.pixels[i + 2]].indexOf(channels[0])] += signal;
                }
            }
            // Neutral artwork and colours without two measurable pigment channels
            // retain the existing matcher; they cannot satisfy this colour model.
            const dominant = directions.indexOf(Math.max(...directions));
            const eligible = alpha / (Math.max(icon.width, icon.height) ** 2 * 255) < .9 && pigment >= 12
                && supportedEnergy >= energy * .75 && directions[dominant] >= energy * .65;
            if (eligible)
                this.pigments.set(icon.id, dominant);
            return eligible;
        });
        this.templates = new BuffTemplateCache(this.cv, sparse, masks, 3);
        this.warm = new Set(sparse.filter(icon => {
            if (engine.profile !== 'gcw' || this.pigments.get(icon.id) !== 2)
                return false;
            const { rgb, alpha } = this.reference(icon.id), pixels = rgb.data;
            let samples = 0, neutral = 0, red = 0, green = 0;
            for (let i = 0; i < alpha.length; i++) {
                if (alpha[i] < 192)
                    continue;
                const [r, g, b] = pixels.subarray(i * 3, i * 3 + 3);
                samples++;
                red += r;
                green += g;
                if (Math.max(r, g, b) - Math.min(r, g, b) <= 20)
                    neutral++;
            }
            return samples > 0 && neutral < samples * .1 && red > green;
        }).map(icon => icon.id));
    }
    has(id) { return this.templates.sources.has(id); }
    feature(rgb) {
        const smoothed = new this.cv.Mat();
        try {
            this.cv.GaussianBlur(rgb, smoothed, new this.cv.Size(3, 3), 0, 0, this.cv.BORDER_REPLICATE);
            return this.engine.feature(smoothed);
        }
        finally {
            smoothed.delete();
        }
    }
    reference(id, size = 32) {
        const key = `${id}:${size}`;
        if (this.references.has(key))
            return this.references.get(key);
        const cv = this.cv, rgb = new cv.Mat();
        cv.resize(this.templates.sources.get(id), rgb, new cv.Size(size, size), 0, 0, cv.INTER_AREA);
        const mask = this.templates.sourceAlpha.get(id), scaled = new cv.Mat();
        cv.resize(mask, scaled, new cv.Size(size, size), 0, 0, cv.INTER_AREA);
        const result = { rgb, alpha: Uint8Array.from(scaled.data), bytes: size * size * (this.warm?.has(id) ? warmBytes : 4) };
        scaled.delete();
        while (this.references.size && (this.references.size >= 128 || this.referenceBytes + result.bytes > 8 * 1024 * 1024)) {
            const oldest = this.references.keys().next().value, previous = this.references.get(oldest);
            this.deleteReference(previous);
            this.references.delete(oldest);
        }
        this.referenceBytes += result.bytes;
        this.references.set(key, result);
        return result;
    }
    deleteReference(reference) {
        reference.rgb.delete();
        reference.warmProjection?.delete();
        reference.warmMask?.delete();
        this.referenceBytes -= reference.bytes;
    }
    warmReference(id, size) {
        const reference = this.reference(id, size);
        if (reference.warmProjection)
            return reference;
        const cv = this.cv;
        const projection = new cv.Mat(size, size, cv.CV_32FC1), mask = new cv.Mat(size, size, cv.CV_8UC1);
        const values = projection.data32F, weights = mask.data, pixels = reference.rgb.data;
        for (let y = 0; y < size; y++)
            for (let x = 0; x < size; x++) {
                const i = y * size + x;
                values[i] = warmProjection(pixels[i * 3], pixels[i * 3 + 2]);
                weights[i] = x > 0 && y > 0 && x < size - 1 && y < size - 1 && outsideCounter(x, y, size) ? 255 : 0;
            }
        reference.warmProjection = projection;
        reference.warmMask = mask;
        const bytes = size * size * warmBytes;
        this.referenceBytes += bytes - reference.bytes;
        reference.bytes = bytes;
        return reference;
    }
    warmFeature(rgb) {
        const feature = new this.cv.Mat(rgb.rows, rgb.cols, this.cv.CV_32FC1), values = feature.data32F, pixels = rgb.data;
        for (let i = 0; i < values.length; i++)
            values[i] = warmProjection(pixels[i * 3], pixels[i * 3 + 2]);
        return feature;
    }
    warmProposals(feature, id, size, limit, floor, separation) {
        const { warmProjection: template, warmMask: mask } = this.warmReference(id, size);
        const cv = this.cv, result = new cv.Mat();
        try {
            cv.matchTemplate(feature, template, result, cv.TM_CCORR_NORMED, mask);
            const scores = result.data32F, width = result.cols, height = result.rows, proposals = [];
            const radius = Math.max(1, Math.round(size * separation));
            for (let n = 0; n < limit; n++) {
                let best = -1, score = floor;
                for (let i = 0; i < scores.length; i++)
                    if (Number.isFinite(scores[i]) && scores[i] > score && scores[i] <= 1.001) {
                        best = i;
                        score = scores[i];
                    }
                if (best < 0)
                    break;
                const x = best % width, y = Math.floor(best / width);
                proposals.push([score, x, y, size]);
                for (let yy = Math.max(0, y - radius); yy < Math.min(height, y + radius + 1); yy++)
                    for (let xx = Math.max(0, x - radius); xx < Math.min(width, x + radius + 1); xx++)
                        scores[yy * width + xx] = -1;
            }
            return proposals;
        }
        finally {
            result.delete();
        }
    }
    warmCell(rgb, box) {
        const [, x, y, size] = box;
        const pixels = rgb.data, stride = rgb.step[0];
        const verify = (left, top, side, minimumScore = -Infinity) => {
            if (left < 1 || top < 1 || left + side >= rgb.cols || top + side >= rgb.rows)
                return null;
            // GCW cells expose the desaturated tile behind the artwork. A framed
            // coloured button can have the same outline but lacks that surface.
            let corners = 0, neutral = 0;
            for (const [right, bottom] of [[false, false], [true, false], [false, true], [true, true]]) {
                let samples = 0;
                for (const dy of [.1, .15, .2])
                    for (const dx of [.1, .15, .2]) {
                        const i = Math.round(top + side * (bottom ? 1 - dy : dy)) * stride + Math.round(left + side * (right ? 1 - dx : dx)) * 3;
                        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], low = Math.min(r, g, b);
                        if (low >= 65 && Math.max(r, g, b) - low <= 65)
                            samples++;
                    }
                if (samples >= 6)
                    corners++;
                neutral += samples;
            }
            if (corners < 2)
                return null;
            const candidate = [box[0], left, top, side], contrasts = gcwBorderContrasts(rgb, candidate, true);
            if (!contrasts || Math.min(...contrasts) < 30)
                return null;
            const edges = contrasts.map(edge => Math.min(edge, 100));
            const score = Math.min(...edges) + edges.reduce((sum, edge) => sum + edge, 0) / 4 + neutral;
            if (score <= minimumScore)
                return null;
            // A small crop of an adjacent icon can have high colour correlation.
            // Account for warm strokes still visible outside the fitted artwork.
            let inside = 0, outside = 0;
            const sampleStep = Math.max(2, Math.round(side / 24));
            for (let yy = sampleStep; yy < side - sampleStep; yy += sampleStep)
                for (let xx = sampleStep; xx < side - sampleStep; xx += sampleStep) {
                    if (!outsideCounter(xx, yy, side))
                        continue;
                    const fx = left + xx, fy = top + yy, i = fy * stride + fx * 3;
                    const value = warmProjection(pixels[i], pixels[i + 2]);
                    if (fx < x - 1 || fy < y - 1 || fx >= x + size + 1 || fy >= y + size + 1)
                        outside += value;
                    else
                        inside += value;
                }
            if (outside > inside * .2)
                return null;
            return { box: candidate, contrasts, score };
        };
        if (box.cellBox) {
            const cell = verify(...box.cellBox.slice(1));
            if (cell)
                return cell;
        }
        let best = null, bestScore = -Infinity;
        const step = Math.max(1, Math.round(size / 48)), shift = step * Math.max(2, Math.round(size * .08 / step));
        for (let side = Math.ceil(size * .95); side <= Math.ceil(size * 1.18); side += step) {
            const left = Math.round(x + (size - side) / 2), top = Math.round(y + (size - side) / 2);
            for (let dy = -shift; dy <= shift; dy += step)
                for (let dx = -shift; dx <= shift; dx += step) {
                    const candidate = verify(left + dx, top + dy, side, bestScore);
                    if (candidate) {
                        best = candidate;
                        bestScore = candidate.score;
                    }
                }
        }
        return best;
    }
    warmIdentity(rgb, id, box) {
        const [, x, y, size] = box, ref = this.warmReference(id, size);
        const pixels = rgb.data, source = ref.rgb.data, weights = ref.warmMask.data, stride = rgb.step[0];
        const projection = ref.warmProjection.data32F;
        let expected = 0, observed = 0, correlation = 0, pigment = 0, colour = 0, referenceColour = 0, observedColour = 0, gain = 0;
        for (let yy = 0; yy < size; yy++)
            for (let xx = 0; xx < size; xx++) {
                const j = yy * size + xx;
                if (!weights[j])
                    continue;
                const at = (y + yy) * stride + (x + xx) * 3, b = pixels[at + 2];
                const a = projection[j], value = warmProjection(pixels[at], b);
                expected += a * a;
                observed += value * value;
                correlation += a * value;
                if (a < 48)
                    continue;
                const green = pixels[at + 1] - b, referenceGreen = source[j * 3 + 1] - source[j * 3 + 2];
                pigment += a;
                gain += value;
                colour += a * value + referenceGreen * green;
                referenceColour += a * a + referenceGreen * referenceGreen;
                observedColour += value * value + green * green;
            }
        const shape = correlation / Math.max(1, Math.sqrt(expected * observed));
        const chroma = colour / Math.max(1, Math.sqrt(referenceColour * observedColour));
        const cell = shape >= warmShapeFloor && chroma >= .78 && gain >= pigment * .1 ? this.warmCell(rgb, box) : null;
        box.cellBox = cell?.box;
        return { layout: 'gcw-sparse', identityPath: 'gcw-warm', shape, identity: chroma, chroma,
            artworkBox: box.slice(1), cellBox: cell?.box, cellContrasts: cell?.contrasts, reliable: !!cell,
            score: cell ? shape * .55 + chroma * .45 : -1,
            rejectionReason: cell ? null : shape < warmShapeFloor ? 'weak-shape' : chroma < .78 || gain < pigment * .1 ? 'colour-mismatch' : 'incomplete-hud-cell' };
    }
    refineWarm(rgb, id, proposal, spread) {
        const [, x, y, size] = proposal, e = this.engine;
        if (proposal.layout === 'gcw-warm' && Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(size)
            && x >= 0 && y >= 0 && x + size <= rgb.cols && y + size <= rgb.rows && e.verify(rgb, id, proposal) >= e.threshold)
            return proposal;
        const pad = Math.max(4, Math.ceil(size * .12)), left = Math.max(0, Math.floor(x - pad)), top = Math.max(0, Math.floor(y - pad));
        const right = Math.min(rgb.cols, Math.ceil(x + size + pad)), bottom = Math.min(rgb.rows, Math.ceil(y + size + pad));
        const minimum = Math.max(MIN_ICON_SIZE, Math.floor(size * (1 - spread)));
        const maximum = Math.min(right - left, bottom - top, Math.ceil(size * (1 + spread)));
        if (maximum < minimum)
            return null;
        const roi = e.roi(rgb, left, top, right - left, bottom - top), patch = roi.clone();
        roi.delete();
        const feature = this.warmFeature(patch);
        patch.delete();
        try {
            const candidates = [];
            for (let side = minimum; side <= maximum && performance.now() < e.deadline; side++) {
                for (const [score, dx, dy] of this.warmProposals(feature, id, side, 3, warmShapeFloor, .06))
                    candidates.push(Object.assign([score, left + dx, top + dy, side], { layout: 'gcw-warm' }));
            }
            candidates.sort((a, b) => b[0] - a[0]);
            for (const candidate of candidates.slice(0, 6)) {
                if (performance.now() >= e.deadline)
                    break;
                if (e.verify(rgb, id, candidate) >= e.threshold)
                    return candidate;
            }
            return null;
        }
        finally {
            feature.delete();
        }
    }
    cell(rgb, box, backgroundCorrected = false, innerBorder = false) {
        const pixels = rgb.data, stride = rgb.step[0], [, x, y, size] = box;
        const gray = (x, y) => { const i = Math.round(y) * stride + Math.round(x) * 3; return (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3; };
        let best = null;
        const minimumSize = backgroundCorrected ? Math.max(size + 1, Math.ceil(size * 1.04) - 1) : Math.ceil(size * 1.04);
        for (let s = minimumSize; s <= Math.ceil(size * 1.3); s++)
            for (let dy = -2; dy <= 2; dy++)
                for (let dx = -2; dx <= 2; dx++) {
                    const left = Math.round(x + size / 2 - s / 2) + dx, top = Math.round(y + size / 2 - s / 2) + dy, inset = Math.max(1, Math.round(s * .045));
                    if (left < inset || top < inset || left + s + inset >= rgb.cols || top + s + inset >= rgb.rows)
                        continue;
                    const sides = [[], [], [], []];
                    for (const p of [.15, .25, .35, .5, .65, .75, .85]) {
                        sides[0].push(gray(left + s * p, top + inset) - gray(left + s * p, top - inset));
                        sides[1].push(gray(left + s * p, top + s - inset) - gray(left + s * p, top + s + inset));
                        sides[2].push(gray(left + inset, top + s * p) - gray(left - inset, top + s * p));
                        sides[3].push(gray(left + s - inset, top + s * p) - gray(left + s + inset, top + s * p));
                    }
                    const contrasts = innerBorder ? gcwBorderContrasts(rgb, [box[0], left, top, s]) : sides.map(median);
                    if (!contrasts)
                        continue;
                    const minimum = Math.min(...contrasts), score = minimum + contrasts.reduce((a, b) => a + b) / 8;
                    if (minimum < 15 || best && score <= best.score)
                        continue;
                    // A book stroke or a countdown fragment also has strong local edges.
                    // A HUD cell has matching background on its two inner rails, above the
                    // lower-left numeral. This also keeps a shortened digit crop out.
                    const inner = Math.max(2, Math.round(s * .05));
                    let matchingRails = 0;
                    for (const p of [.18, .3, .42, .54]) {
                        const row = Math.round(top + s * p) * stride, a = row + (left + inner) * 3, b = row + (left + s - inner) * 3;
                        const difference = Math.max(...[0, 1, 2].map(c => Math.abs(pixels[a + c] - pixels[b + c])));
                        if (difference <= 30 && Math.min(gray(left + inner, top + s * p), gray(left + s - inner, top + s * p)) >= 50)
                            matchingRails++;
                    }
                    if (matchingRails >= 3)
                        best = { box: [box[0], left, top, s], contrasts, matchingRails, score };
                }
        // MXDC's background-corrected verifier keeps its original cell evidence.
        return best ?? (!innerBorder && !backgroundCorrected && this.engine.profile === 'gcw' ? this.cell(rgb, box, false, true) : null);
    }
    identity(rgb, id, box, backgroundCorrected = false) {
        // Colour cannot rescue a proposal below the independent contour floor.
        // Skip pixel allocations for such candidates during a negative search.
        if (box[0] < .7)
            return { shape: box[0], identity: 0, reliable: false, score: -1,
                layout: 'gcw-sparse', identityPath: 'gcw-alpha', artworkBox: box.slice(1), rejectionReason: 'weak-shape' };
        const cv = this.cv, e = this.engine, size = Math.round(box[3]), ref = this.reference(id, size), patch = e.crop(rgb, box, size, cv.INTER_AREA);
        try {
            const pixels = patch.data, source = ref.rgb.data, alpha = ref.alpha, scale = size / 32;
            const lo = v => Math.ceil(v * scale), hi = v => Math.floor(v * scale);
            // Detect actual strokes independently of digit classification, then
            // exclude their adjacent compression/shadow pixels from both models.
            const yellow = [];
            for (let y = lo(9); y < hi(25); y++)
                for (let x = lo(7); x < hi(29); x++) {
                    const i = (y * size + x) * 3, r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
                    if (Math.min(r, g) > 90 && Math.min(r, g) - b > 20 && Math.abs(r - g) < 80)
                        yellow.push([x, y]);
                }
            const overlay = yellow.length >= 5;
            const covered = new Uint8Array(size * size), radius = Math.max(1, Math.round(scale));
            if (overlay)
                for (const [x, y] of yellow)
                    for (let yy = Math.max(0, y - radius); yy <= Math.min(size - 1, y + radius); yy++)
                        for (let xx = Math.max(0, x - radius); xx <= Math.min(size - 1, x + radius); xx++)
                            covered[yy * size + xx] = 1;
            const neutralSamples = [[], [], []], neutralRows = Array.from({ length: size }, () => [[], [], []]);
            for (let y = lo(3); y < hi(29); y++)
                for (let x = lo(3); x < hi(29); x++) {
                    const at = y * size + x, i = at * 3;
                    if (covered[at] || alpha[at] < 192)
                        continue;
                    const s = [source[i], source[i + 1], source[i + 2]], v = [pixels[i], pixels[i + 1], pixels[i + 2]];
                    if (Math.max(...s) - Math.min(...s) > 20 || Math.max(...v) - Math.min(...v) > 50 || Math.min(...v) < 30)
                        continue;
                    const mean = (v[0] + v[1] + v[2]) / 3;
                    for (let c = 0; c < 3; c++) {
                        neutralSamples[c].push(v[c] - mean);
                        neutralRows[y][c].push(v[c] - mean);
                    }
                }
            const neutralCount = neutralSamples[0].length, neutral = neutralSamples.map(a => a.length ? median(a) : 0);
            const localNeutral = neutralRows.map((_, y) => {
                const near = neutralRows.slice(Math.max(0, y - 3), Math.min(size, y + 4));
                return [0, 1, 2].map(c => { const values = near.flatMap(row => row[c]); return values.length >= 4 ? median(values) : neutral[c]; });
            });
            const expected = [], additive = [], multiplicative = [], calibrated = [], outlineSource = [], outlineFrame = [];
            let foreground = 0, pigmentCount = 0, energy = 0;
            for (let y = lo(3); y < hi(29); y++) {
                const background = [];
                for (let x = lo(2); x < hi(30); x++)
                    if (alpha[y * size + x] < 16 && !(!overlay && x < lo(10) && y > hi(19))
                        && !covered[y * size + x])
                        background.push((y * size + x) * 3);
                if (background.length < 2)
                    continue;
                const back = [0, 1, 2].map(c => Math.max(30, median(background.map(i => pixels[i + c]))));
                for (let x = lo(3); x < hi(29); x++) {
                    if (covered[y * size + x])
                        continue;
                    const index = (y * size + x) * 3;
                    outlineSource.push((source[index] + source[index + 1] + source[index + 2]) / 3 - 255);
                    outlineFrame.push((pixels[index] + pixels[index + 1] + pixels[index + 2] - back[0] - back[1] - back[2]) / 3);
                    if (alpha[y * size + x] < 128)
                        continue;
                    foreground++;
                    const i = (y * size + x) * 3, s = [source[i], source[i + 1], source[i + 2]], v = [pixels[i], pixels[i + 1], pixels[i + 2]];
                    // Require saturation in the reference and observed pigment. Countdown
                    // yellow and neutral shadow cannot contribute a colour vote.
                    const order = [0, 1, 2].sort((a, b) => s[a] - s[b]), low = order[0], mid = order[1], high = order[2];
                    // A secondary cap/accent colour cannot stand in for the dominant
                    // pigment when the liquid is covered or has lost its colour.
                    // Only MXDC's supplementary verifier requests corrected admission.
                    // GCW continues to use the original raw admission and cell bounds.
                    const pigment = backgroundCorrected ? v.map((c, j) => c - back[j]) : v;
                    if (low !== this.pigments.get(id) || s[mid] - s[low] < 30 || s[high] - s[low] < 60
                        || pigment[mid] - pigment[low] < 6 || pigment[high] - pigment[low] < 6)
                        continue;
                    const a = s.map(c => c / 255), b = v.map((c, j) => (c - back[j]) / 255), c = v.map((c, j) => c / back[j]);
                    const ma = (a[0] + a[1] + a[2]) / 3, mb = (b[0] + b[1] + b[2]) / 3, mc = (c[0] + c[1] + c[2]) / 3;
                    for (let j = 0; j < 3; j++) {
                        expected.push(a[j] - ma);
                        additive.push(b[j] - mb);
                        multiplicative.push(c[j] - mc);
                        calibrated.push((v[j] - (v[0] + v[1] + v[2]) / 3 - localNeutral[y][j]) / 255);
                        energy += (v[j] - (v[0] + v[1] + v[2]) / 3) ** 2;
                    }
                    pigmentCount++;
                }
            }
            const chroma = cosine(expected, additive), normalizedChroma = cosine(expected, multiplicative);
            const total = values => values.reduce((sum, v, i) => { sum[i % 3] += v; return sum; }, [0, 0, 0]);
            const hue = cosine(total(expected), total(additive)), normalizedHue = cosine(total(expected), total(multiplicative));
            // Compression changes individual pixels most when digits obscure the liquid.
            // Require a strict aggregate pigment direction AND spatial agreement.
            // A compressed countdown can leave fewer independent pigment pixels.
            // Such a frame needs substantially stronger direction and energy, never
            // a remembered colour or a relaxed hue threshold.
            const outline = cosine(outlineSource, outlineFrame), neutralHue = cosine(total(expected), total(calibrated)), neutralChroma = cosine(expected, calibrated);
            const calibratedValid = neutralCount >= 12 && neutralHue >= .98 && neutralChroma >= .65;
            const pigmentValid = pigmentCount >= 12 && energy > 2000
                || pigmentCount >= 8 && energy > 4000 && (hue >= .98 && chroma >= .8 || calibratedValid);
            // The cooldown veil can be additive or a per-channel gain. Accept the
            // gain model only when independent neutral-foreground calibration agrees,
            // with tighter hue/spatial agreement and a complete
            // foreground silhouette; it cannot substitute for current pigment.
            const neutralValid = neutralCount >= 12 && neutralHue >= .7 && neutralChroma >= .6;
            const gainValid = normalizedHue >= .98 && normalizedChroma >= .85 && hue >= .8 && outline >= .72;
            const colourValid = pigmentValid && neutralValid && (hue >= .9 && chroma >= .65 || gainValid || calibratedValid) && outline >= .7;
            const identity = calibratedValid ? neutralHue : gainValid ? normalizedHue : hue;
            const cell = box[0] >= .7 && colourValid ? this.cell(rgb, box, backgroundCorrected) : null;
            const reliable = box[0] >= .7 && colourValid && !!cell;
            return { neutralCount, neutral, neutralHue, neutralChroma, outline, colorModel: calibratedValid ? 'neutral-foreground' : gainValid ? 'gain' : 'additive', pigmentDirection: this.pigments.get(id), shape: box[0], chroma, normalizedChroma, hue, normalizedHue, pigmentCount, colorEnergy: energy, foreground,
                overlay, layout: 'gcw-sparse', artworkBox: box.slice(1), cellBox: cell?.box, cellContrasts: cell?.contrasts, identityPath: 'gcw-alpha', identity,
                reliable, score: reliable ? box[0] * .55 + identity * .45 : -1,
                rejectionReason: reliable ? null : box[0] < .7 ? 'weak-shape' : !pigmentValid ? 'insufficient-pigment' : outline < .7 ? 'weak-outline' : !neutralValid ? 'neutral-colour-conflict' : !colourValid ? 'colour-mismatch' : 'incomplete-hud-cell' };
        }
        finally {
            patch.delete();
        }
    }
    coarse(rgb, id, tile) {
        const cv = this.cv, e = this.engine, factor = 32 / tile.size;
        const area = e.roi(rgb, tile.x, tile.y, tile.width, tile.height), scaled = new cv.Mat();
        cv.resize(area, scaled, new cv.Size(Math.max(32, Math.round(tile.width * factor)), Math.max(32, Math.round(tile.height * factor))), 0, 0, cv.INTER_AREA);
        area.delete();
        let warm = [];
        if (this.warm.has(id)) {
            const feature = this.warmFeature(scaled);
            try {
                warm = this.warmProposals(feature, id, 32, 2, .62, .35).map(([score, x, y]) => Object.assign([score, tile.x + x / factor, tile.y + y / factor, tile.size], { layout: 'gcw-warm' }));
            }
            finally {
                feature.delete();
            }
        }
        const [gray, dx] = this.feature(scaled);
        scaled.delete();
        const entry = this.templates.get(id, 32), w = gray.cols - 31, h = gray.rows - 31, scores = new Float32Array(w * h);
        try {
            for (const r of entry.regions)
                for (const [image, template, weight] of [[gray, r.gray, .45], [dx, r.dx, .55]]) {
                    const data = template.data32F;
                    let total = 0, square = 0;
                    for (const value of data) {
                        total += value;
                        square += value * value;
                    }
                    if (square - total * total / data.length < 1e-6)
                        continue;
                    const part = e.roi(image, r.x, r.y, w + template.cols - 1, h + template.rows - 1), result = new cv.Mat();
                    try {
                        cv.matchTemplate(part, template, result, cv.TM_CCOEFF_NORMED);
                        const values = result.data32F;
                        for (let i = 0; i < scores.length; i++)
                            scores[i] += values[i] * weight * r.weight;
                    }
                    finally {
                        part.delete();
                        result.delete();
                    }
                }
            const proposals = [];
            for (let n = 0; n < 3; n++) {
                let best = 0;
                for (let i = 1; i < scores.length; i++)
                    if (scores[i] > scores[best])
                        best = i;
                if (scores[best] < .45)
                    break;
                const x = best % w, y = Math.floor(best / w);
                proposals.push([scores[best], tile.x + x / factor, tile.y + y / factor, tile.size]);
                for (let yy = Math.max(0, y - 12); yy < Math.min(h, y + 13); yy++)
                    for (let xx = Math.max(0, x - 12); xx < Math.min(w, x + 13); xx++)
                        scores[yy * w + xx] = -1;
            }
            return [...warm, ...proposals];
        }
        finally {
            gray.delete();
            dx.delete();
        }
    }
    dispose() { for (const r of this.references.values())
        this.deleteReference(r); this.references.clear(); this.templates.dispose(); }
}
