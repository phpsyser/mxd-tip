// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { sharedGlyphReader } from './vision-glyph-resources.js';
import { BuffDigitRegions, contains, intersects, matByteView, sameDigitBox } from './vision-number-regions.js';
const rect = box => ({ x: box[0], y: box[1], width: box[2], height: box[3] });
// Compatibility retains the existing timer's evidence admission gate. Its
// stronger endpoint/renewal gates remain in the timer; discovery has separate
// .88/.04 glyph gates and must not silently raise the legacy entry threshold.
const reliable = read => read && read.usable !== false && read.candidate >= 0 && read.candidate <= 59 && read.score >= .65;
const relative = (r, b) => ({ x: (r.x - b[1]) / b[3], y: (r.y - b[2]) / b[3], width: r.width / b[3], height: r.height / b[3] });
const project = (r, b) => ({ x: b[1] + r.x * b[3], y: b[2] + r.y * b[3], width: r.width * b[3], height: r.height * b[3] });
// A narrow gray line immediately outside the MXDC cell can resemble a 1.
// Only discard that competing group after accounting for all trailing strokes.
function verifyCornerDigit(detector, input, compatibility, result) {
    const evidence = compatibility.incompleteGlyph, whole = evidence?.whole;
    if (!evidence || compatibility.reason !== 'glyph-incomplete' || !whole?.usable || whole.candidate !== evidence.candidate
        || whole.score < .65 || whole.margin < .025 || !input.template?.alpha)
        return null;
    const [, x, y, size] = input.box, cell = { x, y, width: size, height: size }, digit = rect(evidence.digitBox);
    if (!contains(cell, digit) || digit.x - x > size * .12 || digit.y - y < size * .55
        || input.visibleSource && !contains(input.visibleSource, cell))
        return null;
    const credible = result.candidates.filter(c => c.usable);
    const agrees = c => c.candidate === whole.candidate && sameDigitBox(c.digitBox, evidence.digitBox);
    const edge = c => c.candidate === 1 && c.segmentation === 'grayscale' && c.digitBox[2] === 1 && c.digitBox[0] + 1 === x;
    if (!credible.some(edge) || !credible.every(c => edge(c) || agrees(c))
        || !credible.some(c => agrees(c) && c.method.includes(':yellow')))
        return null;
    const proof = detector.reader.explainTemplateBackground(input.rgb, input.box, input.template.rgb, input.template.alpha, { ...compatibility, score: evidence.score, margin: evidence.margin, trailingBoxes: evidence.trailingBoxes });
    if (!proof.read.usable || !proof.read.complete || proof.read.candidate !== whole.candidate)
        return null;
    return { ...proof.read, value: whole.candidate, visibility: 'visible', visibilityReason: 'digit-evidence', source: 'corroborated',
        corroborated: true, reason: 'template-background-explained', candidateSources: ['compatibility:whole', 'glyph:yellow', 'template-background'] };
}
const signature = (rgb, r) => {
    let hash = 2166136261;
    const pixels = matByteView(rgb, 3), stride = rgb.step[0];
    const left = Math.max(0, Math.floor(r.x)), top = Math.max(0, Math.floor(r.y)), right = Math.min(rgb.cols, Math.ceil(r.x + r.width)), bottom = Math.min(rgb.rows, Math.ceil(r.y + r.height));
    for (let y = top; y < bottom; y++)
        for (let x = left; x < right; x++)
            for (let c = 0; c < 3; c++)
                hash = Math.imul(hash ^ pixels[y * stride + x * 3 + c], 16777619);
    return hash >>> 0;
};
/** Shared numeral entry. Icon matchers supply identity and geometry separately. */
export class BuffNumberReader {
    constructor(cv) { this.detector = new BuffDigitRegions(cv, sharedGlyphReader(cv)); this.reset(); }
    reset() { this.regions = new Map(); this.compatibilityRegions = new Map(); this.cursor = 0; this.diagnostics = {}; this.epoch = undefined; this.deferred = new Set(); }
    forget(id) { this.regions.delete(id); this.compatibilityRegions.delete(id); this.deferred.delete(id); }
    beginFrame(frame) {
        if (this.epoch !== undefined && frame.epoch !== this.epoch) {
            this.regions.clear();
            this.compatibilityRegions.clear();
            this.deferred.clear();
        }
        this.epoch = frame.epoch;
        this.frame = frame;
        this.remainingMs = 20;
        this.elapsedMs = 0;
        this.diagnostics = {};
        const ids = frame.ids ?? [], offset = this.cursor++ % Math.max(1, ids.length);
        const rotated = [...ids.slice(offset), ...ids.slice(0, offset)];
        this.order = [...rotated.filter(id => this.regions.get(id)?.confirmed), ...rotated.filter(id => !this.regions.get(id)?.confirmed)];
        // Give a previously deferred target the next first slot. Otherwise enough
        // confirmed targets could consume every discovery budget indefinitely.
        const overdue = rotated.find(id => this.deferred.has(id));
        if (overdue)
            this.order = [overdue, ...this.order.filter(id => id !== overdue)];
    }
    envelope(read) {
        const r = rect(read.digitBox), single = read.glyphs.length === 1, pad = r.height * (single ? 1.8 : .35), vertical = single ? .4 : .2;
        return { x: r.x - pad, y: r.y - r.height * vertical, width: r.width + pad * 2, height: r.height * (1 + vertical * 2) };
    }
    anchorCompatibility(id, read, box, t) {
        if (!read.digitBox || read.complete === false || !read.glyphs?.length || !read.glyphs.every(g => g.score >= .82 && g.margin >= .04))
            return;
        const r = rect(read.digitBox);
        this.regions.set(id, { relative: relative(this.envelope(read), box), size: box[3], baseline: (r.y + r.height - box[2]) / box[3], height: r.height / box[3], layout: read.layout, first: t, last: t, lastVote: t, votes: 0, fingerprints: new Set(), confirmed: true, compatibility: true });
    }
    diagnostic(id, result, state) {
        this.diagnostics[id] = { regionState: state?.confirmed ? 'confirmed' : state ? 'confirming' : 'unconfirmed', region: result.area,
            confirmationSource: state?.compatibility ? 'compatible-reader' : 'independent-frames',
            evidence: state && !state.compatibility ? { frames: state.votes, spanSeconds: state.lastVote - state.first } : undefined,
            reason: result.read?.reason ?? result.reason, pending: result.pending ?? false,
            ...(result.completeness ? { completeness: result.completeness } : {}),
            ...(result.recovery ? { regionRecovery: result.recovery } : {}),
            candidates: (result.candidates ?? []).slice(0, 32).map(c => ({ candidate: c.candidate, score: c.score, margin: c.margin, complete: c.complete, usable: c.usable, box: c.digitBox, glyphs: c.glyphs, classifier: c.classifier, method: c.method, reason: c.reason })),
            rejected: (result.rejected ?? []).slice(0, 16) };
    }
    recover(input, compatibility, state, result, reserved) {
        const { rgb, box } = input, t = this.frame.t, from = project(state.relative, box), whole = compatibility.whole;
        const central = input.profile === 'gcw' && input.layout === 'central' && compatibility.layout === 'central';
        const timeout = Math.max(3, 2 * (this.frame.intervalMs ?? 1000) / 1000 + 1);
        if (state.recovery && t - state.recovery.last > timeout)
            delete state.recovery;
        if (result.read?.source === 'conflict' || result.reason === 'number-ownership-ambiguous')
            delete state.recovery;
        const geometry = compatibility.digitBox ? rect(compatibility.digitBox) : null;
        const matches = (a, b) => Math.abs(a.baseline - b.baseline) <= .12 && Math.abs(a.height - b.height) <= .12
            && Math.abs(a.x - b.x) <= .12;
        const normalized = geometry ? { baseline: (geometry.y + geometry.height - box[2]) / box[3], height: geometry.height / box[3], x: (geometry.x - box[1]) / box[3] } : null;
        if (state.recovery && normalized && !matches(state.recovery, normalized))
            delete state.recovery;
        if (compatibility.source === 'conflict' || /conflict|incomplete/.test(compatibility.reason ?? ''))
            delete state.recovery;
        if (!geometry || contains(from, geometry) || compatibility.usable !== true || compatibility.complete !== true
            || compatibility.source !== 'glyph' || !compatibility.glyphs?.length || !Number.isInteger(compatibility.candidate)
            || compatibility.candidate < 0 || compatibility.candidate > 59 || !(compatibility.score >= .88 && compatibility.margin >= .04)
            || !compatibility.glyphs.every(g => g.score >= .88 && g.margin >= .04)
            || !central && (whole?.usable !== true || whole.candidate !== compatibility.candidate || !(whole.score >= .65 && whole.margin >= .025)
                || /conflict|incomplete|pending/.test(whole.reason ?? '')) || /conflict|incomplete|pending/.test(compatibility.reason ?? ''))
            return null;
        const diagnostic = { status: 'rejected', path: central ? 'gcw-central' : 'whole-and-glyph', from, to: this.envelope(compatibility), candidate: compatibility.candidate, whole, frames: 0, values: 0, spanSeconds: 0 };
        const reject = reason => { delete state.recovery; return { ...diagnostic, reason }; };
        const source = input.visibleSource ?? { x: 0, y: 0, width: rgb.cols, height: rgb.rows };
        if (!contains(source, { x: geometry.x - 1, y: geometry.y - 1, width: geometry.width + 2, height: geometry.height + 2 }))
            return reject('source-region-incomplete');
        if (central) {
            const cell = input.cell;
            if (!input.identityReliable || input.obscured || !cell || !contains({ x: cell[1], y: cell[2], width: cell[3], height: cell[3] }, geometry))
                return reject('identity-or-cell-unconfirmed');
            if (Object.entries(input.boxes ?? {}).some(([id, b]) => id !== input.id && intersects({ x: b[1], y: b[2], width: b[3], height: b[3] }, geometry)))
                return reject('number-ownership-ambiguous');
        }
        else if (reserved && !intersects(project(reserved.relative, box), geometry))
            return reject('number-ownership-ambiguous');
        if (result.read?.source === 'conflict' || result.reason === 'number-ownership-ambiguous')
            return reject('number-ownership-ambiguous');
        if (this.remainingMs <= 0)
            return { ...diagnostic, status: 'pending', reason: 'number-search-pending' };
        const alternative = this.detector.read({ ...input, neighbors: Object.entries(input.boxes ?? {}).filter(([key]) => key !== input.id).map(([, b]) => b), region: diagnostic.to,
            budget: { remaining: () => this.remainingMs, spend: ms => { this.remainingMs -= ms; this.elapsedMs += ms; } } });
        diagnostic.shared = alternative.read && { candidate: alternative.read.candidate, score: alternative.read.score, margin: alternative.read.margin, digitBox: alternative.read.digitBox };
        if (alternative.pending || this.remainingMs <= 0)
            return { ...diagnostic, status: 'pending', reason: 'number-search-pending' };
        const read = alternative.read;
        if (!read?.usable || !read.complete || read.candidate !== compatibility.candidate || !sameDigitBox(read.digitBox, compatibility.digitBox))
            return reject(alternative.reason ?? read?.reason ?? 'recovery-evidence-incomplete');
        if (!central && result.read?.usable)
            return reject('number-ownership-ambiguous');
        let pending = state.recovery;
        if (!pending)
            pending = state.recovery = { ...normalized, first: t, last: t, lastVote: t, samples: [], oldSamples: [], fingerprints: new Set() };
        if (central) {
            const old = result.read;
            if (old?.usable && old.complete && old.score >= .88 && old.margin >= .04) {
                pending.oldSamples.push(old.candidate);
                if (pending.oldSamples.length > 32)
                    pending.oldSamples.shift();
                if (new Set(pending.oldSamples).size > 1)
                    return reject('competing-changing-counter');
            }
            const previous = pending.samples.at(-1);
            if (previous && (read.candidate > previous.value || Math.abs(previous.value - read.candidate - (t - previous.t)) > 1))
                return reject('counter-progression-conflict');
        }
        const hash = signature(rgb, geometry);
        if ((!pending.samples.length || t > pending.lastVote) && !pending.fingerprints.has(hash)) {
            pending.samples.push({ t, value: read.candidate });
            pending.fingerprints.add(hash);
            pending.lastVote = t;
            pending.last = t;
            // Bound retained evidence without allowing background animation to vote.
            if (pending.samples.length > 32) {
                pending.samples.shift();
                pending.fingerprints.delete(pending.fingerprints.values().next().value);
                pending.first = pending.samples[0].t;
            }
        }
        Object.assign(diagnostic, { frames: pending.samples.length, values: new Set(pending.samples.map(s => s.value)).size, spanSeconds: pending.lastVote - pending.first });
        if (diagnostic.frames < 3 || diagnostic.values < 2 || diagnostic.spanSeconds < 1)
            return { ...diagnostic, status: 'confirming', reason: 'number-region-recovering' };
        return { ...diagnostic, status: 'recovered', reason: 'corroborated-region-recovery' };
    }
    read(input, compatibility) {
        const { id, rgb, box, identityReliable, obscured } = input, t = this.frame.t;
        let state = this.regions.get(id);
        if (state && Math.abs(state.size - box[3]) > Math.max(2, state.size * .06)) {
            this.forget(id);
            state = null;
        }
        let reserved = this.compatibilityRegions.get(id);
        if (reserved && Math.abs(reserved.size - box[3]) > Math.max(2, reserved.size * .06)) {
            this.forget(id);
            state = null;
            reserved = null;
        }
        // Complete but unreadable counter strokes still make another region's
        // ownership uncertain. This is only a spatial veto: it never admits their
        // label, confirms their region, or changes either reader's numeric gate.
        const glyphAnchor = compatibility.complete === true && compatibility.digitBox && compatibility.glyphs?.length
            && compatibility.glyphs.every(g => g.score >= .65 && g.margin >= .025);
        const glyphArea = compatibility.digitBox ? rect(compatibility.digitBox) : null;
        // Reservations must respect the same established geometry as new reads.
        // A disappearing central counter must not hand its reservation to an
        // unrelated lower-left border stroke merely because the region is wide.
        const centralRegion = input.profile === 'gcw' && state?.layout === 'central';
        const sameRegion = (!centralRegion || compatibility.layout === 'central') && (!state?.confirmed || state.compatibility || glyphArea
            && Math.abs((glyphArea.y + glyphArea.height - box[2]) / box[3] - state.baseline) <= .12 && Math.abs(glyphArea.height / box[3] - state.height) <= .12);
        if (identityReliable && !obscured && glyphAnchor && sameRegion) {
            reserved = { relative: relative(rect(compatibility.digitBox), box), size: box[3] };
            this.compatibilityRegions.set(id, reserved);
        }
        const region = state ? project(state.relative, box) : undefined;
        const compatible = () => ({ ...compatibility, ...(compatibility.digitBox ? { digitRegion: rect(compatibility.digitBox), regionState: 'confirmed' } : {}), candidateSources: [`compatibility:${compatibility.source ?? 'whole'}`] });
        if ((!state?.confirmed || state.compatibility) && (!centralRegion || compatibility.layout === 'central') && reliable(compatibility)) {
            if (state && compatibility.digitBox && !contains(region, rect(compatibility.digitBox)))
                this.forget(id);
            this.anchorCompatibility(id, compatibility, box, t);
            return compatible();
        }
        if (state?.compatibility && compatibility.visibility === 'blank')
            return { ...compatible(), digitRegion: region, regionState: 'confirmed' };
        if (!identityReliable || obscured) {
            if (state)
                delete state.recovery;
            this.diagnostics[id] = { reason: obscured ? 'number-obscured' : 'identity-unconfirmed' };
            return state ? { ...compatibility, candidate: -1, value: null, usable: false, visibility: 'unknown', reason: obscured ? 'number-obscured' : 'identity-unconfirmed', digitRegion: region, regionState: state.confirmed ? 'confirmed' : 'confirming' } : compatibility;
        }
        const search = { ...input, neighbors: Object.entries(input.boxes ?? {}).filter(([key]) => key !== id).map(([, b]) => b),
            budget: { remaining: () => this.remainingMs, spend: ms => { this.remainingMs -= ms; this.elapsedMs += ms; } } };
        const result = this.detector.read({ ...search, region });
        if (glyphAnchor && !sameRegion)
            (result.rejected ??= []).push({ candidate: compatibility.candidate, box: compatibility.digitBox, reason: 'compatibility-region-conflict' });
        if (input.profile === 'mxdc' && input.layout === 'lower-left' && compatibility.incompleteGlyph && sameRegion
            && !result.pending && !result.read?.usable && !result.read?.source && this.remainingMs > 0
            && (!state || state.compatibility && glyphArea && contains(region, glyphArea))) {
            // A cropped mask can omit the cell edge. Inspect the whole cell only
            // after the normal region search failed, within the same frame budget.
            const corner = region ? this.detector.read(search) : result;
            if (corner.reason === 'number-ownership-ambiguous') {
                const started = performance.now(), verified = verifyCornerDigit(this.detector, input, compatibility, corner);
                const elapsed = performance.now() - started;
                this.remainingMs -= elapsed;
                this.elapsedMs += elapsed;
                if (verified && this.remainingMs > 0) {
                    this.anchorCompatibility(id, verified, box, t);
                    this.deferred.delete(id);
                    this.diagnostic(id, { ...corner, read: verified }, this.regions.get(id));
                    return { ...verified, digitRegion: rect(verified.digitBox), regionState: 'confirmed' };
                }
            }
        }
        this.diagnostic(id, result, state);
        const uncertain = (reason, candidate = result.read) => {
            if (this.diagnostics[id])
                this.diagnostics[id].reason = reason;
            return { ...compatibility, ...candidate, value: null, usable: false, reason, visibility: 'unknown', visibilityReason: reason,
                digitRegion: region, regionState: state?.confirmed ? 'confirmed' : state ? 'confirming' : 'unconfirmed', candidateSources: candidate?.candidateSources ?? [] };
        };
        if (result.pending) {
            if (state && (compatibility.source === 'conflict' || /conflict|incomplete/.test(compatibility.reason ?? '')))
                delete state.recovery;
            this.deferred.add(id);
            // Exhausting discovery cannot erase an already observed rejection. A
            // later complete group may explain a bad crop; an unfinished search may
            // only preserve its veto, not relabel it as ordinary missing evidence.
            if (compatibility.usable === false && (compatibility.source === 'conflict' || compatibility.complete === false))
                return uncertain(compatibility.reason ?? 'number-search-pending', compatibility);
            return uncertain('number-search-pending');
        }
        this.deferred.delete(id);
        if (state?.confirmed && !state.compatibility) {
            const previous = state.recovery ? { ...state.recovery, samples: [...state.recovery.samples], oldSamples: [...(state.recovery.oldSamples ?? [])], fingerprints: new Set(state.recovery.fingerprints) } : undefined;
            const started = performance.now(), spent = this.elapsedMs;
            try {
                result.recovery = this.recover(input, compatibility, state, result, reserved);
            }
            finally {
                const extra = Math.max(0, performance.now() - started - (this.elapsedMs - spent));
                this.remainingMs -= extra;
                this.elapsedMs += extra;
            }
            if (result.recovery && this.remainingMs <= 0) {
                state.recovery = previous;
                result.recovery = { ...result.recovery, status: 'pending', reason: 'number-search-pending' };
            }
            if (result.recovery) {
                if (result.recovery.status === 'recovered') {
                    this.anchorCompatibility(id, compatibility, box, t);
                    this.compatibilityRegions.set(id, { relative: relative(rect(compatibility.digitBox), box), size: box[3] });
                }
                this.diagnostic(id, result, this.regions.get(id));
                if (result.recovery.status === 'recovered')
                    return compatible();
                if (result.recovery.status === 'pending')
                    this.deferred.add(id);
                return uncertain(result.recovery.reason, compatibility);
            }
            if (state.recovery)
                return uncertain('number-region-recovering', compatibility);
        }
        const read = result.read;
        if (!read?.usable) {
            if (read?.source === 'conflict' || result.reason === 'number-ownership-ambiguous')
                return { ...uncertain(read?.reason ?? result.reason), candidate: -1, source: 'conflict' };
            // A weak segmentation is not a credible disagreement. Preserve a
            // complete compatibility read in the same established region.
            if (state?.confirmed && reliable(compatibility) && compatibility.digitBox && contains(region, rect(compatibility.digitBox)))
                return { ...compatible(), digitRegion: region };
            if (!state)
                return compatibility;
            const visibility = state.confirmed && !result.candidates.length && !obscured ? this.detector.inspect(rgb, region, box[3]) : 'unknown';
            return { ...uncertain(read?.reason ?? result.reason ?? 'weak-number-evidence'), visibility, visibilityReason: visibility === 'blank' ? 'complete-region-without-strokes' : 'region-incomplete-or-fragmented' };
        }
        const current = rect(read.digitBox), old = compatibility.digitBox ? rect(compatibility.digitBox) : { x: box[1], y: box[2] + box[3] * .6, width: box[3] * 17 / 30, height: box[3] * .4 };
        // Unresolved complete strokes must not be ignored in favour of a high
        // scoring artwork digit. A confirmed region pauses on this ambiguity too;
        // it cannot switch to the competing area or refresh its visual evidence.
        if (reserved && !intersects(project(reserved.relative, box), current)) {
            if (!state?.confirmed) {
                this.regions.delete(id);
                state = null;
            }
            return { ...uncertain('number-ownership-ambiguous'), candidate: -1, source: 'conflict' };
        }
        // A credible damaged counter anchors ownership too. Another counter must
        // not replace it. Recovery must explain the original strokes as part of a
        // larger complete group, rather than bypass their incompleteness veto.
        if (compatibility.complete === false && compatibility.score >= .82 && compatibility.margin >= .04 && compatibility.digitBox
            && (!contains(current, old) || read.glyphs.length <= (compatibility.glyphs?.length ?? 1))) {
            if (!compatibility.incompleteGlyph || this.remainingMs <= 0)
                return compatibility;
            const started = performance.now();
            try {
                result.completeness = this.detector.proveTrailingBackground(rgb, box[3], compatibility, result, compatibility.incompleteGlyph.visibleSource);
            }
            finally {
                const elapsed = performance.now() - started;
                this.remainingMs -= elapsed;
                this.elapsedMs += elapsed;
            }
            if (this.remainingMs <= 0)
                result.completeness = { ...result.completeness, passed: false, reason: 'number-search-pending' };
            this.diagnostics[id].completeness = result.completeness;
            if (!result.completeness.passed)
                return compatibility;
        }
        // A narrow fixed crop cannot veto a newly observed complete pair. Full,
        // credible disagreements within the same observed region still veto it.
        const same = intersects(old, current) && old.width >= current.width * .8 && Math.abs(old.y + old.height - current.y - current.height) <= current.height * .4;
        if (same && ((reliable(compatibility) && compatibility.complete !== false && compatibility.candidate !== read.candidate)
            || compatibility.source === 'conflict' && compatibility.complete !== false))
            return uncertain('number-source-conflict');
        // A minute glyph can be taller than the following seconds font. Agreement
        // between complete readers inside the existing inspection region is not a
        // spatial conflict. Preserve the established compatibility gate and refine
        // its geometry, without looking elsewhere or accepting a numeric dispute.
        if (state?.confirmed && reliable(compatibility) && compatibility.digitBox && contains(region, old)
            && same && compatibility.candidate === read.candidate) {
            this.anchorCompatibility(id, compatibility, box, t);
            return compatible();
        }
        if (state && !contains(region, current))
            return uncertain('number-region-conflict');
        const baseline = (current.y + current.height - box[2]) / box[3], height = current.height / box[3];
        if (state && (Math.abs(state.baseline - baseline) > .12 || Math.abs(state.height - height) > .12))
            return uncertain('number-region-conflict');
        if (!state) {
            state = { relative: relative(this.envelope(read), box), size: box[3], baseline, height, first: t, last: t, lastVote: t, votes: 0, fingerprints: new Set(), confirmed: false };
            this.regions.set(id, state);
        }
        const actualRegion = project(state.relative, box), hash = signature(rgb, actualRegion);
        if (t > state.last || state.votes === 0) {
            if (!state.fingerprints.has(hash)) {
                state.votes++;
                state.lastVote = t;
                state.fingerprints.add(hash);
                if (state.fingerprints.size > 32)
                    state.fingerprints.delete(state.fingerprints.values().next().value);
            }
            state.last = t;
        }
        if (state.votes >= 3 && state.lastVote - state.first >= 1)
            state.confirmed = true;
        this.diagnostic(id, result, state);
        if (!state.confirmed)
            return { ...uncertain('number-search-pending', read), digitRegion: actualRegion, regionState: 'confirming' };
        return { ...read, value: read.candidate, progress: compatibility.progress, numberBox: compatibility.numberBox, digitRegion: actualRegion, regionState: 'confirmed', visibility: 'visible', visibilityReason: 'digit-evidence' };
    }
    dispose() { this.reset(); }
}
