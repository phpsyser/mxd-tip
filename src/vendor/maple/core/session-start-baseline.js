// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { exactSessionExpPoint } from './session-exp-counter.js';
import { isGcwEstimate } from './gcw-exp-estimator.js';
import { expRequirementRange, intersectExpRequirementRanges, representativeExpRequirement, } from './exp-requirement-estimator.js';
/** Request-scoped confirmation; candidates never enter the accounting ledger. */
export class SessionStartExpConsensus {
    requestedAt;
    minimumConfidence;
    allowUnknownLevel;
    samples = [];
    failureReason;
    constructor(requestedAt, minimumConfidence, initialCandidate, allowUnknownLevel = false) {
        this.requestedAt = requestedAt;
        this.minimumConfidence = minimumConfidence;
        this.allowUnknownLevel = allowUnknownLevel;
        if (initialCandidate && this.validCandidate(initialCandidate, true)) {
            if (expRequirementRange(initialCandidate.value, initialCandidate.percentagePrecision) === undefined) {
                this.failureReason = 'invalid-exp-range';
            }
            else {
                this.samples = [initialCandidate];
            }
        }
    }
    observe(candidate) {
        if (!candidate || !this.validCandidate(candidate, false))
            return this.result('ignored');
        const previous = this.samples.at(-1);
        if (previous && candidate.sourceAt <= previous.sourceAt)
            return this.result('ignored');
        if (expRequirementRange(candidate.value, candidate.percentagePrecision) === undefined) {
            this.failureReason = 'invalid-exp-range';
            return this.result('ignored');
        }
        this.failureReason = undefined;
        if (!previous || previous.value.sourceId !== candidate.value.sourceId
            || previous.level !== candidate.level && !(this.allowUnknownLevel && (previous.level === null || candidate.level === null))) {
            this.samples = [candidate];
            if (previous)
                this.failureReason = 'incompatible-exp-samples';
            return this.result('pending');
        }
        if (candidate.value.absolute < previous.value.absolute) {
            this.samples = [candidate];
            this.failureReason = 'incompatible-exp-samples';
            return this.result('pending');
        }
        const range = intersectCandidateRequirementRanges(previous, candidate);
        if (range === undefined) {
            this.samples = [candidate];
            this.failureReason = 'incompatible-exp-samples';
            return this.result('pending');
        }
        const requiredExp = range === null || range.maximum === Number.MAX_SAFE_INTEGER
            ? null
            : representativeExpRequirement(range, candidate.value.absolute, candidate.value.ratio > 0 ? candidate.value.absolute / candidate.value.ratio : null);
        const confirmed = {
            level: candidate.level,
            value: {
                ...candidate.value,
                absolute: candidate.value.absolute,
                ratio: candidate.value.ratio,
                requiredExp,
                requiredExpApproximate: requiredExp !== null,
                requiredExpRange: range,
                percentagePrecision: candidate.value.percentagePrecision ?? candidate.percentagePrecision,
            },
            confidence: Math.min(previous.confidence, candidate.confidence),
            sourceAt: candidate.sourceAt,
            levelSourceAt: candidate.levelSourceAt,
            sampleCount: 2,
            recognitionPath: candidate.recognitionPath,
        };
        this.samples = [previous, candidate];
        return { status: 'ready', sampleCount: 2, confirmed };
    }
    get sampleCount() {
        return Math.min(2, this.samples.length);
    }
    get confirmationFailureReason() {
        return this.failureReason;
    }
    validCandidate(candidate, allowBeforeRequest) {
        return (allowBeforeRequest || candidate.sourceAt >= this.requestedAt)
            && candidate.deliveredAt >= candidate.sourceAt
            && candidate.confidence >= this.minimumConfidence
            && (this.allowUnknownLevel && candidate.level === null || candidate.level !== null
                && Number.isInteger(candidate.level) && candidate.level >= 1 && candidate.level <= 200)
            && (!this.allowUnknownLevel || candidate.barConsistency !== 'conflict')
            && Number.isSafeInteger(candidate.value.absolute)
            && candidate.value.absolute >= 0
            && Number.isFinite(candidate.value.ratio)
            && candidate.value.ratio >= 0
            && candidate.value.ratio <= 1
            && Number.isInteger(candidate.percentagePrecision)
            && candidate.percentagePrecision >= 0
            && candidate.percentagePrecision <= 4;
    }
    result(status) {
        return {
            status,
            sampleCount: this.sampleCount,
            confirmed: null,
            ...(this.failureReason ? { confirmationFailureReason: this.failureReason } : {}),
        };
    }
}
function intersectCandidateRequirementRanges(first, second) {
    const left = expRequirementRange(first.value, first.percentagePrecision);
    const right = expRequirementRange(second.value, second.percentagePrecision);
    if (left === undefined || right === undefined)
        return undefined;
    if (left === null && right === null)
        return null;
    if (left === null)
        return right;
    if (right === null)
        return left;
    return intersectExpRequirementRanges([left, right]);
}
export function evaluateSessionStartBaseline(state, observation, options) {
    if (options.observationGeneration !== options.captureGeneration) {
        return unavailable('capture-unavailable');
    }
    if (!state || !observation)
        return unavailable('stale');
    const levelSourceAt = observation.level.capturedAt;
    if (observation.level.availability === 'unavailable'
        || observation.level.value === null
        || !observation.accepted.level
        || state.level === null
        || state.level !== observation.level.value
        || state.observedAt?.level !== levelSourceAt) {
        return unavailable('level-unconfirmed', levelSourceAt);
    }
    if (!isFreshSource(levelSourceAt, options))
        return unavailable('stale', levelSourceAt);
    const sourceAt = observation.exp.capturedAt;
    const exp = observation.exp.value;
    const expDiagnostic = observation.diagnostics.metrics?.exp?.status;
    if (observation.exp.availability === 'unavailable' || !exp) {
        return unavailable(expDiagnostic === 'confirming' ? 'exp-confirming' : 'exp-incomplete', sourceAt);
    }
    if ((exp.absolute === null && !exp.percentageOnly) || exp.ratio === null) {
        return unavailable(expDiagnostic === 'confirming' ? 'exp-confirming' : 'exp-incomplete', sourceAt);
    }
    if (!isFreshSource(sourceAt, options)) {
        return unavailable('stale', sourceAt);
    }
    const estimatedReady = (isGcwEstimate(exp) || exp.percentageOnly === true && exp.absolute === null && exp.ratio !== null) && observation.expEstimatedAdmission?.status === 'accepted'
        && observation.expEstimatedEvidence?.sourceAt === sourceAt;
    if (exp.estimated && !estimatedReady)
        return unavailable('exp-incomplete', sourceAt);
    const candidateState = { ...state, level: observation.level.value, exp };
    if (!estimatedReady && !exactSessionExpPoint(candidateState))
        return unavailable('exp-conflict', sourceAt);
    if (!observation.accepted.exp) {
        return unavailable('exp-confirming', sourceAt);
    }
    if (state.observedAt?.exp !== sourceAt
        || state.exp.absolute !== exp.absolute
        || state.exp.ratio !== exp.ratio) {
        return unavailable('exp-confirming', sourceAt);
    }
    if (!estimatedReady && !exactSessionExpPoint(state)) {
        return unavailable(state.exp.estimated ? 'exp-incomplete' : 'exp-conflict', sourceAt);
    }
    const mesosFresh = observation.accepted.mesos
        && observation.mesos.value !== null
        && state.mesos === observation.mesos.value
        && state.observedAt?.mesos === observation.mesos.capturedAt
        && options.now >= observation.mesos.capturedAt
        && options.now - observation.mesos.capturedAt <= options.mesosMaximumAgeMs;
    return {
        status: 'ready',
        sourceAt,
        baseline: {
            ...state,
            mesos: mesosFresh ? state.mesos : null,
            observedAt: {
                ...state.observedAt,
                mesos: mesosFresh ? observation.mesos.capturedAt : null,
            },
        },
    };
}
function isFreshSource(sourceAt, options) {
    return Number.isFinite(sourceAt)
        && options.now >= sourceAt
        && (options.minimumCapturedAt === undefined || sourceAt >= options.minimumCapturedAt)
        && (options.maximumAgeMs === null || options.now - sourceAt <= options.maximumAgeMs);
}
function unavailable(status, sourceAt = null) {
    return { status, baseline: null, sourceAt };
}
