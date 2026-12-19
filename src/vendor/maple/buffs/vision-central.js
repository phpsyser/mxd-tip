// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { identityEvidence } from './vision-identity.js';
import { gcwBorderContrasts } from './vision-gcw-border.js';
// Alternate countdown layout. These same stable pixels propose, refine and
// authorize artwork; neither a digit nor a remembered position proves identity.
const regions = [[.75, 3, 3, 29, 10], [.25, 24, 10, 29, 29]];
const pointCount = regions.reduce((n, [, x, y, r, b]) => n + (r - x) * (b - y), 0);
const dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
const cosine = (a, b) => dot(a, b) / Math.max(1e-9, Math.sqrt(dot(a, a) * dot(b, b)));
const borderPoint = (x, y) => y < 4 || x >= 28 || y >= 28 && x >= 16 || x < 4 && y < 18;
const stablePoint = (x, y) => x >= 3 && x < 29 && y >= 3 && y < 29 && (y < 10 || x >= 24);
const mean = a => (a[0] + a[1] + a[2]) / 3;
function fitNeutral(samples) {
    if (samples.length < 8)
        return null;
    const grayMean = samples.reduce((n, p) => n + p.gray, 0) / samples.length;
    const actualMean = [0, 1, 2].map(c => samples.reduce((n, p) => n + p.actual[c], 0) / samples.length);
    const variance = samples.reduce((n, p) => n + (p.gray - grayMean) ** 2, 0);
    if (variance < 500)
        return null;
    const gains = [0, 1, 2].map(c => samples.reduce((n, p) => n + (p.gray - grayMean) * (p.actual[c] - actualMean[c]), 0) / variance);
    return { gains, biases: actualMean.map((v, c) => v - gains[c] * grayMean) };
}
const colourRejection = c => c.pigmentCount < 12 || c.supportedCount < 12 || c.colorEnergy <= 2000 ? 'weak-calibrated-colour'
    : c.hue < .98 || c.spatialChroma < .8 || !c.ordering ? 'calibrated-colour-mismatch' : null;
// Only neutral artwork estimates the veil; pigment never fits its own colour correction.
function calibratedColour(source, pixels, trimmed = false, visible) {
    const neutral = Array.from({ length: 32 }, () => []);
    let neutralCount = 0;
    // The outer sample columns mix the square border with the scene after
    // resampling and blur; they cannot estimate the artwork's neutral veil.
    for (let y = 2; y < 30; y++)
        for (let x = 3; x < 29; x++) {
            if (visible ? !visible(x, y) : !stablePoint(x, y) && x >= 4 && x < 28)
                continue;
            const i = (y * 32 + x) * 3, s = source.slice(i, i + 3), a = Array.from(pixels.slice(i, i + 3));
            if (Math.max(...s) - Math.min(...s) <= 20 && Math.max(...a) - Math.min(...a) <= 60) {
                neutral[y].push({ gray: mean(s), actual: a });
                neutralCount++;
            }
        }
    const expected = [], corrected = [], sourceTotal = [0, 0, 0], actualTotal = [0, 0, 0];
    let pigmentCount = 0, supportedCount = 0, colorEnergy = 0, observedEnergy = 0, calibratedRows = 0, discardedNeutralSamples = 0;
    for (let y = 3; y < 29; y++) {
        let samples = neutral.slice(Math.max(0, y - 2), Math.min(32, y + 3)).flat(), fit = fitNeutral(samples);
        // The black countdown outline can cover otherwise neutral artwork. Trim
        // only neutral fit outliers; target pigment never chooses these inliers.
        for (let pass = 0; trimmed && fit && pass < 3; pass++) {
            const errors = samples.map(p => Math.sqrt(p.actual.reduce((n, v, c) => n + (v - fit.biases[c] - fit.gains[c] * p.gray) ** 2, 0)));
            const sorted = [...errors].sort((a, b) => a - b), limit = Math.max(8, sorted[Math.floor(sorted.length / 2)] * 2);
            const kept = samples.filter((_, i) => errors[i] <= limit);
            if (kept.length === samples.length)
                break;
            discardedNeutralSamples += samples.length - kept.length;
            samples = kept;
            fit = fitNeutral(samples);
        }
        if (!fit)
            continue;
        const { gains, biases } = fit;
        if (Math.min(...gains) < .12 || Math.max(...gains) > 1.8)
            continue;
        calibratedRows++;
        for (let x = 3; x < 29; x++) {
            if (visible ? !visible(x, y) : !stablePoint(x, y))
                continue;
            const i = (y * 32 + x) * 3, s = source.slice(i, i + 3), a = Array.from(pixels.slice(i, i + 3));
            if (Math.max(...s) - Math.min(...s) < 30)
                continue;
            const sg = mean(s), value = a.map((v, c) => (v - biases[c]) / gains[c]), vg = mean(value);
            const observed = a.map((v, c) => v - biases[c] - gains[c] * sg), og = mean(observed);
            if (Math.max(...observed) - Math.min(...observed) >= 6)
                supportedCount++;
            for (let c = 0; c < 3; c++) {
                expected.push(s[c] - sg);
                corrected.push(value[c] - vg);
                sourceTotal[c] += s[c] - sg;
                actualTotal[c] += value[c] - vg;
                colorEnergy += (value[c] - vg) ** 2;
                observedEnergy += (observed[c] - og) ** 2;
            }
            pigmentCount++;
        }
    }
    const ordering = [0, 1, 2].every(i => [0, 1, 2].every(j => Math.abs(sourceTotal[i] - sourceTotal[j]) < 1
        || (sourceTotal[i] - sourceTotal[j]) * (actualTotal[i] - actualTotal[j]) > 0));
    return { neutralFit: trimmed ? 'trimmed' : 'all', discardedNeutralSamples, neutralCount, calibratedRows, pigmentCount, supportedCount, colorEnergy, observedEnergy,
        hue: cosine(sourceTotal, actualTotal), spatialChroma: cosine(expected, corrected), ordering };
}
function referenceRows(pixels, border = false) {
    const rows = [], start = border ? 2 : 3, end = border ? 30 : 29;
    for (let y = start; y < end; y++) {
        const row = [];
        for (let x = start; x < end; x++)
            if (border ? borderPoint(x, y) : y < 10 || x >= 24) {
                const offset = (y * 32 + x) * 3;
                row.push({ offset, color: Array.from(pixels.slice(offset, offset + 3)) });
            }
        if (row.length >= 3)
            rows.push(row);
    }
    return rows;
}
export class CentralIconMatcher {
    constructor(engine) { this.engine = engine; this.cv = engine.cv; this.references = new Map(); this.calibratedReferences = new Map(); this.jobs = new Map(); }
    smooth(rgb) {
        const out = new this.cv.Mat();
        try {
            this.cv.GaussianBlur(rgb, out, new this.cv.Size(3, 3), 0, 0, this.cv.BORDER_REPLICATE);
            return out;
        }
        catch (error) {
            out.delete();
            throw error;
        }
    }
    features(rgb) {
        const data = rgb.data, count = pointCount, gray = new Float64Array(count), chroma = new Float64Array(count * 3);
        const means = [0, 0, 0];
        let n = 0;
        for (const [, x, y, right, bottom] of regions)
            for (let yy = y; yy < bottom; yy++)
                for (let xx = x; xx < right; xx++) {
                    const i = (yy * 32 + xx) * 3;
                    for (let c = 0; c < 3; c++) {
                        chroma[n * 3 + c] = data[i + c];
                        means[c] += data[i + c];
                    }
                    n++;
                }
        for (let c = 0; c < 3; c++)
            means[c] /= n;
        for (let i = 0; i < n; i++) {
            const j = i * 3, g = (chroma[j] - means[0] + chroma[j + 1] - means[1] + chroma[j + 2] - means[2]) / 3;
            gray[i] = g;
            for (let c = 0; c < 3; c++)
                chroma[j + c] -= means[c] + g;
        }
        const border = [];
        for (let y = 2; y < 30; y++)
            for (let x = 2; x < 30; x++)
                if (borderPoint(x, y)) {
                    const i = (y * 32 + x) * 3;
                    border.push((data[i] + data[i + 1] + data[i + 2]) / 3);
                }
        const mean = border.reduce((a, b) => a + b, 0) / border.length;
        return { gray, chroma, border: border.map(v => v - mean) };
    }
    reference(k) {
        if (this.references.has(k))
            return this.references.get(k);
        const cv = this.cv, normalized = new cv.Mat();
        let smooth, rowReferences;
        try {
            cv.resize(this.engine.templates.sources.get(k), normalized, new cv.Size(32, 32), 0, 0, cv.INTER_AREA);
            if (this.engine.profile === 'gcw')
                rowReferences = {
                    stable: referenceRows(normalized.data), border: referenceRows(normalized.data, true),
                };
            smooth = this.smooth(normalized);
        }
        finally {
            normalized.delete();
        }
        try {
            const features = this.features(smooth), energy = [0, 1, 2].map(c => features.gray.reduce((n, _, i) => n + features.chroma[i * 3 + c] ** 2, 0));
            const channel = energy.indexOf(Math.max(...energy));
            const weights = features.gray.map((_, i) => features.chroma[i * 3 + channel]);
            const pigment = [0, 1, 2].map(c => weights.reduce((n, w, i) => n + w * features.chroma[i * 3 + c], 0));
            const totalEnergy = energy.reduce((a, b) => a + b, 0), fraction = totalEnergy / Math.max(1, totalEnergy + 3 * dot(features.gray, features.gray));
            // Sparse artwork has no square to validate. GCW also needs the central
            // layout for colourful opaque skills, with stricter spatial colour gates.
            const opaque = this.engine.templates.alpha.get(k).reduce((n, v) => n + v, 0) / (32 * 32 * 255) > .9;
            const richColour = this.engine.profile === 'gcw' && opaque && fraction >= .15;
            const result = { ...features, smooth, weights, pigment, rowReferences, richColour, energy: totalEnergy, eligible: opaque && (fraction < .15 || richColour) };
            this.references.set(k, result);
            return result;
        }
        catch (error) {
            smooth.delete();
            throw error;
        }
    }
    colourProjection(patch, k) {
        const reference = this.reference(k), smooth = this.smooth(patch);
        try {
            const actual = this.features(smooth), shape = cosine(reference.gray, actual.gray);
            // Project onto the template's strongest chromatic direction. Compression
            // may blur purple strokes, but a swapped hue or grayscale cannot authorize.
            const pigment = [0, 1, 2].map(c => reference.weights.reduce((n, w, i) => n + w * actual.chroma[i * 3 + c], 0));
            const chroma = cosine(reference.pigment, pigment), gain = Math.sqrt(dot(pigment, pigment) / Math.max(1, dot(reference.pigment, reference.pigment)));
            const spatialChroma = cosine(reference.chroma, actual.chroma);
            const borderScore = cosine(reference.border, actual.border);
            return { eligible: reference.eligible, richColour: reference.richColour, templateEnergy: reference.energy, shape, chroma, gain, spatialChroma, borderScore };
        }
        finally {
            smooth.delete();
        }
    }
    calibratedReference(k, size) {
        const key = `${k}:${size}`;
        if (this.calibratedReferences.has(key))
            return this.calibratedReferences.get(key);
        const cv = this.cv, scaled = new cv.Mat(), normalized = new cv.Mat();
        let smooth;
        try {
            cv.resize(this.engine.templates.sources.get(k), scaled, new cv.Size(size, size), 0, 0, cv.INTER_AREA);
            cv.resize(scaled, normalized, new cv.Size(32, 32), 0, 0, cv.INTER_AREA);
            smooth = this.smooth(normalized);
            const pixels = Array.from(smooth.data), reference = { pixels, stable: referenceRows(pixels), border: referenceRows(pixels, true) };
            if (this.calibratedReferences.size >= 128)
                this.calibratedReferences.delete(this.calibratedReferences.keys().next().value);
            this.calibratedReferences.set(key, reference);
            return reference;
        }
        finally {
            scaled.delete();
            normalized.delete();
            smooth?.delete();
        }
    }
    calibratedIdentity(patch, k, size, result) {
        const reference = this.calibratedReference(k, size), smooth = this.smooth(patch);
        try {
            // Yellow counter strokes have a black outline extending into the top
            // artwork band. Exclude that overlay from structure, never from pigment.
            const yellow = [], excluded = new Set();
            for (let y = 8; y < 24; y++)
                for (let x = 4; x < 28; x++) {
                    const i = (y * 32 + x) * 3, [r, g, b] = patch.data.slice(i, i + 3);
                    if (Math.min(r, g) > 90 && Math.min(r, g) - b > 20 && Math.abs(r - g) < 80)
                        yellow.push([x, y]);
                }
            if (yellow.length >= 5)
                for (const [x, y] of yellow)
                    for (let yy = y - 2; yy <= y + 2; yy++)
                        for (let xx = x - 2; xx <= x + 2; xx++)
                            excluded.add((yy * 32 + xx) * 3);
            const stableRows = reference.stable.map(row => row.filter(p => !excluded.has(p.offset))).filter(row => row.length >= 3);
            const stable = identityEvidence(smooth.data, stableRows), border = identityEvidence(smooth.data, reference.border);
            const structure = stable.residual <= .12 && border.residual <= .12 ? 'rows'
                : result.shape >= .8 && result.borderScore >= .65 && stable.residual <= .2 && border.residual <= .12 ? 'whole-and-rows' : null;
            const evidence = { attempted: true, size, structure, residual: stable.residual, borderResidual: border.residual, structurePoints: stable.count };
            let colour = structure ? calibratedColour(reference.pixels, smooth.data) : null, trimmed;
            if (colour && colourRejection(colour)) {
                trimmed = calibratedColour(reference.pixels, smooth.data, true);
                if (!colourRejection(trimmed))
                    colour = trimmed;
            }
            const rejectionReason = !structure || stable.count < pointCount * .8 ? 'calibrated-structure-mismatch'
                : colourRejection(colour);
            result.calibratedEvidence = { ...evidence, ...colour, ...(trimmed && colour !== trimmed ? { trimmed } : {}), rejectionReason };
            if (!rejectionReason)
                Object.assign(result, { reliable: true, identityPath: 'gcw-central-calibrated', rejectionReason: null,
                    identity: colour.hue, chroma: colour.hue, color: colour.hue,
                    score: .4 * (1 - stable.residual) + .15 * (1 - border.residual) + .45 * colour.hue });
        }
        finally {
            smooth.delete();
        }
    }
    identity(rgb, k, box) {
        const patch = this.engine.crop(rgb, box, 32, this.cv.INTER_AREA);
        try {
            const { eligible, richColour, templateEnergy, shape, chroma, gain, spatialChroma, borderScore } = this.colourProjection(patch, k);
            const boundary = this.boundary(rgb, box, richColour);
            const reliable = eligible && templateEnergy > 2000 && shape >= (richColour ? .8 : .75) && borderScore >= .65 && boundary >= 30 && chroma >= (richColour ? .95 : .8) && gain >= .04 && spatialChroma >= (richColour ? .8 : .3);
            const result = { shape, chroma, rawChroma: chroma, color: chroma, identity: chroma, colorGain: gain,
                boundary, borderScore, spatialChroma, reliable, score: reliable ? shape * .4 + borderScore * .15 + chroma * .45 : -1,
                identityPath: 'central-stable', layout: 'central',
                rejectionReason: reliable ? null : shape < .75 ? 'weak-shape' : borderScore < .65 || boundary < 30 ? 'incomplete-artwork-border' : gain < .04 ? 'weak-colour' : 'colour-mismatch' };
            if (!reliable && !richColour && this.engine.profile === 'gcw' && eligible && templateEnergy > 2000 && shape >= .8 && boundary >= 30) {
                // GCW's segmented veil changes whole-patch colour and border contrast.
                // Independent row fits still require fresh pigment and both structures.
                const refs = this.reference(k).rowReferences;
                const stable = identityEvidence(patch.data, refs.stable), border = identityEvidence(patch.data, refs.border);
                const rejectionReason = stable.residual > .1 ? 'row-shape-mismatch' : border.residual > .1 ? 'row-border-mismatch'
                    : stable.colorEnergy <= 2000 || stable.pigmentCount < 12 ? 'weak-row-colour' : stable.chroma < .95 ? 'row-colour-mismatch' : null;
                result.rowEvidence = { attempted: true, residual: stable.residual, borderResidual: border.residual,
                    chroma: stable.chroma, colorEnergy: stable.colorEnergy, pigmentCount: stable.pigmentCount,
                    count: stable.count, borderCount: border.count, rejectionReason };
                if (!rejectionReason)
                    Object.assign(result, { reliable: true, identityPath: 'gcw-central-row', rejectionReason: null,
                        chroma: stable.chroma, color: stable.chroma, identity: stable.chroma,
                        score: shape * .4 + (1 - border.residual) * .15 + stable.chroma * .45 });
            }
            if (!result.reliable && !richColour && this.engine.profile === 'gcw' && eligible && templateEnergy > 2000 && shape >= .6 && boundary >= 30)
                this.calibratedIdentity(patch, k, Math.round(box[3]), result);
            if (!result.reliable && eligible && shape >= .8 && borderScore >= .65 && boundary >= 30 &&
                this.engine.overlayPools && performance.now() < this.engine.deadline &&
                (!result.calibratedEvidence || result.calibratedEvidence.structure)) {
                this.checkOverlay(rgb, patch, k, box, result);
            }
            return result;
        }
        finally {
            patch.delete();
        }
    }
    checkOverlay(rgb, patch, id, box, original) {
        const read = this.engine.centralGlyphReader.read(rgb, box);
        if (!read.usable || !read.complete)
            return;
        const [, left, top, size] = box;
        // Leave the dark glyph outline and resampling fringe out of both fits.
        const covered = read.glyphs.map(({ box: [x, y, w, h] }) => [
            (x - left) * 32 / size - 2, (y - top) * 32 / size - 2,
            (x + w - left) * 32 / size + 2, (y + h - top) * 32 / size + 2,
        ]);
        const visible = (x, y) => !covered.some(([l, t, r, b]) => x >= l && x <= r && y >= t && y <= b);
        const ref = this.calibratedReference(id, size), smooth = this.smooth(patch);
        try {
            const rows = ref.stable.map(row => row.filter(p => visible(p.offset / 3 % 32, Math.floor(p.offset / 96))));
            const shape = identityEvidence(smooth.data, rows), border = identityEvidence(smooth.data, ref.border);
            if (shape.count < pointCount * .8 || shape.residual > .1 || border.residual > .1)
                return;
            const colour = calibratedColour(ref.pixels, smooth.data, true, visible);
            if (colourRejection(colour) || colour.observedEnergy < 2000)
                return;
            const candidate = Object.assign([original.shape, left, top, size], { layout: 'central' });
            const evidence = { ...original, reliable: true, identityPath: 'visible-artwork', rejectionReason: null,
                identity: colour.hue, spatialChroma: colour.spatialChroma, chroma: colour.hue,
                score: .4 * (1 - shape.residual) + .15 * (1 - border.residual) + .45 * colour.hue };
            const pool = this.engine.overlayPools[id];
            const previous = pool.findIndex(entry => this.engine.sameLocation(entry.box, candidate));
            if (previous < 0)
                pool.push({ box: candidate, evidence });
            else if (pool[previous].evidence.score < evidence.score)
                pool[previous] = { box: candidate, evidence };
        }
        finally {
            smooth.delete();
        }
    }
    boundary(rgb, [, x, y, size], innerBorder = false) {
        const pixels = rgb.data, stride = rgb.step[0], inset = Math.max(1, Math.round(size * .02));
        const gray = (xx, yy) => { const i = Math.max(0, Math.min(rgb.rows - 1, Math.round(yy))) * stride + Math.max(0, Math.min(rgb.cols - 1, Math.round(xx))) * 3; return (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3; };
        const bottom = [], right = [];
        for (let p = .35; p < .85; p += .05) {
            bottom.push(Math.abs(gray(x + size * p, y + size - inset) - gray(x + size * p, y + size + inset)));
            right.push(Math.abs(gray(x + size - inset, y + size * p) - gray(x + size + inset, y + size * p)));
        }
        const average = Math.min(bottom.reduce((a, b) => a + b, 0), right.reduce((a, b) => a + b, 0)) / bottom.length;
        // Two digit edges cannot stand in for the enclosing square of a GCW icon.
        if (this.engine.profile === 'gcw') {
            const original = Math.min(average, ...[bottom, right].map(a => a.sort((x, y) => x - y)[Math.floor(a.length / 2)]));
            // Preserve legacy candidate ranking; only the new colourful path uses
            // the seam fallback, so an early displaced candidate cannot replace it.
            if (original >= 30 || !innerBorder)
                return original;
            const contrasts = gcwBorderContrasts(rgb, [1, x, y, size]);
            return Math.max(original, contrasts ? Math.min(...contrasts) : 0);
        }
        return average;
    }
    coarse(rgb, k, tile) {
        const cv = this.cv, e = this.engine, ref = this.reference(k);
        if (!ref.eligible || ref.energy <= 2000)
            return [];
        const factor = 32 / tile.size, area = e.roi(rgb, tile.x, tile.y, tile.width, tile.height), scaled = new cv.Mat();
        cv.resize(area, scaled, new cv.Size(Math.max(32, Math.round(tile.width * factor)), Math.max(32, Math.round(tile.height * factor))), 0, 0, cv.INTER_AREA);
        area.delete();
        const smooth = this.smooth(scaled);
        scaled.delete();
        const gray = new cv.Mat(), refGray = new cv.Mat();
        cv.cvtColor(smooth, gray, cv.COLOR_RGB2GRAY);
        smooth.delete();
        cv.cvtColor(ref.smooth, refGray, cv.COLOR_RGB2GRAY);
        const width = gray.cols - 31, height = gray.rows - 31, scores = new Float32Array(width * height);
        try {
            for (const [weight, x, y, right, bottom] of regions) {
                const a = e.roi(gray, x, y, width + right - x - 1, height + bottom - y - 1), b = e.roi(refGray, x, y, right - x, bottom - y), out = new cv.Mat();
                try {
                    cv.matchTemplate(a, b, out, cv.TM_CCOEFF_NORMED);
                    const data = out.data32F;
                    for (let i = 0; i < scores.length; i++)
                        scores[i] += weight * data[i];
                }
                finally {
                    a.delete();
                    b.delete();
                    out.delete();
                }
            }
            const proposals = [];
            for (let n = 0; n < 2; n++) {
                let best = 0;
                for (let i = 1; i < scores.length; i++)
                    if (scores[i] > scores[best])
                        best = i;
                if (scores[best] < .65)
                    break;
                const x = best % width, y = Math.floor(best / width);
                proposals.push(Object.assign([scores[best], tile.x + x / factor, tile.y + y / factor, tile.size], { layout: 'central' }));
                for (let yy = Math.max(0, y - 12); yy < Math.min(height, y + 13); yy++)
                    for (let xx = Math.max(0, x - 12); xx < Math.min(width, x + 13); xx++)
                        scores[yy * width + xx] = -1;
            }
            return proposals;
        }
        finally {
            gray.delete();
            refGray.delete();
        }
    }
    reset() { this.jobs.clear(); }
    refine(rgb, k, proposal, spread, limit = Infinity) {
        const e = this.engine, [, x, y, size] = proposal, key = `${k}:${x}:${y}:${size}:${spread}`;
        let job = this.jobs.get(key);
        if (!job) {
            const lo = Math.max(12, Math.floor(size * (1 - spread))), hi = Math.ceil(size * (1 + spread));
            const sizes = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).sort((a, b) => Math.abs(a - size) - Math.abs(b - size));
            const candidates = [];
            for (const s of sizes)
                for (let dy = -2; dy <= 2; dy++)
                    for (let dx = -2; dx <= 2; dx++) {
                        const xx = Math.round(x + (size - s) / 2) + dx, yy = Math.round(y + (size - s) / 2) + dy;
                        if (xx >= 0 && yy >= 0 && xx + s <= rgb.cols && yy + s <= rgb.rows)
                            candidates.push([0, xx, yy, s]);
                    }
            job = { candidates, index: 0, best: null };
            this.jobs.set(key, job);
            while (this.jobs.size > 64)
                this.jobs.delete(this.jobs.keys().next().value);
        }
        let best = job.best, bestScore = -Infinity;
        if (best) {
            const current = this.identity(rgb, k, best);
            best[0] = current.shape;
            bestScore = current.reliable ? current.score : current.shape - 2;
        }
        let visited = 0;
        for (; job.index < job.candidates.length; job.index++) {
            if (visited++ >= limit || performance.now() >= e.deadline) {
                job.best = best;
                e.refinePending = true;
                return null;
            }
            const box = Object.assign(job.candidates[job.index].slice(), { layout: 'central' }), evidence = this.identity(rgb, k, box);
            box[0] = evidence.shape;
            const score = evidence.reliable ? evidence.score : evidence.shape - 2;
            // The supplemental path has already proved both structures and pigment.
            // Yield its fresh candidate without changing selection on legacy paths.
            if (evidence.identityPath === 'gcw-central-calibrated' && evidence.reliable && score >= e.threshold) {
                this.jobs.delete(key);
                return box;
            }
            if (score > bestScore) {
                bestScore = score;
                best = box;
            }
        }
        this.jobs.delete(key);
        return best;
    }
    dispose() { for (const r of this.references.values())
        r.smooth.delete(); this.references.clear(); this.calibratedReferences.clear(); this.jobs.clear(); }
}
