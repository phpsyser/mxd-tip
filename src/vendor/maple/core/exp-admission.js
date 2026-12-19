// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { ExpRoundingProbe, expRequirementRange, intersectExpRequirementRanges, representativeExpRequirement } from './exp-requirement-estimator.js';
import { EXP_TRANSITION_REVIEW_MS, freshLevel, lossMatchesLevel, sameExpDigits } from './exp-transition.js';
const REFERENCE_WINDOW_MS = 120_000;
function growthLimit(reference, seconds) {
    return Math.max(reference.delta * 8, reference.rate * seconds * 8);
}
/** Changing the capture must not carry a learned denominator into a different game. */
export function withoutLearnedRounding(checkpoint) {
    if (!checkpoint?.learnedFloor)
        return checkpoint;
    return { ...checkpoint, learnedFloor: undefined, anchor: null, ranges: [], intervals: [], reference: null,
        referenceLearning: undefined, epoch: checkpoint.epoch + 1, epochStartTotal: checkpoint.total,
        epochStartAt: checkpoint.anchor?.sourceAt ?? checkpoint.epochStartAt };
}
/** Admission controls both endpoint adoption and earnings; repeated OCR never authorizes a rejected gap. */
export class ExpAdmissionFilter {
    detectRounding;
    constructor(detectRounding = false) {
        this.detectRounding = detectRounding;
    }
    learnedFloor = false;
    probe;
    verifiedAnchorAt;
    anchor = null;
    ranges = new Map();
    decisions = new Map();
    sources = new Map();
    latestSourceAt = -Infinity;
    pending = null;
    intervals = [];
    reference = null;
    lastGrowth = null;
    referenceLearning;
    recovering = false;
    total = 0;
    epoch = 0;
    epochStartTotal = 0;
    epochStartAt = 0;
    rejectedGap = null;
    levelEvidence = null;
    recentLoss = null;
    rejectedBaseline = null;
    reset(state = null) {
        this.learnedFloor = false;
        this.anchor = state?.level !== null && state?.level !== undefined && state.exp.absolute !== null
            && state.exp.ratio !== null && !state.exp.estimated && expRequirementRange(state.exp, state.exp.percentagePrecision) !== undefined
            ? { level: state.level, value: state.exp, confidence: state.confidence.exp, sourceAt: state.observedAt?.exp ?? state.capturedAt,
                levelSourceAt: state.observedAt?.level ?? state.capturedAt,
                deliveredAt: state.capturedAt, percentagePrecision: state.exp.percentagePrecision, confirmation: 'consensus' }
            : null;
        this.ranges.clear();
        if (this.anchor) {
            const range = state.exp.requiredExpRange ?? expRequirementRange(state.exp, state.exp.percentagePrecision);
            if (range)
                this.ranges.set(this.anchor.level, range);
        }
        this.intervals = [];
        this.reference = null;
        this.referenceLearning = undefined;
        this.total = 0;
        this.epoch = 0;
        this.epochStartTotal = 0;
        this.epochStartAt = this.anchor?.sourceAt ?? 0;
        this.rejectedGap = null;
        this.breakContinuity();
        this.recovering = false;
    }
    checkpoint() {
        return { anchor: this.anchor, ranges: [...this.ranges], intervals: [...this.intervals],
            ...(this.learnedFloor ? { learnedFloor: true } : {}),
            reference: this.reference, total: this.total, epoch: this.epoch,
            ...(this.referenceLearning ? { referenceLearning: { ...this.referenceLearning } } : {}),
            epochStartTotal: this.epochStartTotal, epochStartAt: this.epochStartAt, rejectedGap: this.rejectedGap };
    }
    restore(checkpoint) {
        this.learnedFloor = this.detectRounding && checkpoint.learnedFloor === true;
        this.anchor = checkpoint.anchor;
        this.ranges = new Map(checkpoint.ranges);
        this.intervals = [...checkpoint.intervals];
        this.reference = checkpoint.reference;
        this.referenceLearning = checkpoint.referenceLearning ? { ...checkpoint.referenceLearning } : undefined;
        this.total = checkpoint.total;
        this.epoch = checkpoint.epoch;
        this.epochStartTotal = checkpoint.epochStartTotal;
        this.epochStartAt = checkpoint.epochStartAt;
        this.rejectedGap = checkpoint.rejectedGap;
        this.breakContinuity();
    }
    breakContinuity() {
        this.probe = undefined;
        this.verifiedAnchorAt = this.anchor?.sourceAt;
        this.lastGrowth = null;
        if (this.referenceLearning)
            this.referenceLearning.lastSourceAt = null;
        this.pending = null;
        this.decisions.clear();
        this.sources.clear();
        this.latestSourceAt = this.anchor?.sourceAt ?? -Infinity;
        this.recovering = this.anchor !== null;
        this.levelEvidence = null;
        this.recentLoss = null;
        this.rejectedBaseline = null;
    }
    resetSource() {
        if (this.learnedFloor)
            this.restore(withoutLearnedRounding(this.checkpoint()));
        else
            this.breakContinuity();
    }
    observeLevel(level, sourceAt, deliveredAt) {
        if (!Number.isInteger(level) || level < 1 || level > 200 || !Number.isFinite(sourceAt)
            || sourceAt > deliveredAt || sourceAt <= (this.levelEvidence?.sourceAt ?? -Infinity))
            return;
        this.levelEvidence = { level, sourceAt };
    }
    /** Revisit only an uncommitted endpoint; a level refresh is not another EXP sample. */
    resolvePending(deliveredAt, minimumConfidence = .62) {
        const pending = this.pending;
        const level = this.levelEvidence;
        if (!pending || !level || !this.anchor || deliveredAt - pending.first.sourceAt > EXP_TRANSITION_REVIEW_MS
            || level.sourceAt < pending.first.sourceAt
            || pending.last.value.absolute >= this.anchor.value.absolute && pending.reason !== 'requirement-conflict')
            return null;
        if (level.level !== pending.last.level && level.level !== this.anchor.level + 1)
            return null;
        const evidence = { ...pending.last, level: level.level, levelSourceAt: level.sourceAt, deliveredAt };
        const admission = this.observe(evidence, minimumConfidence);
        return admission.status === 'accepted' ? { evidence: { ...evidence, value: admission.value }, admission } : null;
    }
    isPending() { return this.pending !== null || this.recovering; }
    withRounding(sample) {
        if (!this.learnedFloor || !this.anchor || this.anchor.value.sourceId !== sample.value.sourceId
            || sample.value.estimated || sample.value.percentageOnly || sample.value.percentageRounding
            || sample.sourceAt < this.anchor.sourceAt)
            return sample;
        return { ...sample, value: { ...sample.value, percentageRounding: 'floor' } };
    }
    permitsEstimate(level, ratio, sourceAt) {
        if (!this.anchor || level === null || ratio === null || this.isPending())
            return false;
        const range = this.ranges.get(level);
        if (!range)
            return false;
        if (range.maximum === Number.MAX_SAFE_INTEGER)
            return false;
        const required = representativeExpRequirement(range);
        const sample = { level, sourceAt, deliveredAt: sourceAt, confidence: 1, confirmation: 'source-frame',
            value: { absolute: Math.round(required * ratio), ratio, requiredExp: required } };
        if (level === this.anchor.level && ratio < this.anchor.value.ratio - .0005)
            return false;
        const delta = this.difference(this.anchor, sample);
        return delta !== null && delta <= this.threshold(this.anchor, sample);
    }
    observe(sample, minimumConfidence = .62, verified = true) {
        const decision = this.observeSample(this.withRounding(sample), minimumConfidence, verified);
        return { ...decision, displayStatus: decision.status };
    }
    observeSample(sample, minimumConfidence, verified) {
        const range = expRequirementRange(sample.value, sample.percentagePrecision);
        const invalidReason = !Number.isFinite(sample.confidence) || sample.confidence < minimumConfidence ? 'invalid-confidence'
            : sample.level === null ? 'missing-level'
                : !Number.isInteger(sample.level) || sample.level < 1 || sample.level > 200 ? 'invalid-level'
                    : sample.value.estimated ? 'estimated-value'
                        : range === undefined ? 'invalid-exp-range'
                            : !Number.isFinite(sample.sourceAt) || !Number.isFinite(sample.deliveredAt) || sample.sourceAt > sample.deliveredAt ? 'invalid-timestamp' : undefined;
        if (invalidReason || sample.level === null || range === undefined) {
            return { status: 'rejected', reason: 'invalid', invalidReason, samples: 0, creditedDelta: 0 };
        }
        if (sample.levelSourceAt != null)
            this.observeLevel(sample.level, sample.levelSourceAt, sample.deliveredAt);
        if (this.anchor && sample.level === this.anchor.level + 1 && sample.levelSourceAt != null
            && sample.sourceAt < sample.levelSourceAt && sample.value.absolute >= this.anchor.value.absolute
            && sample.value.absolute > 0 && sample.value.ratio > 0
            && lossMatchesLevel(this.anchor.value, { ...sample.value, percentagePrecision: sample.value.percentagePrecision ?? sample.percentagePrecision })) {
            sample = { ...sample, level: this.anchor.level, levelSourceAt: this.anchor.levelSourceAt };
        }
        if (this.recentLoss && sample.deliveredAt - this.recentLoss.first.sourceAt > EXP_TRANSITION_REVIEW_MS)
            this.recentLoss = null;
        if (this.recentLoss && this.anchor && sample.sourceAt > this.anchor.sourceAt
            && (sample.value.sourceId !== this.recentLoss.before.value.sourceId
                || sample.value.absolute < this.anchor.value.absolute
                || sample.level === this.recentLoss.before.level && sample.value.absolute >= this.recentLoss.before.value.absolute)) {
            this.recentLoss = null;
        }
        const cached = this.decisions.get(sample.sourceAt);
        const source = this.sources.get(sample.sourceAt);
        if (cached && source) {
            if (!sameExpDigits(source, sample))
                return { status: 'rejected', reason: 'stale', samples: 0, creditedDelta: 0 };
            const canComplete = cached.status === 'pending' && this.pending?.last.sourceAt === sample.sourceAt
                && freshLevel(this.levelEvidence, sample.level, this.pending.first.sourceAt)
                && sample.deliveredAt - this.pending.first.sourceAt <= EXP_TRANSITION_REVIEW_MS
                && (sample.level === source.level || this.anchor !== null && sample.level === this.anchor.level + 1);
            const canCorrect = this.canCorrectLoss(sample);
            if (!canComplete && !canCorrect)
                return source.level === sample.level
                    ? cached : { status: 'rejected', reason: 'stale', samples: 0, creditedDelta: 0 };
            const decision = canCorrect ? this.correctLoss(sample, range) : this.decide(sample, range, true);
            this.decisions.set(sample.sourceAt, decision);
            this.sources.set(sample.sourceAt, sample);
            return decision;
        }
        if (sample.sourceAt <= this.latestSourceAt)
            return { status: 'rejected', reason: 'stale', samples: 0, creditedDelta: 0 };
        if (sample.sourceAt - this.latestSourceAt > 120_000 && this.anchor)
            this.breakContinuity();
        this.latestSourceAt = sample.sourceAt;
        const learning = this.referenceLearning;
        const decision = this.canCorrectLoss(sample) ? this.correctLoss(sample, range) : this.decide(sample, range, false, verified);
        if (decision.status === 'accepted')
            this.verifiedAnchorAt = verified ? sample.sourceAt : undefined;
        if (decision.roundingSwitch)
            sample = { ...sample, value: { ...sample.value, percentageRounding: 'floor' } };
        if (learning && learning === this.referenceLearning) {
            const valid = decision.status === 'accepted' || decision.status === 'pending' && decision.reason === 'recovery';
            const elapsed = learning.lastSourceAt === null ? 0 : sample.sourceAt - learning.lastSourceAt;
            if (valid && elapsed > 0 && elapsed <= 15_000)
                learning.remainingMs = Math.max(0, learning.remainingMs - elapsed);
            learning.lastSourceAt = valid ? sample.sourceAt : null;
            if (learning.remainingMs === 0 && decision.status === 'accepted')
                this.referenceLearning = undefined;
        }
        this.decisions.set(sample.sourceAt, decision);
        this.sources.set(sample.sourceAt, sample);
        for (const at of this.decisions.keys()) {
            if (at < sample.sourceAt - 180_000 || this.decisions.size > 512) {
                this.decisions.delete(at);
                this.sources.delete(at);
            }
        }
        return decision;
    }
    observeRounding(anchor, sample, range, compatible) {
        if (sample.level !== anchor.level || sample.value.sourceId !== anchor.value.sourceId
            || sample.value.percentageRounding || anchor.value.percentageRounding || sample.value.percentageOnly
            || sample.value.ratio < anchor.value.ratio || this.levelEvidence?.level !== sample.level
            || sample.levelSourceAt == null || Math.abs(sample.sourceAt - sample.levelSourceAt) > 15_000
            || sample.deliveredAt - sample.sourceAt > 15_000)
            return;
        if (!this.probe) {
            this.probe = new ExpRoundingProbe();
            const initial = expRequirementRange(anchor.value, anchor.percentagePrecision);
            if (initial && this.verifiedAnchorAt === anchor.sourceAt && anchor.levelSourceAt != null
                && Math.abs(anchor.sourceAt - anchor.levelSourceAt) <= 15_000) {
                this.probe.observe(anchor.value, anchor.percentagePrecision ?? 2, initial, true);
            }
        }
        return this.probe.observe(sample.value, sample.percentagePrecision ?? 2, range, compatible);
    }
    decide(sample, range, refresh = false, verified = false) {
        const anchor = this.anchor;
        const rejected = this.rejectedBaseline;
        if (rejected && sample.deliveredAt - rejected.at > EXP_TRANSITION_REVIEW_MS)
            this.rejectedBaseline = null;
        else if (rejected && anchor && sample.level === rejected.before.level
            && (sample.level !== anchor.level || sample.value.absolute < anchor.value.absolute)
            && lossMatchesLevel(rejected.before.value, { ...sample.value, percentagePrecision: sample.value.percentagePrecision ?? sample.percentagePrecision })) {
            const delta = this.difference(rejected.before, sample);
            if (delta !== null && delta >= 0 && delta <= this.threshold(rejected.before, sample)) {
                const credit = Math.max(0, rejected.total + delta - this.total);
                this.epoch += 1;
                this.epochStartAt = sample.sourceAt;
                this.epochStartTotal = this.total;
                this.pending = null;
                this.rejectedBaseline = null;
                return { ...this.accept(sample, range, credit, 'rebaseline', 0, false),
                    change: { id: String(sample.sourceAt), revision: 1, fromSourceAt: sample.sourceAt, status: 'discarded', kind: 'correction' } };
            }
        }
        const known = this.ranges.get(sample.level);
        let merged = known && range ? intersectExpRequirementRanges([known, range]) : range ?? known ?? null;
        if (!anchor)
            return this.accept(sample, range, 0, 'baseline', 0);
        const delta = this.difference(anchor, sample);
        // An observed flat run can outlive the rolling reference. Use its original
        // pace only for the first same-level gain, never for a gap in observations.
        const plateau = this.lastGrowth && anchor.sourceAt - this.lastGrowth.at >= REFERENCE_WINDOW_MS
            && sample.level === anchor.level && sample.value.sourceId === anchor.value.sourceId && delta !== null && delta > 0
            ? this.lastGrowth : null;
        let threshold = this.thresholdDetails(anchor, sample);
        if (plateau) {
            const value = growthLimit(plateau.reference, (sample.sourceAt - anchor.sourceAt) / 1000);
            if (value <= threshold.value)
                threshold = { value, reference: plateau.reference, required: null };
        }
        const limit = this.rejectedGap?.level === sample.level
            ? Math.min(threshold.value, this.rejectedGap.threshold) : threshold.value;
        // Only a normal same-level gain may establish the alternate convention.
        // Keep the original anchor and growth limit for the switching frame.
        const floor = this.detectRounding && !this.learnedFloor && verified && range && known
            && !this.rejectedGap && !this.recentLoss && delta !== null && delta > 0 && delta <= limit
            ? this.observeRounding(anchor, sample, range, merged != null) : undefined;
        if (floor) {
            this.learnedFloor = true;
            this.probe = undefined;
            sample = { ...sample, value: { ...sample.value, percentageRounding: 'floor' } };
            merged = floor;
            // A pause or a rebaseline still requires its own recovery votes.
            // Do not merge any pending ranges calculated under the old rule.
            if (this.recovering || this.referenceLearning) {
                this.pending = null;
                this.ranges.set(sample.level, floor);
                range = floor;
            }
        }
        // Impossible same-level requirements must not freeze the gain threshold
        // either: normal growth during a long OCR outage still uses elapsed time.
        if (merged !== undefined && delta !== null && delta > limit)
            this.rejectedGap = { level: sample.level, threshold: limit };
        let reason;
        if (known && range && !merged)
            reason = 'requirement-conflict';
        else if (sample.level !== anchor.level && delta === null)
            reason = 'level-correction';
        else if (delta !== null && delta < 0)
            reason = 'decrease';
        else if (delta === null || delta > limit)
            reason = 'large-gain';
        else if (this.recovering || this.referenceLearning && delta > 0 && sample.level === anchor.level)
            reason = 'recovery';
        if (!reason) {
            const pending = this.pending;
            this.pending = null;
            const result = this.accept(sample, merged ?? null, delta, sample.level === anchor.level ? 'continuous' : 'level-up', limit);
            const accepted = floor ? { ...result, roundingSwitch: 'floor-only-consensus' } : result;
            return pending ? { ...accepted, ...(pending.gainReview?.plateauMs ? { gainReview: pending.gainReview } : {}),
                change: { id: String(pending.first.sourceAt), revision: 1,
                    fromSourceAt: pending.first.sourceAt, status: sample.level === anchor.level ? 'discarded' : 'confirmed',
                    kind: sample.level === anchor.level ? 'correction' : 'level-up' } } : accepted;
        }
        const previous = this.pending;
        const intersection = previous?.range && range ? intersectExpRequirementRanges([previous.range, range]) : range ?? previous?.range ?? null;
        const step = previous ? sample.value.absolute - previous.last.value.absolute : 0;
        // A new rate must be confirmable without allowing an unrelated third-frame spike.
        const stepLimit = previous ? reason === 'large-gain' || reason === 'recovery' && this.referenceLearning
            ? Math.min(this.thresholdDetails({ ...anchor, sourceAt: previous.last.sourceAt }, sample, true).value, Math.max(0, this.difference(anchor, previous.first) ?? 0) * 8)
            : this.threshold({ ...anchor, sourceAt: previous.last.sourceAt }, sample) : limit;
        const compatible = previous && previous.reason === reason && previous.last.level === sample.level
            && sample.sourceAt > previous.last.sourceAt && sample.sourceAt - previous.last.sourceAt <= 120_000
            && step >= 0 && step <= stepLimit && intersection !== undefined;
        const pending = refresh && previous && previous.last.level === sample.level ? { ...previous, last: sample } : compatible
            ? { ...previous, last: sample, range: intersection ?? null, count: previous.count + 1, credit: previous.credit + step }
            : { first: sample, last: sample, range, reason, count: 1, credit: 0,
                threshold: reason === 'large-gain' && previous?.reason === reason && previous.last.level === sample.level ? previous.threshold : limit };
        if (reason === 'large-gain') {
            const numbers = (point) => ({ level: point.level, absolute: point.value.absolute,
                ratio: point.value.ratio, percentagePrecision: point.value.percentagePrecision ?? point.percentagePrecision ?? 2,
                ...(point.value.percentageRounding ? { percentageRounding: point.value.percentageRounding } : {}), sourceAt: point.sourceAt });
            pending.gainReview ??= previous?.reason === reason ? previous.gainReview : undefined;
            pending.gainReview ??= { anchor: numbers(anchor), candidate: numbers(sample),
                ...(plateau ? { plateauMs: anchor.sourceAt - plateau.at } : {}),
                sourceIntervalMs: sample.sourceAt - anchor.sourceAt, delta, threshold: limit,
                calculatedThreshold: threshold.value, reference: threshold.reference, requiredExp: threshold.required };
        }
        this.pending = pending;
        const decrease = sample.level === anchor.level && sample.value.absolute < anchor.value.absolute;
        const confirmedLoss = decrease && pending.count >= 3
            && freshLevel(this.levelEvidence, sample.level, pending.first.sourceAt)
            && lossMatchesLevel(anchor.value, { ...sample.value, percentagePrecision: sample.value.percentagePrecision ?? sample.percentagePrecision })
            && reason !== 'requirement-conflict';
        const needsFreshLevel = (decrease || reason === 'requirement-conflict' || reason === 'level-correction')
            && !freshLevel(this.levelEvidence, sample.level, pending.first.sourceAt);
        // The requirement cannot change inside the same level. Repeated malformed
        // digits are not evidence for replacing the last trustworthy requirement.
        const conflictsWithCurrentLevel = reason === 'requirement-conflict' && sample.level === anchor.level;
        const requirementConflict = reason === 'requirement-conflict' && known && range ? {
            anchor: { level: anchor.level, absolute: anchor.value.absolute, ratio: anchor.value.ratio,
                ...(anchor.value.percentageRounding ? { percentageRounding: anchor.value.percentageRounding } : {}),
                percentagePrecision: anchor.value.percentageRounding === 'floor'
                    ? anchor.value.percentagePrecision ?? anchor.percentagePrecision ?? 2 : anchor.percentagePrecision ?? 2, sourceAt: anchor.sourceAt },
            candidate: { level: sample.level, absolute: sample.value.absolute, ratio: sample.value.ratio,
                ...(sample.value.percentageRounding ? { percentageRounding: sample.value.percentageRounding } : {}),
                percentagePrecision: sample.value.percentageRounding === 'floor'
                    ? sample.value.percentagePrecision ?? sample.percentagePrecision ?? 2 : sample.percentagePrecision ?? 2, sourceAt: sample.sourceAt },
            knownRange: { ...known }, candidateRange: { ...range },
        } : undefined;
        if (pending.count < 3 || decrease && !confirmedLoss || needsFreshLevel || conflictsWithCurrentLevel)
            return {
                status: 'pending', reason, samples: pending.count, creditedDelta: 0, threshold: pending.threshold,
                ...(floor ? { roundingSwitch: 'floor-only-consensus' } : {}),
                ...(pending.gainReview ? { gainReview: structuredClone(pending.gainReview) } : {}),
                ...(requirementConflict ? { requirementConflict } : {}),
                ...(decrease || needsFreshLevel ? { change: { id: String(pending.first.sourceAt), revision: 0,
                        fromSourceAt: pending.first.sourceAt, status: 'pending' } } : {}),
            };
        const recoveryCredit = reason === 'recovery' && delta !== null && delta >= 0 && delta <= pending.threshold;
        const transition = recoveryCredit ? sample.level === anchor.level ? 'continuous' : 'level-up' : 'rebaseline';
        const credit = recoveryCredit ? delta : pending.credit;
        if (!recoveryCredit) {
            this.epoch += 1;
            this.epochStartTotal = this.total;
            this.epochStartAt = pending.first.sourceAt;
        }
        this.pending = null;
        this.recovering = false;
        if (reason === 'large-gain' && !recoveryCredit) {
            this.intervals = [];
            this.reference = null;
            this.referenceLearning = { remainingMs: 60_000, lastSourceAt: sample.sourceAt };
        }
        const confirmedRange = reason === 'requirement-conflict' ? pending.range
            : merged && pending.range ? intersectExpRequirementRanges([merged, pending.range]) : merged ?? pending.range;
        const totalBefore = this.total;
        if ((reason === 'large-gain' || reason === 'requirement-conflict') && sample.value.absolute > anchor.value.absolute
            || reason === 'level-correction') {
            this.rejectedBaseline ??= { before: anchor, total: totalBefore, at: pending.first.sourceAt };
        }
        const result = this.accept(sample, confirmedRange, credit, transition, pending.threshold, recoveryCredit);
        const change = confirmedLoss ? { id: String(pending.first.sourceAt), revision: 1, fromSourceAt: pending.first.sourceAt,
            status: 'confirmed', kind: 'loss', loss: { before: anchor, firstAfter: pending.first } } : undefined;
        if (change)
            this.recentLoss = { before: anchor, first: pending.first, last: sample, totalBefore, change };
        return { ...result, samples: 3, reason, displayBaseline: pending.first,
            ...(pending.gainReview ? { gainReview: structuredClone(pending.gainReview) } : {}),
            ...(requirementConflict ? { requirementConflict } : {}),
            confirmedLoss, ...(change ? { change } : {}),
            ...(!recoveryCredit ? { rebaseline: pending.first } : {}) };
    }
    canCorrectLoss(sample) {
        const loss = this.recentLoss;
        if (!loss || sample.level !== loss.before.level + 1
            || !freshLevel(this.levelEvidence, sample.level, loss.first.sourceAt)
            || sample.deliveredAt - loss.first.sourceAt > EXP_TRANSITION_REVIEW_MS)
            return false;
        // A second decrease is a new event (e.g. real death followed by an actual upgrade).
        if (this.anchor && sample.value.absolute < this.anchor.value.absolute)
            return false;
        return sample.value.sourceId === loss.before.value.sourceId
            && sample.value.absolute < loss.before.value.absolute
            && (sample.sourceAt > (this.anchor?.sourceAt ?? -Infinity)
                || sample.sourceAt === this.anchor?.sourceAt && sameExpDigits(sample, this.anchor));
    }
    correctLoss(sample, range) {
        const loss = this.recentLoss;
        const delta = this.difference(loss.before, sample);
        if (delta === null)
            return { status: 'rejected', reason: 'invalid', invalidReason: 'invalid-transition', samples: 0, creditedDelta: 0 };
        const credit = Math.max(0, loss.totalBefore + delta - this.total);
        const limit = this.threshold(loss.before, sample);
        this.recentLoss = null;
        this.pending = null;
        const result = this.accept(sample, range, delta <= limit ? credit : 0, 'level-up', limit, false);
        return { ...result, change: { ...loss.change, revision: loss.change.revision + 1, kind: 'level-up' } };
    }
    accept(sample, range, credit, transition, threshold, learn = true) {
        if (transition !== 'continuous' || sample.value.sourceId !== this.anchor?.value.sourceId)
            this.probe = undefined;
        if (range)
            this.ranges.set(sample.level, range);
        const required = range && range.maximum !== Number.MAX_SAFE_INTEGER ? representativeExpRequirement(range, sample.value.absolute, sample.value.requiredExp
            ?? (sample.value.ratio ? sample.value.absolute / sample.value.ratio : null)) : null;
        const value = { ...sample.value, requiredExp: required, requiredExpApproximate: required !== null,
            requiredExpRange: range, percentagePrecision: sample.value.percentagePrecision ?? sample.percentagePrecision ?? 2 };
        let added = false;
        if (learn && this.anchor && credit > 0) {
            const seconds = (sample.sourceAt - this.anchor.sourceAt) / 1000;
            if (seconds > 0) {
                this.intervals.push({ at: sample.sourceAt, delta: credit, seconds });
                added = true;
            }
        }
        this.refreshReference(sample.sourceAt, added);
        if (transition !== 'continuous' || this.anchor?.value.sourceId !== sample.value.sourceId)
            this.lastGrowth = null;
        else if (added && this.reference)
            this.lastGrowth = { at: sample.sourceAt, reference: this.reference };
        else if (this.anchor && !sameExpDigits(this.anchor, sample))
            this.lastGrowth = null;
        this.total += credit;
        this.rejectedGap = null;
        this.anchor = { ...sample, value };
        return { status: 'accepted', samples: 1, value, level: sample.level, creditedDelta: credit, transition, threshold,
            accounting: { total: this.total, epoch: this.epoch, sourceAt: sample.sourceAt,
                epochStartTotal: this.epochStartTotal, epochStartAt: this.epochStartAt } };
    }
    threshold(anchor, sample) {
        return this.thresholdDetails(anchor, sample).value;
    }
    refreshReference(sourceAt, added = false) {
        const expired = this.intervals.length > 0 && sourceAt - this.intervals[0].at > REFERENCE_WINDOW_MS;
        if (!added && !expired && (this.intervals.length > 0 || this.reference === null))
            return;
        this.intervals = this.intervals.filter(entry => sourceAt - entry.at <= REFERENCE_WINDOW_MS).slice(-512);
        this.reference = this.intervals.length ? {
            delta: this.intervals.reduce((max, entry) => Math.max(max, entry.delta), 0),
            rate: median(this.intervals.map(entry => entry.delta / entry.seconds)),
        } : null;
    }
    thresholdDetails(anchor, sample, coldStart = false) {
        const seconds = Math.max(0, (sample.sourceAt - anchor.sourceAt) / 1000);
        this.refreshReference(sample.sourceAt);
        const reference = coldStart || this.referenceLearning ? null : this.reference;
        if (reference)
            return { value: growthLimit(reference, seconds), reference: { ...reference }, required: null };
        const currentRange = expRequirementRange(sample.value, sample.percentagePrecision);
        const required = anchor.value.requiredExp ?? this.ranges.get(anchor.level)?.minimum
            ?? (currentRange && currentRange.maximum !== Number.MAX_SAFE_INTEGER ? representativeExpRequirement(currentRange) : 0);
        return { value: Math.min(required * .05 * Math.max(seconds, 1), required * .2), reference: null, required };
    }
    difference(start, end) {
        if (end.level === start.level)
            return end.value.absolute - start.value.absolute;
        const wrapped = end.level === start.level + 1
            && (end.value.absolute < start.value.absolute || end.value.ratio < start.value.ratio - .0002);
        const required = start.value.requiredExp;
        return wrapped && required != null && required >= start.value.absolute
            ? required - start.value.absolute + end.value.absolute : null;
    }
}
function median(values) {
    values.sort((a, b) => a - b);
    const middle = Math.floor(values.length / 2);
    return values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
}
