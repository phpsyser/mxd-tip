// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { identityReference, identityEvidence, upperRowReference, upperRowEvidence } from './vision-identity.js';
import { assignCandidates } from './vision-assignment.js';
import { sharedGlyphReader } from './vision-glyph-resources.js';
import { CentralIconMatcher } from './vision-central.js';
import { CentralGlyphReader } from './vision-central-glyphs.js';
import { BuffNumberReader } from './vision-numbers.js';
import { readGradientDigits } from './vision-gradient-digits.js';
import { sameDigitBox } from './vision-number-regions.js';
import { GcwSparseMatcher } from './vision-gcw-sparse.js';
import gcwCompressedGlyphs from './gcw-compressed-glyph-bank.json' with { type: 'json' };
import { BuffTemplateCache, searchScales, searchTiles, overlap, MIN_ICON_SIZE, SEARCH_BUDGET_MS } from './vision-scale.js';
/* Pixel matcher migrated from the verified local experiment. No duration metadata. */
const round = v => { const f = Math.floor(v), d = v - f; return d === .5 ? (f % 2 === 0 ? f : f + 1) : Math.round(v); };
const dot = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++)
    n += a[i] * b[i]; return n; };
const sum = a => a.reduce((x, y) => x + y, 0);
const normalize = a => { const mean = sum(a) / a.length; let norm = 0; for (let i = 0; i < a.length; i++) {
    a[i] -= mean;
    norm += a[i] * a[i];
} norm = Math.max(Math.sqrt(norm), 1e-6); for (let i = 0; i < a.length; i++)
    a[i] /= norm; return a; };
const median = a => { const b = [...a].sort((x, y) => x - y), i = Math.floor(b.length / 2); return b.length % 2 ? b[i] : (b[i - 1] + b[i]) / 2; };
const emptyRead = () => ({ candidate: -1, score: 0, margin: 0, value: null });
const weightedNormalize = (values, weights) => {
    const weight = sum(weights), mean = values.reduce((n, v, i) => n + v * weights[i], 0) / Math.max(weight, 1e-6);
    return normalizeWeighted(values.map((v, i) => (v - mean) * Math.sqrt(weights[i])));
};
const normalizeWeighted = values => { const norm = Math.sqrt(dot(values, values)); return values.map(v => v / Math.max(norm, 1e-6)); };
export class BuffVisionEngine {
    configure(intervalMs) { this.baseIntervalMs = intervalMs; }
    constructor(cv, icons, numbers, options = {}) {
        this.profile = options.profile === 'gcw' ? 'gcw' : 'default';
        this.baseIntervalMs = 500;
        this.cv = cv;
        this.assets = { colors: {}, numbers };
        this.kinds = icons.map(icon => icon.id);
        this.threshold = .7287884652614594;
        this.templates = new BuffTemplateCache(cv, icons);
        this.gcwMatcher = this.profile === 'gcw' ? new GcwSparseMatcher(this, icons) : null;
        // MXDC retains every default matcher/digit path. Reuse the transparent
        // bottle evidence only to verify a failed default candidate on fresh pixels.
        this.tintMatcher = options.profile === 'mxdc' ? new GcwSparseMatcher(this, icons) : null;
        this.centralMatcher = new CentralIconMatcher(this);
        this.colorWeights = {};
        this.identityRefs = {};
        for (const k of this.kinds) {
            const entry = this.templates.get(k, 32);
            this.colorWeights[k] = entry.weights;
            this.assets.colors[k] = weightedNormalize(entry.color, entry.weights);
        }
        this.numberBank = numbers.vectors.map(v => Float32Array.from(v));
        this.numberLabels = numbers.labels;
        this.glyphReader = sharedGlyphReader(cv);
        this.centralGlyphReader = new CentralGlyphReader(cv, gcwCompressedGlyphs, this.profile === 'gcw' ? this.glyphReader : null);
        this.numberReader = new BuffNumberReader(cv);
        this.reset();
    }
    reset() {
        this.releaseFrame();
        this.resetTracking();
    }
    resetTracking() {
        this.overlayPools = null;
        this.overlayEvidence = null;
        this.recoveryCursor = 0;
        this.nearbyRecovery = {};
        this.knownRefinements = new Map();
        this.numberReader?.reset();
        this.gradientEvidence = new Map();
        this.centralMatcher.reset();
        this.seeds = {};
        this.lossSince = {};
        this.row = null;
        this.bottom = null;
        this.shape = null;
        this.regionKey = null;
        this.cursor = 0;
        this.observedIdentity = {};
        this.identityHits = {};
        this.numberFrames = {};
        this.numberSearches = {};
        this.hudSearches = {};
        this.knownSearches = {};
        this.knownSearchComplete = {};
        this.refinements = new Map();
        this.audits = {};
        this.panelUntil = {};
        this.relocations = {};
        this.previous = {};
        this.references = {};
        this.searched = new Set();
        this.searches = {};
        this.searchStatus = {};
        this.diagnostics = {};
        for (const k of this.kinds) {
            this.references[k] = [];
            this.searches[k] = null;
        }
    }
    releaseFrame() {
        for (const key of ['frameRgba', 'frameRgb', 'regionRgb']) {
            this[key]?.delete();
            this[key] = null;
        }
    }
    dispose() { this.releaseFrame(); this.numberReader.dispose(); this.centralMatcher.dispose(); this.gcwMatcher?.dispose(); this.tintMatcher?.dispose(); this.templates.dispose(); this.identityRefs = {}; this.identityCache?.clear(); }
    forgetEvidence(id) {
        this.numberReader.forget(id);
        this.gradientEvidence.delete(id);
        // Once disappearance is confirmed, the old slot is no longer the target's
        // location. Its scenery/occlusion must not turn a known absence into unknown.
        // Keep the search seed and template for fast reapplication discovery.
        delete this.previous[id];
        this.references[id] = [];
        delete this.panelUntil[id];
        delete this.relocations[id];
        delete this.numberFrames[id];
        delete this.numberSearches[id];
    }
    roi(m, x, y, w, h) { return m.roi(new this.cv.Rect(x, y, w, h)); }
    feature(rgb) { const cv = this.cv, g8 = new cv.Mat(), g = new cv.Mat(), dx = new cv.Mat(); cv.cvtColor(rgb, g8, cv.COLOR_RGB2GRAY); g8.convertTo(g, cv.CV_32F); cv.Sobel(g, dx, cv.CV_32F, 1, 0, 3); g8.delete(); return [g, dx]; }
    crop(rgb, box, size, interpolation) {
        const cv = this.cv, [, xx, yy, ss] = box, x = Math.trunc(xx), y = Math.trunc(yy), s = Math.trunc(ss), padded = new cv.Mat(), out = new cv.Mat();
        const left = Math.max(0, x), top = Math.max(0, y), right = Math.min(rgb.cols, x + s), bottom = Math.min(rgb.rows, y + s);
        if (right <= left || bottom <= top) {
            padded.delete();
            out.delete();
            return cv.Mat.zeros(size, size, cv.CV_8UC3);
        }
        const roi = this.roi(rgb, left, top, right - left, bottom - top);
        cv.copyMakeBorder(roi, padded, top - y, y + s - bottom, left - x, x + s - right, cv.BORDER_REPLICATE);
        cv.resize(padded, out, new cv.Size(size, size), 0, 0, interpolation);
        roi.delete();
        padded.delete();
        return out;
    }
    exact(g, dx, regions, size, px, py, radius = 3) {
        const cv = this.cv, nw = g.cols - size + 1, nh = g.rows - size + 1, ax = Math.max(0, px - radius), ay = Math.max(0, py - radius), bx = Math.min(nw - 1, px + radius), by = Math.min(nh - 1, py + radius);
        if (ax > bx || ay > by)
            return [-1, 0, 0];
        const w = bx - ax + 1, h = by - ay + 1, scores = new Float32Array(w * h);
        for (const r of regions) {
            const a = new cv.Mat(), b = new cv.Mat(), rg = this.roi(g, ax + r.x, ay + r.y, w + r.gray.cols - 1, h + r.gray.rows - 1), rx = this.roi(dx, ax + r.x, ay + r.y, w + r.gray.cols - 1, h + r.gray.rows - 1);
            cv.matchTemplate(rg, r.gray, a, cv.TM_CCOEFF_NORMED);
            cv.matchTemplate(rx, r.dx, b, cv.TM_CCOEFF_NORMED);
            const grayScores = a.data32F, edgeScores = b.data32F;
            for (let i = 0; i < scores.length; i++)
                scores[i] += r.weight * (.45 * grayScores[i] + .55 * edgeScores[i]);
            rg.delete();
            rx.delete();
            a.delete();
            b.delete();
        }
        let imax = 0;
        for (let i = 1; i < scores.length; i++)
            if (scores[i] > scores[imax])
                imax = i;
        return [scores[imax], imax % w + ax, Math.floor(imax / w) + ay];
    }
    smoothedIdentity(patch, k, size, reference, smoothed) {
        const cv = this.cv;
        if (!reference.smoothed) {
            const small = new cv.Mat(), normalized = new cv.Mat();
            try {
                cv.resize(this.templates.sources.get(k), small, new cv.Size(size, size), 0, 0, cv.INTER_AREA);
                cv.resize(small, normalized, new cv.Size(32, 32), 0, 0, cv.INTER_AREA);
                cv.GaussianBlur(normalized, smoothed, new cv.Size(5, 5), 0, 0, cv.BORDER_REPLICATE);
                // Keep the same alpha mask and countdown exclusions as the raw reference.
                // Only plain feature arrays survive; the size-keyed reference cache is bounded.
                const pixels = smoothed.data;
                reference.smoothed = reference.map(row => row.map(({ offset }) => ({ offset, color: Array.from(pixels.slice(offset, offset + 3)) })));
                if (reference.upperAlpha) {
                    reference.upper = upperRowReference(pixels, reference.upperAlpha);
                    delete reference.upperAlpha;
                }
            }
            finally {
                small.delete();
                normalized.delete();
            }
        }
        cv.GaussianBlur(patch, smoothed, new cv.Size(5, 5), 0, 0, cv.BORDER_REPLICATE);
        return identityEvidence(smoothed.data, reference.smoothed);
    }
    identity(rgb, k, b) {
        const overlay = this.overlayEvidence?.get(b);
        if (overlay?.id === k)
            return overlay.evidence;
        const key = k + ':' + (b.backgroundCorrected ? 'mxdc-background' : b.gradientAligned ? 'gradient-aligned' : b.layout ?? 'legacy') + ':' + b.join(','), cached = this.identityCache?.get(key);
        if (cached)
            return cached;
        const started = performance.now();
        try {
            if (b.backgroundCorrected && this.tintMatcher?.has(k)) {
                const result = this.tintMatcher.identity(rgb, k, b, true);
                Object.assign(result, { layout: 'lower-left', identityPath: 'mxdc-background', backgroundCorrection: { ...b.primaryRejection,
                        correctedPigmentCount: result.pigmentCount, cellMinimum: Math.max(b[3] + 1, Math.ceil(b[3] * 1.04) - 1), rejection: result.rejectionReason } });
                this.identityCache?.set(key, result);
                return result;
            }
            if (this.gcwMatcher?.has(k)) {
                const result = b.layout === 'gcw-warm' ? this.gcwMatcher.warmIdentity(rgb, k, b) : this.gcwMatcher.identity(rgb, k, b);
                this.identityCache?.set(key, result);
                return result;
            }
            if (b.layout === 'central') {
                const result = this.centralMatcher.identity(rgb, k, b);
                this.identityCache?.set(key, result);
                return result;
            }
            const p = this.crop(rgb, b, 32, this.cv.INTER_AREA), values = [], pixels = p.data;
            let blurred;
            try {
                for (let y = 0; y < 32; y++)
                    for (let x = 0; x < 32; x++)
                        if ((y >= 3 && y < 14 && x >= 3 && x < 29) || (y >= 13 && y < 23 && x >= 14 && x < 29) || (y >= 23 && y < 29 && x >= 17 && x < 29)) {
                            const i = (y * 32 + x) * 3;
                            values.push(pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255);
                        }
                const color = dot(weightedNormalize(values, this.colorWeights[k]), this.assets.colors[k]);
                const refKey = k + ':' + b[3];
                let reference = this.identityRefs[refKey];
                if (!reference) {
                    const small = new this.cv.Mat(), normalized = new this.cv.Mat(), mask = this.cv.matFromArray(32, 32, this.cv.CV_8UC1, this.templates.alpha.get(k)), maskSmall = new this.cv.Mat(), maskNormalized = new this.cv.Mat();
                    try {
                        this.cv.resize(this.templates.sources.get(k), small, new this.cv.Size(b[3], b[3]), 0, 0, this.cv.INTER_AREA);
                        this.cv.resize(small, normalized, new this.cv.Size(32, 32), 0, 0, this.cv.INTER_AREA);
                        this.cv.resize(mask, maskSmall, new this.cv.Size(b[3], b[3]), 0, 0, this.cv.INTER_AREA);
                        this.cv.resize(maskSmall, maskNormalized, new this.cv.Size(32, 32), 0, 0, this.cv.INTER_AREA);
                        reference = identityReference(normalized.data, maskNormalized.data);
                        reference.pigmented = identityEvidence(normalized.data, reference).colorEnergy > 2000;
                        reference.opaque = sum(this.templates.alpha.get(k)) >= 32 * 32 * 255 * .9;
                        if (this.profile !== 'gcw' && reference.opaque && reference.pigmented)
                            reference.upperAlpha = maskNormalized.data.slice();
                        this.identityRefs[refKey] = reference;
                        if (Object.keys(this.identityRefs).length > 128)
                            delete this.identityRefs[Object.keys(this.identityRefs)[0]];
                    }
                    finally {
                        small.delete();
                        normalized.delete();
                        mask.delete();
                        maskSmall.delete();
                        maskNormalized.delete();
                    }
                }
                const evidence = identityEvidence(pixels, reference), rawChroma = evidence.chroma;
                const learned = this.observedIdentity[k];
                if (learned && Math.abs(learned.size - b[3]) <= 2) {
                    const current = identityEvidence(pixels, learned.rows);
                    if (current.colorEnergy > 2000 && current.pigmentCount >= 12)
                        evidence.chroma = Math.max(evidence.chroma, current.chroma);
                }
                const hasPigment = reference.pigmented && evidence.chromaticFraction >= .03;
                // Geometry localizes; colour independently authorizes. A strong silhouette
                // cannot rescue a different pigment. Low colour signal is not identity proof.
                // Sparse artwork must reject similar-coloured fragments even after learning.
                // Opaque artwork retains its colour check: subpixel scaling can raise its residual.
                const structureReliable = evidence.residual < .3 || hasPigment && reference.opaque;
                // Near-neutral artwork needs stronger geometry because colour cannot verify identity.
                const minimumShape = hasPigment ? .65 : .8;
                let reliable = b[0] >= minimumShape && structureReliable && (!hasPigment || evidence.colorEnergy > 2000 && evidence.pigmentCount >= 12 && evidence.chroma >= .8);
                let identity = hasPigment ? evidence.chroma : Math.max(0, 1 - evidence.residual);
                let identityPath = reliable ? (hasPigment && rawChroma < .8 ? 'learned' : 'raw') : 'rejected', smoothed = null;
                // Dark, video-compressed fine colour strokes can disagree pixel by pixel.
                // Compare their low-frequency pigment only with independently strong geometry
                // and a small raw residual; smoothing must never rescue a different silhouette.
                const alignedGradient = b.gradientAligned && b[0] >= .77 && b[0] < .8;
                if (!reliable && hasPigment && (b[0] >= .8 || alignedGradient) && evidence.residual <= .2) {
                    blurred = new this.cv.Mat();
                    smoothed = this.smoothedIdentity(p, k, b[3], reference, blurred);
                    if (smoothed.colorEnergy > 2000 && smoothed.pigmentCount >= 12 && smoothed.chroma >= (alignedGradient ? .81 : .8)) {
                        reliable = true;
                        identity = smoothed.chroma;
                        identityPath = alignedGradient ? 'gradient-aligned' : 'smoothed';
                    }
                }
                let colourProjection;
                if (!reliable && this.profile !== 'gcw') {
                    const started = performance.now();
                    colourProjection = { attempted: false, locatorShape: b[0], residual: evidence.residual,
                        colorEnergy: smoothed?.colorEnergy ?? 0, pigmentCount: smoothed?.pigmentCount ?? 0 };
                    let reason = b[0] < .8 ? 'weak-shape' : evidence.residual > .2 ? 'high-residual'
                        : !smoothed || smoothed.colorEnergy <= 2000 || smoothed.pigmentCount < 12 ? 'weak-smoothed-colour' : null;
                    if (!reason) {
                        const projectedReference = this.centralMatcher.reference(k);
                        Object.assign(colourProjection, { eligible: projectedReference.eligible, templateEnergy: projectedReference.energy });
                        reason = !projectedReference.eligible ? 'ineligible-template' : projectedReference.energy <= 2000 ? 'weak-template-colour' : null;
                        if (!reason) {
                            Object.assign(colourProjection, this.centralMatcher.colourProjection(p, k), { attempted: true });
                            reason = colourProjection.chroma < .95 ? 'hue-mismatch' : colourProjection.gain < .04 ? 'weak-colour'
                                : colourProjection.spatialChroma < .30 ? 'spatial-colour-mismatch' : null;
                            if (!reason) {
                                reliable = true;
                                identity = colourProjection.chroma;
                                identityPath = 'projected-colour';
                            }
                        }
                    }
                    Object.assign(colourProjection, { rejectionReason: reason, elapsedMs: performance.now() - started });
                }
                // Only a strong, independently localized opaque icon may retry a failed
                // colour projection. Reuse this frame's blur and the original alpha mask.
                let upperRows;
                if (!reliable && colourProjection?.attempted && reference.upper && b[0] >= .85) {
                    upperRows = upperRowEvidence(blurred.data, reference.upper);
                    if (!upperRows.rejectionReason) {
                        reliable = true;
                        identity = upperRows.hue;
                        identityPath = 'upper-row-colour';
                    }
                }
                const rejectionReason = reliable ? null : b[0] < minimumShape ? 'weak-shape' : !structureReliable || !hasPigment ? 'high-residual'
                    : smoothed ? (smoothed.colorEnergy <= 2000 || smoothed.pigmentCount < 12 ? 'weak-smoothed-colour' : 'smoothed-colour-mismatch')
                        : evidence.colorEnergy <= 2000 || evidence.pigmentCount < 12 ? 'weak-colour' : b[0] < .8 ? 'colour-mismatch-weak-shape'
                            : evidence.residual > .2 ? 'colour-mismatch-high-residual' : 'colour-mismatch';
                const result = { ...evidence, rawChroma, smoothedChroma: smoothed?.chroma ?? null, colourProjection, upperRows, identityPath, rejectionReason, shape: b[0], color, identity, reliable, score: reliable ? b[0] * .55 + identity * .45 : -1 };
                this.identityCache?.set(key, result);
                return result;
            }
            finally {
                blurred?.delete();
                p.delete();
            }
        }
        finally {
            if (this.stageCosts)
                this.stageCosts.identityMs += performance.now() - started;
        }
    }
    verify(rgb, k, b) { return this.identity(rgb, k, b).score; }
    recordIdentity(k, identity) {
        Object.assign(this.diagnostics[k], { shapeScore: identity.shape, identityScore: identity.identity, colorResidual: identity.residual,
            layout: identity.layout ?? 'lower-left', colorGain: identity.colorGain,
            spatialChroma: identity.spatialChroma,
            borderScore: identity.borderScore,
            rowEvidence: identity.rowEvidence,
            calibratedEvidence: identity.calibratedEvidence,
            boundaryContrast: identity.boundary,
            rawChroma: identity.rawChroma, smoothedChroma: identity.smoothedChroma, colourProjection: identity.colourProjection, upperRows: identity.upperRows, identityPath: identity.identityPath, identityRejection: identity.rejectionReason });
        if (this.profile === 'gcw')
            Object.assign(this.diagnostics[k], { profile: this.profile, outline: identity.outline, colorModel: identity.colorModel, pigmentDirection: identity.pigmentDirection, neutralCount: identity.neutralCount, neutralHue: identity.neutralHue, neutralChroma: identity.neutralChroma, chroma: identity.chroma, foreground: identity.foreground, pigmentCount: identity.pigmentCount, colorEnergy: identity.colorEnergy, hue: identity.hue, normalizedHue: identity.normalizedHue, normalizedChroma: identity.normalizedChroma, artworkBox: identity.artworkBox, cellBox: identity.cellBox, cellContrasts: identity.cellContrasts, overlay: identity.overlay });
        if (identity.backgroundCorrection)
            this.diagnostics[k].backgroundCorrection = identity.backgroundCorrection;
    }
    // Return masked correlations in normalized pyramid pixels. No coarse score is a final match.
    coarse(rgb, k, tile, source = 'region') {
        const begin = performance.now();
        if (this.gcwMatcher?.has(k)) {
            try {
                return this.gcwMatcher.coarse(rgb, k, tile);
            }
            finally {
                this.stageCosts.coarseMs += performance.now() - begin;
            }
        }
        const normalized = 32, padding = 4;
        const cv = this.cv, factor = normalized / tile.size, area = this.roi(rgb, tile.x, tile.y, tile.width, tile.height), scaled = new cv.Mat(), padded = new cv.Mat();
        cv.resize(area, scaled, new cv.Size(Math.max(normalized, round(tile.width * factor)), Math.max(normalized, round(tile.height * factor))), 0, 0, cv.INTER_AREA);
        area.delete();
        cv.copyMakeBorder(scaled, padded, padding, padding, padding, padding, cv.BORDER_REPLICATE);
        scaled.delete();
        const [g, dx] = this.feature(padded);
        padded.delete();
        const entry = this.templates.get(k, normalized), w = g.cols - normalized + 1, h = g.rows - normalized + 1, scores = new Float32Array(w * h);
        try {
            // Every normalized pixel can propose a location. Sampling both positions
            // and template features on a 4px grid aliases small artwork (e.g. x1.5)
            // and discards real matches before original-pixel refinement gets a turn.
            for (const r of entry.regions) {
                for (const [feature, template, weight] of [[g, r.gray, .45], [dx, r.dx, .55]]) {
                    const values = template.data32F;
                    let total = 0, square = 0;
                    for (const value of values) {
                        total += value;
                        square += value * value;
                    }
                    // OpenCV returns 1 for a constant template: it carries no evidence.
                    if (square - total * total / values.length < 1e-6)
                        continue;
                    const area = this.roi(feature, r.x, r.y, w + template.cols - 1, h + template.rows - 1), matched = new cv.Mat();
                    try {
                        cv.matchTemplate(area, template, matched, cv.TM_CCOEFF_NORMED);
                        // Embind's data32F getter creates a typed-array view. Cache it once,
                        // rather than allocating a view for every output pixel.
                        const correlations = matched.data32F, weighted = r.weight * weight;
                        for (let i = 0; i < scores.length; i++)
                            scores[i] += weighted * correlations[i];
                    }
                    finally {
                        area.delete();
                        matched.delete();
                    }
                }
            }
            const out = [];
            let peak = -1;
            for (let n = 0; n < 4; n++) {
                let best = 0;
                for (let i = 1; i < scores.length; i++)
                    if (scores[i] > scores[best])
                        best = i;
                const score = scores[best], x = best % w, y = Math.floor(best / w);
                if (n === 0)
                    peak = score;
                if (score < .3 || (score < .45 && out.length))
                    break;
                out.push([score, tile.x + (x - padding) / factor, tile.y + (y - padding) / factor, tile.size]);
                const radius = normalized * 3 / 8;
                for (let yy = Math.max(0, y - radius); yy < Math.min(h, y + radius + 1); yy++)
                    for (let xx = Math.max(0, x - radius); xx < Math.min(w, x + radius + 1); xx++)
                        scores[yy * w + xx] = -2;
            }
            const diagnostic = this.diagnostics[k];
            if (diagnostic) {
                diagnostic.coarseScore = Math.max(diagnostic.coarseScore ?? -1, peak);
                const searches = diagnostic.proposalSearches ??= [];
                searches.push({ source, tile: [tile.x, tile.y, tile.width, tile.height], size: tile.size, normalized, candidates: out.length, score: peak });
                if (searches.length > 8)
                    searches.shift();
            }
            // A new layout must not displace a stronger complete legacy proposal.
            return [...out, ...this.centralMatcher.coarse(rgb, k, tile)].sort((a, b) => (b[0] - (b.layout === 'central' ? .2 : 0)) - (a[0] - (a.layout === 'central' ? .2 : 0)));
        }
        finally {
            g.delete();
            dx.delete();
            this.stageCosts.coarseMs += performance.now() - begin;
        }
    }
    refine(rgb, k, proposal, spread = .12) {
        this.refinePending = false;
        if (performance.now() >= this.deadline) {
            this.refinePending = true;
            return null;
        }
        if (proposal.layout === 'gcw-warm')
            return this.gcwMatcher.refineWarm(rgb, k, proposal, spread);
        if (proposal.layout === 'central') {
            if (this.profile === 'gcw' && !this.gcwMatcher?.has(k))
                return this.refineKnown(rgb, k, proposal, spread, Infinity, false);
            // Prefer the complete original artwork whenever it is still verifiable.
            // The alternate mask is for an obscured centre, not a new identity shortcut.
            const legacy = this.refine(rgb, k, proposal.slice(), spread);
            if (legacy && this.verify(rgb, k, legacy) >= this.threshold)
                return legacy;
            this.refinePending = false;
            const central = this.centralMatcher.refine(rgb, k, proposal, spread);
            if (central && this.verify(rgb, k, central) >= this.threshold) {
                const full = this.refine(rgb, k, central.slice(), .12);
                if (full && this.verify(rgb, k, full) >= this.threshold)
                    return full;
                if (this.refinePending)
                    return null;
                this.refinePending = false;
            }
            return central;
        }
        const begin = performance.now();
        const cv = this.cv, [, x, y, size] = proposal, maximum = Math.min(rgb.rows, rgb.cols);
        const sparse = this.gcwMatcher?.has(k), templates = sparse ? this.gcwMatcher.templates : this.templates;
        const lo = Math.max(MIN_ICON_SIZE, Math.floor(size * (1 - spread))), hi = Math.min(maximum, Math.ceil(size * (1 + spread)));
        const pad = Math.max(5, Math.ceil(size * .12)), left = Math.max(0, Math.floor(x - pad)), top = Math.max(0, Math.floor(y - pad));
        const right = Math.min(rgb.cols, Math.ceil(x + size + pad)), bottom = Math.min(rgb.rows, Math.ceil(y + size + pad));
        if (right - left < lo || bottom - top < lo)
            return null;
        const area = this.roi(rgb, left, top, right - left, bottom - top), padded = new cv.Mat();
        cv.copyMakeBorder(area, padded, 4, 4, 4, 4, cv.BORDER_REPLICATE);
        area.delete();
        const [g, dx] = this.gcwMatcher?.has(k) ? this.gcwMatcher.feature(padded) : this.feature(padded);
        padded.delete();
        let best = null, bestScore = -Infinity;
        const candidates = [];
        try {
            const key = k + ':' + proposal.slice(1).map(Math.round).join(',') + ':' + spread;
            let job = this.refinements.get(key);
            if (!job) {
                const scales = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).sort((a, b) => Math.abs(a - size) - Math.abs(b - size));
                job = { scales, index: 0, best: null };
                this.refinements.set(key, job);
            }
            if (job.best) {
                const s = job.best[3], entry = templates.get(k, s), [score, xx, yy] = this.exact(g, dx, entry.regions, s, round(job.best[1] - left) + 4, round(job.best[2] - top) + 4, 2);
                templates.release(entry);
                best = [score, xx + left - 4, yy + top - 4, s];
                bestScore = score;
            }
            for (; job.index < job.scales.length; job.index++) {
                if (performance.now() >= this.deadline) {
                    job.best = best;
                    this.refinePending = true;
                    return null;
                }
                const s = job.scales[job.index];
                const entry = templates.get(k, s), [score, xx, yy] = this.exact(g, dx, entry.regions, s, round(x + size / 2 - s / 2 - left) + 4, round(y + size / 2 - s / 2 - top) + 4, Math.max(4, Math.ceil(size / 8)));
                templates.release(entry);
                const candidate = [score, xx + left - 4, yy + top - 4, s], verified = score;
                candidates.push(candidate);
                if (verified > bestScore) {
                    best = candidate;
                    bestScore = verified;
                }
            }
            this.refinements.delete(key);
            // Subpixel scaling can favour a displaced contour over the correct pigment.
            // Keep this fallback out of neutral and transparent ordinary artwork.
            const bestIdentity = best && !sparse && bestScore >= .8 ? this.identity(rgb, k, best) : null;
            const reference = bestIdentity ? this.identityRefs[k + ':' + best[3]] : null;
            const ordinary = reference?.opaque && reference.pigmented && bestIdentity.chromaticFraction >= .03;
            if (best && (sparse || ordinary) && !candidates.some(b => b[0] >= bestScore - .035 && this.verify(rgb, k, b) >= this.threshold)) {
                const probes = [...candidates].sort((a, b) => b[0] - a[0]).slice(0, 3);
                for (const base of probes) {
                    const s = base[3], entry = templates.get(k, s);
                    try {
                        for (const [ox, oy] of [[1, 0], [0, 1], [1, 1], [-1, 0], [0, -1], [-1, -1], [1, -1], [-1, 1]]) {
                            if (performance.now() >= this.deadline)
                                break;
                            const [score, xx, yy] = this.exact(g, dx, entry.regions, s, round(base[1] - left) + 4 + ox, round(base[2] - top) + 4 + oy, 0);
                            const candidate = [score, xx + left - 4, yy + top - 4, s];
                            if (score >= bestScore - (sparse ? .07 : .035) && score >= (sparse ? .7 : .8) && this.verify(rgb, k, candidate) >= this.threshold)
                                candidates.push(candidate);
                        }
                    }
                    finally {
                        templates.release(entry);
                    }
                }
            }
        }
        finally {
            g.delete();
            dx.delete();
            this.stageCosts.refineMs += performance.now() - begin;
        }
        if (!best)
            return null;
        const compatible = [best, ...candidates].filter(b => b[0] >= bestScore - (this.gcwMatcher?.has(k) ? .07 : .035) && this.verify(rgb, k, b) >= this.threshold).sort((a, b) => this.verify(rgb, k, b) - this.verify(rgb, k, a));
        best = compatible[0] ?? best;
        const [, xx, yy, ss] = best, visible = Math.max(0, Math.min(rgb.cols, xx + ss) - Math.max(0, xx)) * Math.max(0, Math.min(rgb.rows, yy + ss) - Math.max(0, yy));
        if (visible / (ss * ss) < .8)
            return null;
        return best;
    }
    sameLocation(a, b) {
        const smaller = Math.min(a[3], b[3]), larger = Math.max(a[3], b[3]);
        const dx = Math.abs(a[1] + a[3] / 2 - b[1] - b[3] / 2), dy = Math.abs(a[2] + a[3] / 2 - b[2] - b[3] / 2);
        return dx <= larger * .25 && dy <= larger * .25;
    }
    refineKnown(rgb, k, proposal, spread = .04, limit = Infinity, known = true) {
        if (this.seeds[k]?.layout === 'gcw-warm' && !proposal.layout)
            proposal = Object.assign(proposal.slice(), { layout: 'gcw-warm' });
        if (this.profile !== 'gcw' || this.gcwMatcher?.has(k))
            return this.refine(rgb, k, proposal, spread);
        const reference = this.centralMatcher.reference(k);
        if (!reference.eligible || reference.energy <= 2000)
            return this.refine(rgb, k, proposal.slice(), spread);
        const key = `${k}:${proposal.slice(1).join(',')}:${spread}`;
        let phase = this.knownRefinements.get(key);
        if (!phase) {
            const legacy = this.refine(rgb, k, proposal.slice(), spread);
            if (this.refinePending)
                return null;
            if (legacy && this.verify(rgb, k, legacy) >= this.threshold)
                return legacy;
            phase = 'central';
            this.knownRefinements.set(key, phase);
            while (this.knownRefinements.size > 64)
                this.knownRefinements.delete(this.knownRefinements.keys().next().value);
        }
        // A remembered box is only geometry: authorize it again on this image.
        const central = Object.assign(proposal.slice(), { layout: 'central' });
        this.refinePending = false;
        if (performance.now() >= this.deadline) {
            this.refinePending = true;
            return null;
        }
        const identity = this.identity(rgb, k, central);
        if (identity.reliable && (known || identity.identityPath === 'gcw-central-calibrated')) {
            central[0] = identity.shape;
            this.knownRefinements.delete(key);
            return central;
        }
        const result = this.centralMatcher.refine(rgb, k, central, spread, limit);
        if (!this.refinePending)
            this.knownRefinements.delete(key);
        return result;
    }
    revisitNearby(rgb, k, t, detections) {
        const seed = this.seeds[k];
        if (!seed)
            return;
        const geometry = seed.slice(1).join(',');
        let job = this.nearbyRecovery[k];
        if (!job || job.geometry !== geometry)
            job = this.nearbyRecovery[k] = { geometry, index: 0 };
        const pitch = Math.max(seed[3], ...Object.values(this.seeds).map(b => b[3]));
        // Check the nearest cells at native size first. scanKnown still covers
        // more distant cells and scale changes independently.
        const steps = this.profile === 'gcw' ? [-1, 1, -2, 2, -3, 3, -4, 4] : [-1, 1, -2, 2];
        let completed = 0;
        while (performance.now() < this.deadline && completed < steps.length) {
            const proposal = [seed[0], seed[1] + steps[job.index % steps.length] * pitch, seed[2], seed[3]];
            if (proposal[1] < 0 || proposal[1] + proposal[3] > rgb.cols) {
                job.index++;
                completed++;
                continue;
            }
            const box = this.refineKnown(rgb, k, proposal, this.profile === 'gcw' ? .04 : 0, 4);
            job.index++;
            completed++;
            // Each slot keeps its own refinement job. Rotate even when it yields,
            // so one negative patch cannot delay freshly reapplied neighboring art.
            if (this.refinePending) {
                this.diagnostics[k].recoveryDeferred = 'nearby';
                continue;
            }
            if (this.accept(rgb, k, box)) {
                detections[k] = box;
                this.searchStatus[k] = 'found';
                break;
            }
        }
        this.diagnostics[k].nearbyCursor = job.index;
    }
    scanKnown(rgb, k, seed, audit = false) {
        const key = k + ':' + audit, geometry = seed.slice(1).join(',');
        let job = this.knownSearches[key];
        this.knownSearchComplete[k] = false;
        if (!job || job.geometry !== geometry) {
            const size = seed[3], top = Math.max(0, Math.floor(seed[2] - size * .25)), pitch = Math.max(size, ...Object.values(this.seeds).map(box => box[3]));
            const near = audit ? [] : [-1, 1, -2, 2, -3, 3, -4, 4].map(step => ({ proposal: [seed[0], seed[1] + step * pitch, seed[2], size] }));
            const strip = searchTiles(rgb.cols, Math.min(rgb.rows - top, Math.ceil(size * 1.5)), size).map(tile => ({ tile: { ...tile, y: tile.y + top }, source: 'row' }));
            const region = searchTiles(rgb.cols, rgb.rows, size).map(tile => ({ tile, source: audit ? 'audit' : 'known-region' }));
            job = this.knownSearches[key] = { geometry, index: 0, jobs: [...near, ...(audit ? [] : strip), ...region], proposals: [], matches: [] };
        }
        while (performance.now() < this.deadline && job.index < job.jobs.length) {
            const task = job.jobs[job.index];
            if (task.proposal) {
                const box = this.refineKnown(rgb, k, task.proposal, .12);
                if (!this.refinePending)
                    job.index++;
                if (this.accept(rgb, k, box)) {
                    delete this.knownSearches[key];
                    return [box];
                }
            }
            else if (!job.proposals.length && !task.loaded) {
                job.proposals = this.coarse(rgb, k, task.tile, task.source);
                task.loaded = true;
            }
            else if (job.proposals.length) {
                // This sweep already has a measured icon size. Broad scale changes
                // remain covered by the independent pyramid and local 12% tracking.
                const box = this.refine(rgb, k, job.proposals[0], .04);
                if (!this.refinePending)
                    job.proposals.shift();
                if (this.accept(rgb, k, box))
                    job.matches.push(box);
            }
            else {
                job.index++;
                // Deferred candidates are never accepted with scores from old pixels.
                const fresh = job.matches.map(box => this.refine(rgb, k, box, .04)).filter(box => this.accept(rgb, k, box));
                job.matches = [];
                if (fresh.length) {
                    if (!audit || job.index >= job.jobs.length)
                        delete this.knownSearches[key];
                    return fresh.sort((a, b) => this.verify(rgb, k, b) - this.verify(rgb, k, a));
                }
            }
        }
        if (job.index >= job.jobs.length) {
            this.knownSearchComplete[k] = true;
            delete this.knownSearches[key];
        }
        this.diagnostics[k].knownSearch = { done: job.index, total: job.jobs.length, audit };
        return [];
    }
    startSearch(rgb, k, t) {
        const preferred = this.seeds[k]?.[3] ?? this.row?.[1] ?? 32, scales = searchScales(rgb.cols, rgb.rows, preferred);
        const tiles = scales.map(size => searchTiles(rgb.cols, rgb.rows, size)), jobs = [];
        const seed = this.seeds[k];
        if (seed)
            for (const radius of [1, 2, 4])
                for (const factor of [1, .8, 1.2]) {
                    const size = Math.max(MIN_ICON_SIZE, Math.min(Math.min(rgb.cols, rgb.rows), round(seed[3] * factor)));
                    const x = Math.max(0, round(seed[1] - radius * seed[3])), y = Math.max(0, round(seed[2] - radius * seed[3]));
                    const width = Math.min(rgb.cols - x, round(seed[3] * (radius * 2 + 1))), height = Math.min(rgb.rows - y, round(seed[3] * (radius * 2 + 1)));
                    jobs.push(...searchTiles(width, height, size).map(tile => ({ ...tile, x: tile.x + x, y: tile.y + y })));
                }
        // Round-robin scales at each tile rank: check the upper right before traversing left/lower rows.
        for (let i = 0; tiles.some(list => i < list.length); i++)
            for (const list of tiles)
                if (list[i])
                    jobs.push(list[i]);
        return this.searches[k] = { jobs, index: 0, startedAt: t, candidates: [], lastAudit: t, complete: false };
    }
    discoverHud(rgb, k, anchors, deadline) {
        const anchor = anchors[0], preferred = anchor?.[3] ?? this.row?.[1] ?? this.templates.sources.get(k).cols;
        let search = this.hudSearches[k];
        if (!search || (anchor && Math.abs(Math.log(preferred / search.preferred)) > .12)) {
            // Prioritize plausible HUD sizes without excluding larger artwork from
            // the independent full-region pyramid. Very large scenery proposals must
            // not hold the fast revisit queue for tens of seconds.
            const hotMaximum = Math.min(rgb.rows, Math.max(preferred * 4, (this.scene?.rgb.rows ?? rgb.rows) / 12));
            // The 12% original-pixel refinement covers the gaps of this coarser
            // discovery pyramid; the independent broad search keeps its finer scales.
            const scales = searchScales(rgb.cols, hotMaximum, preferred, 2 ** (1 / 4));
            const tiles = scales.map(size => searchTiles(rgb.cols, Math.min(rgb.rows, Math.ceil(size * 3)), size));
            const jobs = [];
            // Interleave scales at each horizontal tile rank. Long rows and window
            // title bars get the same bounded fast path as the rightmost HUD slots.
            for (let i = 1; tiles.some(list => i < list.length); i++)
                for (const list of tiles)
                    if (list[i])
                        jobs.push(list[i]);
            const priority = tiles.map(list => list[0]);
            search = this.hudSearches[k] = { preferred, index: 0, priorityIndex: 0, sweepIndex: 0, priority, jobs, proposals: [] };
        }
        const overall = this.deadline;
        this.deadline = Math.min(overall, deadline);
        try {
            while (performance.now() < this.deadline) {
                if (!search.proposals.length) {
                    // Revisit the right edge regularly even during a long full-width
                    // sweep, so newly applied BUFFs cannot wait for hundreds of tiles.
                    const sweep = search.index++ % 3 === 2 && search.jobs.length > 0;
                    const tile = sweep ? search.jobs[search.sweepIndex++ % search.jobs.length] : search.priority[search.priorityIndex++ % search.priority.length];
                    search.proposals = this.coarse(rgb, k, tile, 'hud').filter(box => box[0] >= .45).slice(0, 2);
                }
                else {
                    const proposal = search.proposals[0], box = this.refine(rgb, k, proposal, .12);
                    if (!this.refinePending)
                        search.proposals.shift();
                    if (this.accept(rgb, k, box))
                        return box;
                }
            }
        }
        finally {
            this.deadline = overall;
            this.diagnostics[k].hudCursor = search.index;
            this.diagnostics[k].hudTiles = search.jobs.length;
        }
        return null;
    }
    discoverGradientNeighbor(rgb, order, detections, deadline) {
        const row = Object.values(detections).filter(box => !box.layout || box.layout === 'lower-left').sort((a, b) => a[1] - b[1]);
        const left = row[0], right = row.at(-1);
        if (row.length < 2 || right[1] - left[1] < (row.length - 1) * left[3] || right[1] - left[1] > (row.length - 1) * left[3] + 1
            || row.some(box => box[2] !== left[2] || box[3] !== left[3]))
            return;
        const hint = [0, right[1] + right[3], right[2], right[3]];
        const digits = readGradientDigits(rgb, hint, this.visibleNumberSource(rgb), row, emptyRead(), Math.min(deadline, performance.now() + 3));
        if (!(digits.read?.candidate >= 10 && digits.read.score >= .9))
            return;
        const overall = this.deadline;
        this.deadline = Math.min(overall, deadline);
        try {
            for (const id of order) {
                if (detections[id] || this.seeds[id] || performance.now() >= this.deadline)
                    continue;
                const box = this.refine(rgb, id, hint, 0);
                if (!box || box[1] !== hint[1] || box[2] !== hint[2] || box[0] < .77)
                    continue;
                // Digits can obscure the usual shape probe, so require an exact
                // neighbouring cell and stronger independently matched artwork colour.
                Object.defineProperty(box, 'gradientAligned', { value: true });
                if (this.accept(rgb, id, box)) {
                    detections[id] = box;
                    this.searchStatus[id] = 'found';
                    break;
                }
            }
        }
        finally {
            this.deadline = overall;
        }
    }
    supplementBackground(rgb, k, box, primary) {
        if (!this.tintMatcher?.has(k) || box.backgroundCorrected || this.candidatePools[k]?.length || primary.shape < .8 || primary.residual > .2
            || !['weak-colour', 'weak-smoothed-colour', 'smoothed-colour-mismatch', 'colour-mismatch', 'colour-mismatch-high-residual'].includes(primary.rejectionReason)
            || performance.now() >= this.deadline)
            return;
        const attempts = this.backgroundAttempts[k] ??= new Set(), key = box.join(',');
        if (attempts.has(key) || attempts.size >= 3)
            return;
        attempts.add(key);
        const candidate = box.slice();
        Object.defineProperties(candidate, { backgroundCorrected: { value: true },
            primaryRejection: { value: { reason: primary.rejectionReason, rawChroma: primary.rawChroma, smoothedChroma: primary.smoothedChroma } } });
        const identity = this.identity(rgb, k, candidate);
        this.diagnostics[k].backgroundCorrection = identity.backgroundCorrection;
        if (identity.reliable)
            this.accept(rgb, k, candidate);
    }
    accept(rgb, k, box, pool) {
        if (!box)
            return false;
        if ((this.panelUntil[k] ?? -Infinity) > this.currentTime && this.previous[k] && !this.sameLocation(this.previous[k], box)) {
            this.diagnostics[k].rejected = 'occluded-relocation';
            return false;
        }
        const identity = this.identity(rgb, k, box), score = identity.score;
        if (identity.shape > (this.diagnostics[k].shapeScore ?? -1))
            this.recordIdentity(k, identity);
        this.diagnostics[k].fineScore = Math.max(this.diagnostics[k].fineScore ?? -1, score);
        if (score < this.threshold) {
            this.diagnostics[k].rejected = 'below-threshold';
            this.supplementBackground(rgb, k, box, identity);
            return false;
        }
        const covered = this.panel(rgb, box, rgb.rows, true);
        if (this.profile === 'gcw')
            this.diagnostics[k].panel = this.panelDiagnostic;
        if (covered) {
            this.diagnostics[k].rejected = 'enclosing-panel';
            // Keep the strongest rejected identity even if later search proposals fail.
            if (score > (this.diagnostics[k].panelRejection?.score ?? -Infinity))
                this.diagnostics[k].panelRejection = { ...this.panelDiagnostic, score, candidate: box.slice() };
            return false;
        }
        const seed = this.seeds[k];
        if (seed && (Math.abs(box[3] - seed[3]) > seed[3] * .4 || Math.abs(box[2] + box[3] / 2 - seed[2] - seed[3] / 2) > seed[3] * .75)) {
            // An opening tooltip can briefly expose a larger copy before its borders
            // are detectable. Require a second fresh frame for a new row or scale;
            // ordinary horizontal HUD shifts do not pay this extra confirmation.
            let pending = this.relocations[k];
            if (!pending || !this.sameLocation(pending.box, box) || Math.abs(pending.box[3] - box[3]) > box[3] * .2 || this.currentTime - pending.at > 2)
                pending = this.relocations[k] = { box, at: this.currentTime };
            if (pending.at === this.currentTime) {
                this.diagnostics[k].rejected = 'relocation-confirming';
                return false;
            }
        }
        pool ??= box.backgroundCorrected ? this.backgroundPools[k] : this.candidatePools[k];
        if (pool) {
            const old = pool.findIndex(other => this.sameLocation(other, box));
            if (old < 0)
                pool.push(box);
            else if (this.verify(rgb, k, box) > this.verify(rgb, k, pool[old]))
                pool[old] = box;
        }
        return true;
    }
    advanceRegion(rgb, k, t, detections) {
        let search = this.searches[k];
        if (detections[k])
            return false;
        if (!search || search.complete)
            search = this.startSearch(rgb, k, t);
        if (search.index >= search.jobs.length && !search.proposals?.length)
            return false;
        this.diagnostics[k].units++;
        // A coarse tile and each original-pixel refinement are separate budget units.
        // Deferred proposals are always refined on the current frame, never accepted stale.
        if (!search.proposals?.length) {
            const tile = search.jobs[search.index++];
            search.proposals = this.coarse(rgb, k, tile);
        }
        else {
            const proposal = search.proposals[0];
            this.diagnostics[k].coarseScore = Math.max(this.diagnostics[k].coarseScore ?? -1, proposal[0]);
            const box = this.refine(rgb, k, proposal);
            if (!this.refinePending)
                search.proposals.shift();
            if (this.accept(rgb, k, box)) {
                if (!search.candidates.some(old => this.sameLocation(old, box)))
                    search.candidates.push(box);
                if (!detections[k] || this.verify(rgb, k, box) > this.verify(rgb, k, detections[k])) {
                    const seed = this.seeds[k], current = detections[k];
                    if (!seed || this.sameLocation(seed, box) || !current || this.verify(rgb, k, box) > this.verify(rgb, k, current) + .08)
                        detections[k] = box;
                }
            }
        }
        if (detections[k]) {
            // Test other credible locations on this *new* image; old candidates are not fresh evidence.
            for (const old of search.candidates.filter(old => !this.sameLocation(old, detections[k])))
                this.accept(rgb, k, this.refine(rgb, k, old, .04));
            this.searchStatus[k] = 'found';
        }
        if (search.index === search.jobs.length && !search.proposals?.length) {
            search.complete = true;
            search.lastAudit = t;
            if (!detections[k] && this.searchStatus[k] !== 'ambiguous') {
                this.searched.add(k);
                this.searchStatus[k] = 'exhausted';
            }
        }
        // Discovery yields immediately to other targets, then uses local tracking next frame.
        if (detections[k] && !this.seeds[k] && !search.proposals?.length) {
            search.complete = true;
            search.lastAudit = t;
        }
        return true;
    }
    locate(rgb, t) {
        const shape = [rgb.rows, rgb.cols, this.scene?.x ?? 0, this.scene?.y ?? 0, this.scene?.rgb.cols ?? rgb.cols, this.scene?.rgb.rows ?? rgb.rows].join(',');
        if (this.shape !== shape) {
            this.resetTracking();
            this.shape = shape;
        }
        const unfinished = this.kinds.filter(k => this.searchStatus[k] === 'pending' || this.seeds[k] && this.searchStatus[k] === 'exhausted');
        const competing = this.kinds.some(k => this.searchStatus[k] === 'found');
        const started = performance.now(), deadline = started + SEARCH_BUDGET_MS, detections = {};
        this.searched = new Set();
        this.searchStatus = {};
        this.diagnostics = {};
        this.stageCosts = { coarseMs: 0, refineMs: 0, identityMs: 0 };
        while (this.refinements.size > 64)
            this.refinements.delete(this.refinements.keys().next().value);
        this.identityContradicted = {};
        this.timings = {};
        this.deadline = deadline;
        this.identityCache = new Map();
        this.candidatePools = Object.fromEntries(this.kinds.map(k => [k, []]));
        this.overlayEvidence = new WeakMap();
        this.overlayPools = Object.fromEntries(this.kinds.map(k => [k, []]));
        if (this.tintMatcher) {
            this.backgroundPools = Object.fromEntries(this.kinds.map(k => [k, []]));
            this.backgroundAttempts = {};
        }
        this.currentTime = t;
        const data = rgb.data;
        let ss = 0, ss2 = 0, count = 0;
        for (let i = 0; i < data.length; i += 12) {
            ss += data[i];
            ss2 += data[i] * data[i];
            count++;
        }
        if (ss / Math.max(1, count) < 3 && Math.sqrt(Math.max(0, ss2 / Math.max(1, count) - (ss / Math.max(1, count)) ** 2)) < 3) {
            for (const k of this.kinds)
                this.searchStatus[k] = 'pending';
            return { quality: 'capture-unavailable', detections: {}, row: this.row };
        }
        const order = this.kinds.map((_, i) => this.kinds[(this.cursor + i) % this.kinds.length]);
        this.cursor = (this.cursor + 1) % Math.max(1, this.kinds.length);
        for (const k of order) {
            this.diagnostics[k] = { units: 0, coarseScore: null, fineScore: null, tracking: false };
            this.searchStatus[k] = 'pending';
        }
        let prioritySearchMs = 0, nearbyRecoveryMs = 0, broadRecoveryMs = 0, recoveryTarget = null;
        // A visible target must not consume every frame before recovery can advance.
        const recovering = unfinished.filter(k => competing || this.seeds[k]);
        if (this.profile === 'gcw' && recovering.length) {
            const k = this.kinds.map((_, i) => this.kinds[(this.recoveryCursor + i) % this.kinds.length]).find(id => recovering.includes(id));
            recoveryTarget = k;
            this.recoveryCursor = (this.kinds.indexOf(k) + 1) % this.kinds.length;
            const begin = performance.now(), overall = this.deadline;
            try {
                if (this.seeds[k]) {
                    this.deadline = Math.min(overall, begin + 20);
                    this.revisitNearby(rgb, k, t, detections);
                    nearbyRecoveryMs = performance.now() - begin;
                }
                const broadStarted = performance.now();
                // A late cooperative unit cannot consume the broad sweep's own slice.
                this.deadline = Math.min(overall, Math.max(begin + 30, broadStarted + 10));
                while (performance.now() < this.deadline && !detections[k] && this.searchStatus[k] !== 'exhausted') {
                    if (!this.advanceRegion(rgb, k, t, detections))
                        break;
                }
                broadRecoveryMs = performance.now() - broadStarted;
                if (!detections[k] && performance.now() >= this.deadline)
                    this.diagnostics[k].recoveryDeferred ??= 'broad';
                if (!detections[k] && this.searchStatus[k] === 'pending' && performance.now() >= this.deadline)
                    this.diagnostics[k].budgetDeferred = true;
            }
            finally {
                this.deadline = overall;
                prioritySearchMs = performance.now() - begin;
            }
        }
        // Use the remaining shared budget for established targets and normal discovery.
        const trackingDeadline = this.deadline;
        if (this.profile === 'gcw' && recovering.length)
            this.deadline = Math.min(deadline, started + SEARCH_BUDGET_MS * 2 / 3);
        const multi = this.profile !== 'gcw' && order.length > 1;
        if (multi && recovering.some(k => this.seeds[k]))
            this.deadline = deadline - 20;
        try {
            for (const k of order) {
                if (performance.now() >= this.deadline)
                    break;
                if (detections[k] || !this.seeds[k])
                    continue;
                const targetDeadline = this.deadline;
                if (this.profile === 'gcw' && recovering.includes(k))
                    this.deadline = Math.min(targetDeadline, performance.now() + 20);
                try {
                    let box = this.refineKnown(rgb, k, this.seeds[k], .04);
                    if (this.refinePending) {
                        this.diagnostics[k].budgetDeferred = true;
                        continue;
                    }
                    let accepted = this.accept(rgb, k, box);
                    // A completed old-slot check is evidence; a budget skip is not absence.
                    if (!accepted)
                        this.diagnostics[k].localAbsent = true;
                    if (!accepted) {
                        box = this.refineKnown(rgb, k, this.seeds[k], .12);
                        accepted = this.accept(rgb, k, box);
                    }
                    if (this.refinePending && !accepted) {
                        this.diagnostics[k].budgetDeferred = true;
                        continue;
                    }
                    // Revisit a credible geometry-change candidate on the next new image;
                    // waiting for the broad sweep to circle back can strand confirmation.
                    if (!accepted && this.relocations[k] && t - this.relocations[k].at <= 2) {
                        box = this.refine(rgb, k, this.relocations[k].box, .04);
                        accepted = this.accept(rgb, k, box);
                    }
                    if (this.refinePending && !accepted) {
                        this.diagnostics[k].budgetDeferred = true;
                        continue;
                    }
                    if (accepted) {
                        const oldSeed = this.seeds[k];
                        if (oldSeed && !this.sameLocation(oldSeed, box)) {
                            const oldCheck = this.refine(rgb, k, oldSeed, .04);
                            this.accept(rgb, k, oldCheck);
                        }
                        delete this.lossSince[k];
                        detections[k] = box;
                        this.searchStatus[k] = 'found';
                        this.diagnostics[k].tracking = true;
                        const search = this.searches[k];
                        const alternatives = (search?.candidates ?? []).filter(old => !this.sameLocation(old, box));
                        for (const old of alternatives)
                            this.accept(rgb, k, this.refine(rgb, k, old, .04));
                        if (!search)
                            this.searches[k] = { jobs: [], index: 0, candidates: [], startedAt: t, lastAudit: t, complete: true };
                    }
                    else {
                        this.diagnostics[k].localAbsent = true;
                        if (this.lossSince[k] === undefined)
                            this.lossSince[k] = t;
                        if (this.searches[k]?.complete)
                            this.searches[k] = null;
                        else if (this.seeds[k] && !this.searches[k])
                            this.searches[k] = this.startSearch(rgb, k, t);
                    }
                }
                finally {
                    this.deadline = targetDeadline;
                }
            }
        }
        finally {
            this.deadline = trackingDeadline;
        }
        // A row can shift again while scanKnown is already traversing distant
        // tiles. Share one slice across simultaneous moves, rotating first pick.
        if (multi && order.some(k => this.lossSince[k] !== undefined)) {
            const begin = performance.now();
            this.deadline = Math.min(deadline, begin + 20);
            try {
                for (let i = 0; i < this.kinds.length && performance.now() < this.deadline; i++) {
                    const k = this.kinds[(this.recoveryCursor + i) % this.kinds.length];
                    if (detections[k] || this.lossSince[k] === undefined)
                        continue;
                    recoveryTarget ??= k;
                    const needsPanel = !this.panelLines;
                    this.revisitNearby(rgb, k, t, detections);
                    // The first accepted candidate may build the shared full-frame
                    // panel cache. Give the rest of the moving row a turn before audits.
                    if (needsPanel && this.panelLines)
                        this.deadline = Math.min(deadline, performance.now() + 20);
                }
            }
            finally {
                this.deadline = deadline;
            }
            if (recoveryTarget !== null) {
                this.recoveryCursor = (this.kinds.indexOf(recoveryTarget) + 1) % this.kinds.length;
                prioritySearchMs = nearbyRecoveryMs = performance.now() - begin;
            }
        }
        for (const k of order) {
            if (detections[k] || !this.seeds[k] || performance.now() >= deadline)
                continue;
            const overall = this.deadline;
            const lost = order.filter(id => this.seeds[id] && !detections[id]).length;
            this.deadline = Math.min(overall - SEARCH_BUDGET_MS / 3, performance.now() + (this.profile === 'gcw' ? 20 : SEARCH_BUDGET_MS * 2 / 3) / Math.max(1, lost));
            let candidates;
            try {
                candidates = this.scanKnown(rgb, k, this.seeds[k]);
            }
            finally {
                this.deadline = overall;
            }
            if (candidates.length) {
                detections[k] = candidates[0];
                this.searchStatus[k] = 'found';
            }
            else if (this.knownSearchComplete[k]) {
                this.searchStatus[k] = 'exhausted';
                this.searched.add(k);
            }
        }
        if (order.some(id => !detections[id] && !this.seeds[id]) && performance.now() < deadline - 5)
            this.discoverGradientNeighbor(rgb, order, detections, Math.min(deadline - 5, performance.now() + 8));
        const anchors = Object.values(detections);
        for (const k of order) {
            if (this.seeds[k] || detections[k])
                continue;
            if (performance.now() >= deadline)
                break;
            // A rotating multi-scale queue revisits newly appearing artwork. Reserve
            // a third of the total budget for the broad sweep instead of restarting a
            // native-size full-width scan on every frame and starving that sweep.
            const box = this.discoverHud(rgb, k, anchors, Math.min(deadline - SEARCH_BUDGET_MS / 3, performance.now() + SEARCH_BUDGET_MS / 2 / Math.max(1, order.filter(id => !this.seeds[id]).length)));
            if (box) {
                detections[k] = box;
                this.searchStatus[k] = 'found';
            }
        }
        for (const k of order) {
            if (!detections[k] || t - (this.audits[k] ?? -Infinity) < 2 || performance.now() >= deadline)
                continue;
            if (this.profile === 'gcw' && order.some(id => !detections[id]))
                break;
            const candidates = this.scanKnown(rgb, k, detections[k], true);
            this.audits[k] = t;
            const search = this.searches[k];
            if (search)
                search.candidates = candidates;
            break;
        }
        const trackingMs = performance.now() - started - prioritySearchMs;
        let progress = true;
        while (progress && performance.now() < deadline) {
            progress = false;
            for (const k of order) {
                if (performance.now() >= deadline)
                    break;
                // A known-size negative sweep must not disable broader scale discovery:
                // another target can remain visible while this target moves or resizes.
                if (this.searchStatus[k] === 'ambiguous')
                    continue;
                // Reacquisition/absence sweeps take precedence over healthy targets' audits.
                if (detections[k] && order.some(id => this.lossSince[id] !== undefined && !detections[id] && this.searchStatus[id] !== 'exhausted'))
                    continue;
                if (this.advanceRegion(rgb, k, t, detections))
                    progress = true;
            }
        }
        const assignment = assignCandidates(this.kinds, this.candidatePools, (k, b) => this.verify(rgb, k, b), this.seeds);
        if (this.tintMatcher) {
            const protectedBoxes = Object.values(this.candidatePools).flat();
            const ids = this.kinds.filter(k => !assignment[k].box && !assignment[k].ambiguous);
            const pools = Object.fromEntries(ids.map(k => [k, this.backgroundPools[k].filter(b => !protectedBoxes.some(original => overlap(b, original) > .25))]));
            const supplemental = assignCandidates(ids, pools, (k, b) => this.verify(rgb, k, b), this.seeds);
            for (const k of ids)
                if (supplemental[k].box || supplemental[k].ambiguous)
                    assignment[k] = supplemental[k];
        }
        if (this.kinds.some(id => this.overlayPools[id].length)) {
            const occupied = Object.values(this.candidatePools).flat().concat(Object.values(assignment).flatMap(a => a.box ? [a.box] : []));
            const ids = this.kinds.filter(id => !assignment[id].box && !assignment[id].ambiguous);
            const pools = {};
            for (const id of ids) {
                pools[id] = [];
                for (const { box, evidence } of this.overlayPools[id]) {
                    if (occupied.some(b => overlap(b, box) > .25))
                        continue;
                    this.overlayEvidence.set(box, { id, evidence });
                    this.accept(rgb, id, box, pools[id]);
                }
            }
            const secondary = assignCandidates(ids, pools, (id, box) => this.overlayEvidence.get(box).evidence.score, this.seeds);
            for (const id of ids)
                if (secondary[id].box || secondary[id].ambiguous)
                    assignment[id] = secondary[id];
        }
        this.overlayPools = null;
        for (const k of this.kinds) {
            delete detections[k];
            const chosen = assignment[k];
            if (chosen.box) {
                const hit = this.identityHits[k];
                this.identityHits[k] = { at: t, count: hit && t > hit.at && t - hit.at <= 2 ? hit.count + 1 : 1 };
                if (chosen.box.layout !== 'central' && !this.observedIdentity[k] && this.identityHits[k].count >= 2) {
                    const patch = this.crop(rgb, chosen.box, 32, this.cv.INTER_AREA);
                    this.observedIdentity[k] = { size: chosen.box[3], rows: identityReference(patch.data, this.templates.alpha.get(k)) };
                    patch.delete();
                }
                detections[k] = chosen.box;
                this.searchStatus[k] = 'found';
                this.recordIdentity(k, this.identity(rgb, k, chosen.box));
            }
            else if (chosen.ambiguous) {
                this.searchStatus[k] = 'ambiguous';
                delete this.identityHits[k];
            }
            else if (this.searchStatus[k] === 'found')
                this.searchStatus[k] = 'pending';
            this.diagnostics[k].assignment = chosen.reason;
        }
        this.identityContradicted = Object.fromEntries(this.kinds.map(k => [k, !detections[k] && !!this.previous[k] && Object.entries(detections).some(([id, box]) => id !== k && this.sameLocation(this.previous[k], box))]));
        const kept = Object.keys(detections);
        for (const [k, b] of Object.entries(detections)) {
            this.seeds[k] = b;
            delete this.lossSince[k];
            delete this.relocations[k];
            delete this.nearbyRecovery[k];
            for (const key of this.knownRefinements.keys())
                if (key.startsWith(k + ':'))
                    this.knownRefinements.delete(key);
            this.diagnostics[k].localAbsent = false;
            this.diagnostics[k].size = b[3];
            this.diagnostics[k].box = b;
        }
        if (kept.length) {
            const size = median(kept.map(k => detections[k][3]));
            this.bottom = Math.max(...kept.map(k => detections[k][2] + detections[k][3]));
            this.row = [this.bottom - size / 2, size];
        }
        for (const k of this.kinds) {
            if (!detections[k] && this.searchStatus[k] !== 'ambiguous' && this.relocations[k]?.at === t)
                this.searchStatus[k] = 'pending';
            if (this.searchStatus[k] === 'pending' && performance.now() >= deadline)
                this.diagnostics[k].budgetDeferred = true;
            const job = this.searches[k];
            this.diagnostics[k].progress = job ? { done: job.index, total: job.jobs.length } : null;
            this.diagnostics[k].candidates = job?.candidates ?? [];
        }
        this.timings = { ...this.stageCosts, recoveryTargetIndex: this.kinds.indexOf(recoveryTarget), nearbyRecoveryMs, broadRecoveryMs, prioritySearchMs, trackingMs, searchMs: performance.now() - started - trackingMs - prioritySearchMs, totalMs: performance.now() - started, budgetMs: SEARCH_BUDGET_MS };
        return { quality: this.row ? 'located' : 'unlocated', detections, row: this.row, search_height: rgb.rows };
    }
    signature(rgb) {
        const cv = this.cv, [g, dx] = this.feature(rgb), dy = new cv.Mat();
        cv.Sobel(g, dy, cv.CV_32F, 0, 1, 3);
        const out = [[3, 3, 15, 15], [16, 3, 29, 15], [16, 16, 29, 29], [3, 15, 15, 22]].map(([x0, y0, x1, y1]) => [g, dx, dy].map(m => {
            const values = [], pixels = m.data32F, stride = m.step[0] / 4;
            for (let y = y0; y < y1; y++)
                for (let x = x0; x < x1; x++)
                    values.push(pixels[y * stride + x]);
            return normalize(Float32Array.from(values));
        }));
        g.delete();
        dx.delete();
        dy.delete();
        return out;
    }
    signatureAt(rgb, b) { const p = this.crop(rgb, b, 32, this.cv.INTER_AREA), v = this.signature(p); p.delete(); return v; }
    panel(rgb, b, height, strict = false) {
        this.panelDiagnostic = { reason: 'no-enclosing-panel', strict };
        const enclosed = reason => { this.panelDiagnostic = { reason, strict, box: b.slice(1) }; return true; };
        // Search only the configured band, but judge enclosing windows in the original
        // frame: cropping can remove their borders or change the Hough line evidence.
        if (this.scene) {
            rgb = this.scene.rgb;
            b = [b[0], b[1] + this.scene.x, b[2] + this.scene.y, b[3]];
        }
        // A terrain edge behind a transparent BUFF is not a window. Require an
        // enclosing UI frame with all four borders before rejecting a strong icon.
        const cv = this.cv, [, x, y, s] = b, pixels = rgb.data, stride = rgb.step[0];
        if (strict && y <= 2)
            return false;
        if (!this.panelLines) {
            const g = new cv.Mat(), small = new cv.Mat(), edges = new cv.Mat(), lines = new cv.Mat(), factor = Math.min(1, 640 / Math.max(rgb.cols, rgb.rows));
            // This cache is shared by every candidate in a frame. Derive its scale
            // from established HUD anchors, never whichever proposal was checked first.
            const lineSize = Object.keys(this.seeds).length ? median(Object.values(this.seeds).map(box => box[3])) : 32;
            try {
                cv.cvtColor(rgb, g, cv.COLOR_RGB2GRAY);
                cv.resize(g, small, new cv.Size(round(g.cols * factor), round(g.rows * factor)), 0, 0, cv.INTER_AREA);
                cv.Canny(small, edges, 50, 100);
                cv.HoughLinesP(edges, lines, 1, Math.PI / 180, Math.max(10, round(lineSize * factor * .8)), round(lineSize * factor * 3), round(lineSize * factor * .5));
                this.panelLines = [];
                for (let i = 0; i < lines.data32S.length; i += 4)
                    this.panelLines.push([...lines.data32S.slice(i, i + 4)].map(v => v / factor));
            }
            finally {
                g.delete();
                small.delete();
                edges.delete();
                lines.delete();
            }
        }
        // Global downsampling erases the thin frame of small shortcut panels.
        // Inspect native pixels around accepted candidates, sharing nearby tiles.
        if (strict && y > s * .5) {
            const edge = Math.max(128, Math.min(320, Math.round(s * 8))), gx = Math.floor((x + s / 2) / edge), gy = Math.floor((y + s / 2) / edge), key = edge + ':' + gx + ':' + gy;
            this.panelDetailTiles ??= new Set();
            if (!this.panelDetailTiles.has(key)) {
                this.panelDetailTiles.add(key);
                const left = Math.max(0, Math.floor(gx * edge - edge / 2)), top = Math.max(0, Math.floor(gy * edge - edge / 2));
                const region = this.roi(rgb, left, top, Math.min(rgb.cols - left, edge * 2), Math.min(rgb.rows - top, edge * 2)), g = new cv.Mat(), edges = new cv.Mat(), lines = new cv.Mat();
                try {
                    cv.cvtColor(region, g, cv.COLOR_RGB2GRAY);
                    cv.Canny(g, edges, 50, 100);
                    const edgePixels = edges.data;
                    for (const vertical of [false, true]) {
                        const outer = vertical ? edges.cols : edges.rows, inner = vertical ? edges.rows : edges.cols, minLength = s * (vertical ? 1.5 : 3);
                        for (let a = 0; a < outer; a++) {
                            let start = -1, last = -1;
                            for (let b = 0; b <= inner; b++) {
                                const on = b < inner && edgePixels[vertical ? b * edges.cols + a : a * edges.cols + b] > 0;
                                if (on) {
                                    if (start < 0)
                                        start = b;
                                    last = b;
                                }
                                else if (start >= 0 && (b - last > 2 || b === inner)) {
                                    if (last - start >= minLength)
                                        this.panelLines.push(vertical ? [a + left, start + top, a + left, last + top] : [start + left, a + top, last + left, a + top]);
                                    start = -1;
                                }
                            }
                        }
                    }
                }
                finally {
                    region.delete();
                    g.delete();
                    edges.delete();
                    lines.delete();
                }
            }
        }
        if (!strict && y <= s * .25)
            for (const line of this.panelLines) {
                const [x1, y1, x2, y2] = line, left = Math.min(x1, x2), right = Math.max(x1, x2), bottom = (y1 + y2) / 2;
                if (Math.abs(y1 - y2) > 3 || right - left < 3 * s || bottom < s * .3 || bottom > s * 1.2 || left > x - s || right < x - s)
                    continue;
                let neutral = 0, count = 0;
                for (let yy = 2; yy < bottom - 2; yy += 2)
                    for (let xx = Math.max(0, Math.ceil(left)); xx < Math.min(rgb.cols, Math.max(right, x + s)); xx += 2) {
                        const i = yy * stride + xx * 3, r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
                        count++;
                        if (Math.max(r, g, b) - Math.min(r, g, b) < 45 && Math.min(r, g, b) > 90)
                            neutral++;
                    }
                if (count && neutral / count > .65)
                    return enclosed('neutral-top-panel');
            }
        const horizontal = this.panelLines.filter(([x1, y1, x2, y2]) => Math.abs(y1 - y2) < 3 && Math.min(x1, x2) <= x + 3 && Math.max(x1, x2) >= Math.min(rgb.cols - 3, x + s - 3));
        if (!strict)
            for (const a of horizontal)
                for (const d of horizontal) {
                    const height = d[1] - a[1], left = Math.min(a[0], a[2]), right = Math.max(a[0], a[2]);
                    // Thin draggable HUD bars can cross the icon without enclosing it in a
                    // large window. Require both aligned borders and a mostly neutral surface.
                    if (height < s * .4 || height > s * 2 || a[1] > y + s * .75 || d[1] < y + s * .25 || right - left < 3 * s
                        || Math.abs(left - Math.min(d[0], d[2])) > s * .4 || Math.abs(right - Math.max(d[0], d[2])) > s * .4)
                        continue;
                    let neutral = 0, count = 0;
                    for (let yy = Math.max(0, Math.ceil(a[1] + 2)); yy < Math.min(rgb.rows, d[1] - 2); yy += 2)
                        for (let xx = Math.max(0, Math.ceil(left + 2)); xx < Math.min(rgb.cols, right - 2); xx += 2) {
                            const i = yy * stride + xx * 3, r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
                            count++;
                            if (Math.max(r, g, b) - Math.min(r, g, b) < 45 && Math.min(r, g, b) > 90)
                                neutral++;
                        }
                    if (count && neutral / count > .55)
                        return enclosed('neutral-crossing-panel');
                }
        const top = horizontal.filter(l => l[1] < (strict ? y - 2 : y + s + 3)), bottom = horizontal.filter(l => l[1] > (strict ? y + s + 2 : y + 2));
        for (const t of top)
            for (const d of bottom) {
                if (d[1] - t[1] < 1.5 * s || d[1] - t[1] > .95 * rgb.rows)
                    continue;
                const leftT = Math.min(t[0], t[2]), leftD = Math.min(d[0], d[2]), rightT = Math.max(t[0], t[2]), rightD = Math.max(d[0], d[2]);
                // A tooltip clipped by the capture edge can lose its low-contrast side.
                // Aligned borders need surface evidence when the real side is missing.
                const clippedWidth = rgb.cols - Math.min(leftT, leftD);
                // Two horizontal fragments alone are weak evidence for a tall narrow
                // rectangle (terrain frequently has these). Such panels need real sides.
                if (this.profile !== 'gcw' && d[1] - t[1] <= Math.min(8 * s, clippedWidth) && rightT >= rgb.cols - 4 && rightD >= rgb.cols - 4 && Math.abs(leftT - leftD) < s * 1.5 && clippedWidth > 3 * s && clippedWidth < .95 * rgb.cols) {
                    // A game-window edge and a terrain platform can form the same pair.
                    // Every icon layout needs a flat panel surface without a real side.
                    const bins = new Map(), nearIcon = new Map();
                    let count = 0, largest = 0, dominant = null, nearCount = 0;
                    for (let yy = Math.max(0, Math.ceil(t[1] + 4)); yy < Math.min(rgb.rows, d[1] - 4); yy += 3)
                        for (let xx = Math.max(0, Math.ceil(Math.max(leftT, leftD) + 4)); xx < rgb.cols - 4; xx += 3) {
                            const i = yy * stride + xx * 3, key = (pixels[i] >> 5) * 64 + (pixels[i + 1] >> 5) * 8 + (pixels[i + 2] >> 5), n = (bins.get(key) ?? 0) + 1;
                            bins.set(key, n);
                            if (n > largest) {
                                largest = n;
                                dominant = key;
                            }
                            count++;
                            if (yy >= y && yy < y + s && (xx < x || xx >= x + s)) {
                                nearIcon.set(key, (nearIcon.get(key) ?? 0) + 1);
                                nearCount++;
                            }
                        }
                    // A title bar can dominate the rectangle while the icon is on terrain.
                    // Require the same surface beside the icon, excluding its own artwork.
                    if (count && largest / count >= .55 && nearCount && (nearIcon.get(dominant) ?? 0) / nearCount >= .55)
                        return enclosed('clipped-flat-panel');
                }
                const vertical = this.panelLines.filter(([x1, y1, x2, y2]) => Math.abs(x1 - x2) < 3 && Math.min(y1, y2) <= t[1] + s * .5 && Math.max(y1, y2) >= d[1] - s * .5);
                // Clipped panels may use the capture boundary as their fourth edge.
                if (Math.max(t[0], t[2]) >= rgb.cols - 4 && Math.max(d[0], d[2]) >= rgb.cols - 4)
                    vertical.push([rgb.cols - 1, t[1], rgb.cols - 1, d[1]]);
                if (Math.min(t[0], t[2]) <= 3 && Math.min(d[0], d[2]) <= 3)
                    vertical.push([0, t[1], 0, d[1]]);
                const left = vertical.filter(l => l[0] < x + s - 2), right = vertical.filter(l => l[0] > x + 2);
                if (left.some(l => right.some(r => r[0] - l[0] >= 3 * s && r[0] - l[0] < .95 * rgb.cols && Math.min(t[0], t[2]) <= l[0] + s * .5 && Math.max(t[0], t[2]) >= r[0] - s * .5 && Math.min(d[0], d[2]) <= l[0] + s * .5 && Math.max(d[0], d[2]) >= r[0] - s * .5)))
                    return enclosed('enclosing-sides');
            }
        return false;
    }
    evidence(rgb, ob, t) {
        const strong = {}, scores = {}, boxes = {}, parts = {}, panel = {};
        for (const [k, b] of Object.entries(ob.detections)) {
            scores[k] = this.verify(rgb, k, b);
            if (scores[k] >= this.threshold) {
                strong[k] = b;
                boxes[k] = b;
            }
        }
        for (const k of this.kinds) {
            if (boxes[k]) {
                this.previous[k] = boxes[k];
                if (scores[k] >= this.threshold) {
                    this.references[k].push(this.signatureAt(rgb, boxes[k]));
                    if (this.references[k].length > 5)
                        this.references[k].splice(1, 1);
                }
                continue;
            }
            if (!this.previous[k] || (this.searchStatus[k] === 'pending' && !this.diagnostics[k]?.localAbsent))
                continue;
            const b = this.previous[k];
            if (this.references[k].length) {
                const best = [-1, -1, -1, -1];
                for (const dy of [-2, 0, 2])
                    for (const dx of [-2, 0, 2]) {
                        const sig = this.signatureAt(rgb, [b[0], b[1] + dx, b[2] + dy, b[3]]);
                        for (const ref of this.references[k])
                            for (let i = 0; i < 4; i++)
                                best[i] = Math.max(best[i], .4 * dot(sig[i][0], ref[i][0]) + .3 * dot(sig[i][1], ref[i][1]) + .3 * dot(sig[i][2], ref[i][2]));
                    }
                parts[k] = best;
            }
            const covered = this.panel(rgb, b, ob.row ? Math.min(rgb.rows, Math.trunc(ob.row[0] + 2 * ob.row[1]) + 1) : rgb.rows);
            if (this.profile === 'gcw')
                this.diagnostics[k].panel = this.panelDiagnostic;
            if (covered)
                this.panelUntil[k] = t + 2;
            panel[k] = covered || (this.panelUntil[k] ?? -Infinity) > t;
        }
        return { boxes, scores, parts, panel };
    }
    numberVector(p) {
        const [g, dx] = this.feature(p), out = [];
        for (const [weight, m] of [[.55, g], [.45, dx]]) {
            const values = [], pixels = m.data32F, stride = m.step[0] / 4;
            for (let y = 1; y < 11; y++)
                for (let x = 0; x < 15; x++)
                    values.push(pixels[y * stride + x]);
            out.push(...normalize(Float32Array.from(values)).map(v => v * Math.sqrt(weight)));
        }
        g.delete();
        dx.delete();
        return Float32Array.from(out);
    }
    numberRead(rgb, b, k, boxes, glyph) {
        const sparse = k && sum(this.templates.alpha.get(k)) / 255 < 32 * 32 * .9;
        if (!sparse)
            return this.numberReadAt(rgb, b);
        // A tightly cropped transparent upload describes the artwork, not the HUD
        // cell. Use a neighbouring full-cell reference to recover the digit frame.
        const anchors = Object.entries(boxes ?? {}).filter(([id, box]) => sum(this.templates.alpha.get(id)) / 255 >= 32 * 32 * .9 && Math.abs(box[2] + box[3] / 2 - b[2] - b[3] / 2) < Math.max(box[3], b[3]) * .5);
        anchors.sort((a, c) => Math.abs(a[1][1] - b[1]) - Math.abs(c[1][1] - b[1]));
        const anchor = anchors[0]?.[1], sizes = anchor ? [anchor[3]] : [1, 1.1, 1.2, 1.3].map(f => round(b[3] * f));
        const cx = b[1] + b[3] / 2, cy = b[2] + b[3] / 2;
        const compatible = geometry => Math.abs(geometry.artSize - b[3]) <= 2 && Math.abs(geometry.cx - cx) <= 2 && Math.abs(geometry.cy - cy) <= 2
            && (!anchor && !geometry.anchor || anchor && geometry.anchor && Math.abs(anchor[3] - geometry.anchor[3]) <= 2 && Math.abs(anchor[2] - geometry.anchor[2]) <= 2);
        const remembered = this.numberFrames[k];
        let retained = null;
        if (remembered && compatible(remembered)) {
            const frame = [b[0], cx + remembered.dx, cy + remembered.dy, remembered.size];
            let read = this.numberReadAt(rgb, frame);
            // Refine one neighbouring geometry per frame. In particular, a minute
            // numeral can fit a one-pixel offset that is poor for two-digit seconds.
            // This bounded probe does not restart the full scale search on weak digits.
            if (read.score < .84) {
                const shifts = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -2], [0, 0, 2]], shift = shifts[(remembered.probe ?? 0) % shifts.length];
                remembered.probe = (remembered.probe ?? 0) + 1;
                const probe = [frame[0], frame[1] + shift[0], frame[2] + shift[1], frame[3] + shift[2]], candidate = this.numberReadAt(rgb, probe);
                if (candidate.candidate >= 0 && candidate.usable !== false && (!glyph?.usable || candidate.candidate === glyph.candidate) && candidate.score > read.score + .015) {
                    read = candidate;
                    frame.splice(0, 4, ...probe);
                    remembered.dx = frame[1] - cx;
                    remembered.dy = frame[2] - cy;
                    remembered.size = frame[3];
                }
            }
            // Geometry is separate from numeral confidence: a weak '31' does not
            // invalidate a frame previously established by several clear numerals.
            retained = { ...read, numberBox: frame, numberGeometry: { reason: 'reused' } };
            // A full-cell neighbour supplies a current anchor. Keep its original
            // bounded refinement path; freezing one old offset can trap small HUDs
            // on a high correlation with an ambiguous digit margin.
            // A cached crop can consistently cut a tens stroke (39 -> 19). Keep
            // rejecting that disagreement, but let the bounded geometry search
            // recover instead of reusing the same conflicting crop indefinitely.
            const glyphConflict = this.baseIntervalMs > 500 && glyph?.usable && glyph.complete !== false && glyph.score >= .88 && glyph.candidate !== read.candidate;
            if (!anchor && !glyphConflict && read.candidate >= 0 && read.usable !== false && read.score >= .65)
                return retained;
        }
        else if (remembered)
            delete this.numberFrames[k];
        let search = this.numberSearches[k];
        if (!search || !compatible(search)) {
            const reason = search || remembered ? 'geometry-changed' : 'initial';
            search = { artSize: b[3], cx, cy, anchor: anchor?.slice(), lastCx: cx, lastCy: cy, reason, index: 0, candidates: [], jobs: [...new Set(sizes)].flatMap(size => [-2, -1, 0, 1, 2].map(shift => ({ size, shift }))) };
            this.numberSearches[k] = search;
        }
        // Tracking can move by a pixel without changing the numeral geometry. Keep
        // the bounded search progressing, but project and rescore on current pixels.
        for (const candidate of search.candidates) {
            candidate.numberBox[1] += cx - search.lastCx;
            candidate.numberBox[2] += cy - search.lastCy;
        }
        search.lastCx = cx;
        search.lastCy = cy;
        const candidates = search.candidates, deadline = performance.now() + 25;
        for (; search.index < search.jobs.length; search.index++) {
            if (performance.now() >= deadline) {
                const numberGeometry = { reason: retained ? 'refining' : search.reason, completed: search.index, total: search.jobs.length };
                return retained ? { ...retained, numberGeometry } : { ...emptyRead(), usable: false, reason: 'number-search-pending', numberGeometry };
            }
            const { size, shift } = search.jobs[search.index];
            const box = [b[0], round(b[1] + b[3] / 2 - size / 2) + shift, anchor ? anchor[2] : Math.max(0, round(b[2] + b[3] / 2 - size / 2)), size];
            const read = this.numberReadAt(rgb, box);
            candidates.push({ ...read, numberBox: box });
        }
        delete this.numberSearches[k];
        // Deferred scores choose geometry only. Digits are read again from this frame.
        const rank = (a, c) => Number(c.candidate >= 0 && c.score >= .82 && c.margin >= .03) - Number(a.candidate >= 0 && a.score >= .82 && a.margin >= .03) || c.score - a.score;
        candidates.sort(rank);
        const fresh = candidates.slice(0, 3).map(c => ({ ...this.numberReadAt(rgb, c.numberBox), numberBox: c.numberBox }));
        fresh.sort(rank);
        const best = fresh[0], competing = fresh.find(c => c.candidate !== best.candidate && c.usable !== false && c.score >= .82 && c.score > best.score - .035);
        // Independent, strong glyph evidence may confirm the geometry even when
        // the whole-patch correlation is reduced by the transparent icon's border.
        const glyphAgrees = glyph?.usable && glyph.score >= .88 && glyph.candidate === best.candidate && best.usable !== false && best.score >= .65;
        if (best.candidate >= 0 && (best.score >= .82 && best.margin >= .03 || best.score >= .75 && best.margin >= .08 || glyphAgrees) && !competing)
            this.numberFrames[k] = { artSize: b[3], cx, cy, anchor: anchor?.slice(), dx: best.numberBox[1] - cx, dy: best.numberBox[2] - cy, size: best.numberBox[3] };
        return { ...best, numberBox: best.numberBox, numberGeometry: { reason: 'searched', completed: search.index, total: search.jobs.length }, ...(competing ? { usable: false, value: null, reason: best.candidate < 10 && competing.candidate >= 10 ? 'tens-digit-conflict' : 'number-frame-conflict' } : {}) };
    }
    numberReadAt(rgb, b) {
        const cv = this.cv, reads = [];
        for (const offset of [-2, 0, 2]) {
            const crop = this.crop(rgb, [b[0], b[1] - offset / 2, b[2] - offset / 2, b[3] + offset], 30, b[3] + offset > 30 ? cv.INTER_AREA : cv.INTER_CUBIC), patch = this.roi(crop, 0, 18, 17, 12), padded = new cv.Mat();
            cv.copyMakeBorder(patch, padded, 1, 1, 1, 1, cv.BORDER_REPLICATE);
            const scores = new Float32Array(this.numberBank.length).fill(-Infinity);
            for (let dy = 0; dy < 3; dy++)
                for (let dx = 0; dx < 3; dx++) {
                    const shifted = this.roi(padded, dx, dy, 17, 12), v = this.numberVector(shifted);
                    shifted.delete();
                    for (let i = 0; i < scores.length; i++)
                        scores[i] = Math.max(scores[i], dot(v, this.numberBank[i]));
                }
            crop.delete();
            patch.delete();
            padded.delete();
            const groups = new Map();
            for (let i = 0; i < scores.length; i++)
                groups.set(this.numberLabels[i], Math.max(groups.get(this.numberLabels[i]) ?? -Infinity, scores[i]));
            const ranking = [...groups.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]), [candidate, score] = ranking[0], margin = score - ranking[1][1];
            reads.push({ candidate, score, margin, value: candidate >= 0 && score >= this.assets.numbers.threshold && margin >= this.assets.numbers.margin ? candidate : null, crop_size: b[3] + offset });
        }
        reads.sort((a, b) => b.score - a.score);
        const best = reads[0];
        const incomplete = b[1] < 0 || b[2] + b[3] * .6 < 0 || b[1] + b[3] * 17 / 30 > rgb.cols || b[2] + b[3] > rgb.rows;
        const conflict = reads.slice(1).some(q => q.candidate !== best.candidate && q.score > best.score - .04);
        const shortDisagreement = best.candidate < 10 && reads.some(q => q.candidate >= 10 && q.score >= best.score - .08);
        const reason = incomplete ? 'number-crop-incomplete' : shortDisagreement ? 'tens-digit-conflict' : conflict ? 'number-crop-conflict' : best.value === null ? 'weak-number-evidence' : 'number-candidate';
        return { ...best, crops: reads.map(({ candidate, score, margin, crop_size }) => ({ candidate, score, margin, crop_size })), reason, ...(incomplete || conflict || shortDisagreement ? { value: null, usable: false } : { usable: true }) };
    }
    combineNumber(read, glyph) {
        if (!glyph)
            return { ...read, source: 'whole' };
        // A rejected mask consensus must not become corroboration merely because
        // one of its mutually conflicting alternatives agrees with the whole read.
        if (glyph.reason === 'glyph-mask-conflict')
            return { ...read, digitBox: glyph.digitBox, segmentation: glyph.segmentation, complete: glyph.complete, usable: false, value: null, reason: glyph.reason, source: 'conflict' };
        // When the whole-number search has not completed, the fallback must stand
        // on its own. Marginal glyphs cannot gain authority merely from a budget
        // boundary making the other reader temporarily unavailable.
        const glyphReliable = glyph.usable && (read.usable !== false && read.candidate === glyph.candidate && read.score >= .65 && read.margin >= .025 || glyph.score >= .88);
        // A fragmented first glyph must not replace a plausible two-digit reading.
        if (glyph.candidate < 10 && read.candidate >= 10 && read.score >= .65 && !glyph.usable)
            return { ...read, digitBox: glyph.digitBox, source: 'whole' };
        const legacyStrong = read.candidate >= 0 && read.usable !== false && read.score >= .82 && read.margin >= .05;
        const common = { digitBox: glyph.digitBox, glyphs: glyph.glyphs, segmentation: glyph.segmentation, complete: glyph.complete };
        if (glyph.complete === false && read.candidate >= 0 && read.candidate < 10)
            return { ...read, ...common, usable: false, value: null, reason: 'glyph-incomplete', source: 'conflict' };
        if (glyph.usable && read.candidate >= 0 && (legacyStrong || read.score >= .7 && read.margin >= .04 || glyph.candidate < 10 && read.candidate >= 10 && read.score >= .65) && read.candidate !== glyph.candidate)
            return { ...read, ...common, usable: false, value: null, reason: 'number-source-conflict', source: 'conflict' };
        if (glyphReliable && (!legacyStrong || read.candidate === glyph.candidate))
            return { ...glyph, numberBox: read.numberBox, numberGeometry: read.numberGeometry, whole: { candidate: read.candidate, score: read.score, margin: read.margin, usable: read.usable, reason: read.reason } };
        // Neither reader has earned precedence. Do not feed a weak disagreement
        // into the timer history (e.g. whole 37 versus complete glyphs 32).
        if (glyph.usable && glyph.complete !== false && read.usable !== false && read.candidate >= 0 && read.candidate !== glyph.candidate)
            return { ...read, ...common, usable: false, value: null, reason: 'number-source-conflict', source: 'conflict' };
        const corroborated = read.usable !== false && read.score >= .65 && read.margin >= .025
            && (glyph.alternatives ?? [glyph]).some(g => g.complete !== false && g.candidate === read.candidate && g.glyphs.every(digit => digit.score >= .8 && digit.margin >= .015 || digit.score >= .68 && digit.margin >= .08));
        return { ...read, ...common, corroborated, source: corroborated ? 'corroborated' : 'whole' };
    }
    numberBackground(rgb, k, box, whole, glyph) {
        if ((box.layout ?? 'lower-left') !== 'lower-left' || this.searchStatus[k] !== 'found' || this.identityContradicted[k]
            || glyph?.reason !== 'glyph-incomplete' || glyph.complete !== false || glyph.glyphs?.length !== 1 || !Number.isInteger(glyph.candidate) || glyph.candidate < 0 || glyph.candidate > 9
            || !(glyph.score >= .88 && glyph.margin >= .04) || whole.usable === false || whole.candidate !== glyph.candidate || !(whole.score >= .65 && whole.margin >= .025)
            || this.templates.alpha.get(k).filter(a => a >= 245).length < 32 * 32 * .9)
            return null;
        const identity = this.identity(rgb, k, box);
        if (!identity.reliable || !(identity.shape >= .9 && identity.residual <= .1))
            return null;
        return this.glyphReader.explainTemplateBackground(rgb, box, this.templates.sources.get(k), this.templates.sourceAlpha.get(k), glyph);
    }
    numberEnlarged(rgb, k, box, whole, glyph, selected, read) {
        if ((box.layout ?? 'lower-left') !== 'lower-left' || this.searchStatus[k] !== 'found' || this.identityContradicted[k]
            || !(box[3] >= 24 && box[3] <= 40) || !(read.score < .82) || read.usable === false || read.source === 'conflict'
            || [glyph, selected].some(g => g?.usable || g?.complete === false || g?.reason === 'glyph-mask-conflict')
            || whole.usable !== true || !Number.isInteger(whole.candidate) || whole.candidate < 10 || whole.candidate > 59
            || !(whole.score >= .65 && whole.margin >= .025))
            return null;
        if (!this.identity(rgb, k, box).reliable)
            return null;
        return this.glyphReader.readEnlarged(rgb, box, whole);
    }
    numberVisibility(rgb, k, box, read, central, cell, e) {
        const unknown = reason => ({ visibility: 'unknown', visibilityReason: reason });
        if (this.searchStatus[k] !== 'found' || this.identityContradicted[k])
            return unknown('identity-unconfirmed');
        if (read.usable === false || read.source === 'conflict' || read.complete === false)
            return unknown('number-unconfirmed');
        if (read.numberGeometry && !['reused', 'searched'].includes(read.numberGeometry.reason))
            return unknown('geometry-pending');
        if (read.candidate >= 0) {
            return read.score >= .82 || read.score >= .75 && read.margin >= .08 || read.corroborated
                ? { visibility: 'visible', visibilityReason: 'digit-evidence' } : unknown('weak-number');
        }
        const sparse = sum(this.templates.alpha.get(k)) / 255 < 32 * 32 * .9, geometry = this.numberFrames[k];
        // A newly searched no-digit crop does not establish a transparent icon's
        // digit frame. Only geometry previously verified by numerals may prove blank.
        if (!central && sparse && !geometry)
            return unknown('geometry-unconfirmed');
        const frame = cell ?? (central ? box : sparse ? [box[0], box[1] + box[3] / 2 + geometry.dx, box[2] + box[3] / 2 + geometry.dy, geometry.size] : box);
        const identity = this.identity(rgb, k, box);
        if (!identity.reliable)
            return unknown('identity-unconfirmed');
        if (this.scene) {
            const [, x, y, s] = frame, { rgb: source, x: ox, y: oy } = this.scene;
            if (Math.floor(x + s * (central ? .08 : -.25)) + ox < 0 || Math.floor(y + s * (central ? .25 : .45)) + oy < 0
                || Math.ceil(x + s * (central ? .9 : .8)) + ox > source.cols || Math.ceil(y + s * (central ? .83 : 1.2)) + oy > source.rows)
                return unknown('source-region-incomplete');
        }
        // Identity can survive a panel covering only the digits. Inspect the region
        // on matched icons too; evidence.panel otherwise covers only missing icons.
        if (e.panel[k] || this.panel(rgb, frame, rgb.rows))
            return unknown('number-obscured');
        const reader = central ? this.centralGlyphReader : this.glyphReader;
        const visibility = reader.inspectVisibility(rgb, frame, central && this.gcwMatcher?.warm.has(k));
        return { visibility, visibilityReason: visibility === 'blank' ? 'complete-region-without-strokes' : 'region-incomplete-or-fragmented' };
    }
    compatibilityNumber(rgb, k, e) {
        const reads = {};
        const iconLayout = this.gcwMatcher?.has(k) ? 'gcw-sparse' : e.boxes[k].layout ?? 'lower-left', diagnostic = this.diagnostics[k] ??= {};
        const cell = this.identity(rgb, k, e.boxes[k]).cellBox ?? null;
        const warm = this.gcwMatcher?.warm.has(k);
        const central = iconLayout === 'central' || cell ? this.centralGlyphReader.read(rgb, cell ?? e.boxes[k], warm) : null;
        if (central && (warm || central.reason !== 'no-central-digits')) {
            reads[k] = { ...central, ...this.numberVisibility(rgb, k, e.boxes[k], central, central, cell, e) };
            diagnostic.number = { iconLayout, layout: 'central', glyphClassifier: 'central-shape', central, reason: central.reason };
            return reads[k];
        }
        const glyph = this.glyphReader.read(rgb, e.boxes[k]);
        const whole = this.numberRead(rgb, e.boxes[k], k, e.boxes, glyph);
        // Preserve a readable artwork-relative crop (especially small legacy
        // HUDs). The independently verified digit frame is a fallback when that
        // crop cannot read the strokes; a whole-patch box is not necessarily the
        // best connected-component crop at every resolution.
        const frame = this.numberFrames[k] && whole.numberBox ? whole.numberBox : e.boxes[k];
        const fallback = !glyph?.usable && frame !== e.boxes[k] ? this.glyphReader.read(rgb, frame) : null;
        const selectedGlyph = fallback?.usable || !glyph ? fallback : glyph;
        const background = selectedGlyph === glyph ? this.numberBackground(rgb, k, e.boxes[k], whole, glyph) : null;
        reads[k] = this.combineNumber(whole, background?.read ?? selectedGlyph);
        const original = reads[k], enlarged = this.numberEnlarged(rgb, k, e.boxes[k], whole, glyph, selectedGlyph, original);
        if (enlarged?.read)
            reads[k] = this.combineNumber(whole, enlarged.read);
        // Preserve every offending mask, rather than letting the shared reader
        // discard a completeness veto just because one colour mask looks clean.
        if (iconLayout === 'lower-left' && !central && reads[k].reason === 'glyph-incomplete' && selectedGlyph?.glyphs?.length === 1
            && this.templates.alpha.get(k).filter(a => a >= 245).length >= 32 * 32 * .9) {
            const variants = selectedGlyph.alternatives ?? [selectedGlyph];
            if (variants.every(v => v.candidate === selectedGlyph.candidate && v.glyphs.length === 1 && sameDigitBox(v.digitBox, selectedGlyph.digitBox)
                && (v.complete !== false || v.trailingBoxes?.length))) {
                const trailingBoxes = [...new Map(variants.flatMap(v => v.trailingBoxes ?? []).map(b => [b.join(','), b])).values()];
                if (trailingBoxes.length) {
                    const visibleSource = this.visibleNumberSource(rgb);
                    reads[k].incompleteGlyph = { candidate: selectedGlyph.candidate, score: selectedGlyph.score, margin: selectedGlyph.margin,
                        digitBox: selectedGlyph.digitBox, trailingBoxes, visibleSource, whole: { candidate: whole.candidate, score: whole.score, margin: whole.margin, usable: whole.usable } };
                }
            }
        }
        Object.assign(reads[k], this.numberVisibility(rgb, k, e.boxes[k], reads[k], central, cell, e));
        diagnostic.number = { iconLayout, layout: 'lower-left', glyphClassifier: 'shared-shape-linear', fallbackFrom: central ? 'central' : undefined,
            central, whole, glyph, geometryGlyph: fallback, background: background?.diagnostic,
            ...(enlarged ? { original, enlarged: enlarged.diagnostic } : {}), reason: reads[k].reason, source: reads[k].source };
        const progress = this.numberProgress(rgb, k, e.boxes[k], reads[k].numberBox, central);
        if (progress !== undefined)
            reads[k].progress = progress;
        return reads[k];
    }
    numberProgress(rgb, k, box, numberBox, central) {
        // Renewal observes the original icon frame, independently of digit discovery.
        if (central || !numberBox && sum(this.templates.alpha.get(k)) / 255 < 32 * 32 * .9)
            return undefined;
        const patch = this.crop(rgb, numberBox ?? box, 24, this.cv.INTER_AREA);
        let light = 0;
        try {
            const pixels = patch.data;
            for (let y = 0; y < 16; y++)
                for (let x = 0; x < 24; x++) {
                    const i = (y * 24 + x) * 3, r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
                    if (Math.min(r, g, b) > 160 && Math.max(r, g, b) - Math.min(r, g, b) < 80)
                        light++;
                }
        }
        finally {
            patch.delete();
        }
        return light / (24 * 16);
    }
    visibleNumberSource(rgb) {
        const scene = this.scene, left = Math.max(0, -(scene?.x ?? 0)), top = Math.max(0, -(scene?.y ?? 0));
        return scene ? { x: left, y: top, width: Math.min(rgb.cols, scene.rgb.cols - scene.x) - left, height: Math.min(rgb.rows, scene.rgb.rows - scene.y) - top } : undefined;
    }
    observe(rgb, t) {
        this.panelLines = null;
        this.panelDetailTiles = new Set();
        const started = performance.now(), ob = this.locate(rgb, t), e = this.evidence(rgb, ob, t), reads = {};
        const numberStarted = performance.now();
        let numberUnifiedMs = 0;
        const gradientTargets = [];
        this.numberReader.beginFrame({ rgb, t, epoch: this.shape, ids: this.kinds, intervalMs: this.baseIntervalMs });
        for (const k of this.numberReader.order) {
            if (this.identityContradicted?.[k]) {
                this.numberReader.forget(k);
                this.gradientEvidence.delete(k);
            }
            if (!e.boxes[k])
                continue;
            const compatibility = this.compatibilityNumber(rgb, k, e);
            const identity = this.identity(rgb, k, e.boxes[k]);
            const opaqueCell = this.templates.alpha.get(k).filter(a => a >= 245).length >= 32 * 32 * .9 ? e.boxes[k] : undefined;
            const recoveredCell = ['reused', 'searched'].includes(compatibility.numberGeometry?.reason) ? compatibility.numberBox : undefined;
            const unifiedStarted = performance.now();
            reads[k] = this.gcwMatcher?.warm.has(k) && identity.cellBox ? compatibility : this.numberReader.read({ id: k, rgb, box: e.boxes[k], boxes: e.boxes, cell: identity.cellBox ?? opaqueCell ?? recoveredCell,
                profile: this.tintMatcher ? 'mxdc' : this.profile, layout: e.boxes[k].layout ?? 'lower-left',
                template: { rgb: this.templates.sources.get(k), alpha: this.templates.sourceAlpha.get(k) },
                visibleSource: this.visibleNumberSource(rgb),
                identityReliable: identity.reliable && this.searchStatus[k] === 'found' && !this.identityContradicted?.[k], obscured: !!e.panel[k] || compatibility.visibilityReason === 'number-obscured' }, compatibility);
            numberUnifiedMs += performance.now() - unifiedStarted;
            if (this.numberReader.diagnostics[k])
                this.diagnostics[k].number.unified = this.numberReader.diagnostics[k];
            const current = reads[k], number = this.diagnostics[k].number, box = e.boxes[k];
            const weak = !(current.usable !== false && current.candidate >= 0 && current.score >= .65);
            const established = this.gradientEvidence.get(k);
            const recent = established && t - established.at <= 3 && this.sameLocation(established.box, box);
            const clippedLegacy = recent && established.confirmed && !weak && current.candidate >= 10 && current.digitBox?.[3] < box[3] * .22
                && !(number.whole?.usable !== false && number.whole?.score >= .65);
            const agreesWithGlyph = recent && established.confirmed && weak && compatibility.reason === 'number-source-conflict'
                && number.glyph?.usable === true && !(number.whole?.usable !== false && number.whole?.score >= .65);
            if ((weak || clippedLegacy) && identity.reliable && this.searchStatus[k] === 'found' && !this.identityContradicted?.[k]
                && number.layout === 'lower-left' && (box.layout ?? 'lower-left') === 'lower-left'
                && (identity.cellBox || opaqueCell) && !e.panel[k] && current.visibility !== 'blank'
                && !/ownership|identity-unconfirmed|source-region|mask-conflict|crop-conflict|region-conflict/.test([current.reason, current.visibilityReason, compatibility.reason, compatibility.visibilityReason].join(' '))
                && (agreesWithGlyph || ![current.reason, compatibility.reason].includes('number-source-conflict')))
                gradientTargets.push({ k, clippedLegacy, agree: agreesWithGlyph ? number.glyph.candidate : undefined, prior: recent ? established : null });
        }
        // Use the unused discovery budget after existing readers have finished.
        const gradientStarted = performance.now(), gradientDeadline = gradientStarted + Math.min(3, this.numberReader.remainingMs);
        for (const { k, clippedLegacy, agree, prior } of gradientTargets) {
            if (performance.now() >= gradientDeadline)
                break;
            const box = e.boxes[k];
            const result = readGradientDigits(rgb, box, this.visibleNumberSource(rgb), Object.entries(e.boxes).filter(([id]) => id !== k).map(([, box]) => box), reads[k], gradientDeadline, clippedLegacy);
            // The generic panel probe also catches some dark digit outlines. Actual
            // enclosing panels still veto a gradient match.
            if (result.read && (reads[k].visibilityReason === 'number-obscured' || reads[k].reason === 'number-obscured')
                && this.panel(rgb, e.boxes[k], rgb.rows, true))
                continue;
            this.diagnostics[k].number.gradient = result.read ? { candidate: result.read.candidate, glyphs: result.read.glyphs } : result;
            if (result.read && (agree === undefined || result.read.candidate === agree)) {
                const { candidate } = result.read;
                reads[k] = result.read;
                if (candidate >= 10)
                    this.gradientEvidence.set(k, { box, at: t, candidate, confirmed: !!prior && (prior.confirmed || prior.candidate !== candidate) });
            }
            else if (!result.read && reads[k].reason === 'weak-number-evidence' && reads[k].score < .65
                && !this.numberReader.regions.has(k) && reads[k].visibilityReason !== 'number-obscured' && performance.now() < gradientDeadline) {
                const number = this.diagnostics[k].number;
                const recovered = this.numberReader.detector.readCornerGlyph(rgb, box, this.templates.sources.get(k), number.glyph, this.visibleNumberSource(rgb), gradientDeadline);
                if (recovered)
                    reads[k] = { ...recovered, progress: reads[k].progress };
            }
        }
        if (gradientTargets.length) {
            const elapsed = performance.now() - gradientStarted;
            numberUnifiedMs += elapsed;
            this.numberReader.elapsedMs += elapsed;
        }
        for (const k of this.numberReader.order) {
            if (!reads[k])
                continue;
            const read = reads[k];
            this.diagnostics[k].number.selected = { candidate: read.candidate, score: read.score, margin: read.margin, usable: read.usable,
                source: read.source, classifier: read.classifier ?? (read.source === 'whole' ? 'whole-number' : read.source === 'glyph' ? this.diagnostics[k].number.glyphClassifier : undefined),
                candidateSources: read.candidateSources, reason: read.reason,
                visibility: read.visibility, visibilityReason: read.visibilityReason, complete: read.complete, regionState: read.regionState };
        }
        this.timings = { ...this.timings, numberMs: performance.now() - numberStarted, numberUnifiedMs, numberDiscoveryMs: this.numberReader.elapsedMs, observeMs: performance.now() - started };
        return { quality: ob.quality, boxes: e.boxes, scores: e.scores, parts: e.parts, panel: e.panel, reads, searchHeight: ob.search_height, searched: [...this.searched], searchStatus: this.searchStatus, searchEpoch: this.shape, identityContradicted: this.identityContradicted, localAbsent: Object.fromEntries(this.kinds.map(k => [k, !!this.diagnostics[k]?.localAbsent])), diagnostics: { implementation: this.profile === 'gcw' ? 'buff-gcw-sparse-v1' : 'buff-digits-v8', ...(this.profile === 'gcw' ? { profile: this.profile } : {}), ...(this.tintMatcher ? { profile: 'mxdc' } : {}), targets: this.diagnostics, timings: this.timings, cache: { entries: this.templates.entries.size, bytes: this.templates.bytes }, frame: [rgb.cols, rgb.rows], sourceFrame: [this.scene?.rgb.cols ?? rgb.cols, this.scene?.rgb.rows ?? rgb.rows], origin: [this.scene?.x ?? 0, this.scene?.y ?? 0] } };
    }
    // Owned matrices are always contiguous; an OpenCV ROI retains its parent's
    // row stride and cannot be used by the flat pixel readers in this engine.
    frameMat(key, width, height, type) {
        let mat = this[key];
        if (!mat || mat.cols !== width || mat.rows !== height) {
            mat?.delete();
            this[key] = null;
            mat = this[key] = new this.cv.Mat(height, width, type);
        }
        return mat;
    }
    processFrame({ pixels, width, height, region }, t) {
        const cv = this.cv, { x, y, width: w, height: h } = region;
        let roi = null, destination = null;
        try {
            if (pixels.length !== width * height * 4)
                throw new RangeError('Invalid full-frame pixel length');
            const rgba = this.frameMat('frameRgba', width, height, cv.CV_8UC4);
            const rgb = this.frameMat('frameRgb', width, height, cv.CV_8UC3);
            const cropped = this.frameMat('regionRgb', w, h, cv.CV_8UC3);
            rgba.data.set(pixels);
            cv.cvtColor(rgba, rgb, cv.COLOR_RGBA2RGB);
            if (x >= 0 && y >= 0 && x + w <= width && y + h <= height) {
                roi = this.roi(rgb, x, y, w, h);
                roi.copyTo(cropped);
            }
            else {
                // Match Canvas getImageData's transparent-black padding for a legacy
                // region outside the source, while keeping the output contiguous.
                cropped.setTo(new cv.Scalar(0, 0, 0));
                const left = Math.max(0, x), top = Math.max(0, y), right = Math.min(width, x + w), bottom = Math.min(height, y + h);
                if (right > left && bottom > top) {
                    roi = this.roi(rgb, left, top, right - left, bottom - top);
                    destination = this.roi(cropped, left - x, top - y, right - left, bottom - top);
                    roi.copyTo(destination);
                    destination.delete();
                    destination = null;
                }
            }
            roi?.delete();
            roi = null;
            this.scene = { rgb, x, y };
            return this.observe(cropped, t);
        }
        catch (error) {
            this.releaseFrame();
            throw error;
        }
        finally {
            destination?.delete();
            roi?.delete();
            this.scene = null;
        }
    }
    process(pixels, width, height, t, context) {
        const cv = this.cv, rgba = cv.matFromArray(height, width, cv.CV_8UC4, pixels), rgb = new cv.Mat();
        let sceneRgba = null, sceneRgb = null;
        try {
            if (context) {
                sceneRgba = cv.matFromArray(context.height, context.width, cv.CV_8UC4, context.pixels);
                sceneRgb = new cv.Mat();
                cv.cvtColor(sceneRgba, sceneRgb, cv.COLOR_RGBA2RGB);
                this.scene = { rgb: sceneRgb, x: context.x, y: context.y };
            }
            cv.cvtColor(rgba, rgb, cv.COLOR_RGBA2RGB);
            return this.observe(rgb, t);
        }
        finally {
            this.scene = null;
            sceneRgba?.delete();
            sceneRgb?.delete();
            rgba.delete();
            rgb.delete();
        }
    }
}
// Features are generated lazily for actual candidate sizes and bounded by the LRU.
export function createBuffVision(cv, icons, numbers, options) { return new BuffVisionEngine(cv, icons, numbers, options); }
