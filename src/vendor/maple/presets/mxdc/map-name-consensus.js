// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
export const MAP_NAME_CONSENSUS_WINDOW_MS = 5_000;
export const MAP_NAME_SAMPLE_GAP_MS = 5_000;
export const MAP_NAME_MINIMUM_CONFIDENCE = .9;
/** Two agreeing source frames out of three, with a deadline that retries cannot extend. */
export class MapNameConsensus {
    variantCount;
    windowMs = MAP_NAME_CONSENSUS_WINDOW_MS;
    trustedName = null;
    winner = null;
    lastObservedAt = -Infinity;
    batch = null;
    latestClock = -Infinity;
    attempt = null;
    diagnostic = { state: 'recognizing', confirmedSamples: 0, targetSamples: 2 };
    constructor(variantCount = 2) {
        this.variantCount = variantCount;
    }
    setSamplingCadence(intervalMs, _metricCount) {
        const windowMs = Math.max(MAP_NAME_CONSENSUS_WINDOW_MS, 3 * (Number.isFinite(intervalMs) ? Math.max(0, intervalMs) : 0));
        if (windowMs === this.windowMs)
            return;
        this.windowMs = windowMs;
        if (this.batch)
            this.expireBatch('cadence-changed');
    }
    get value() { return this.trustedName; }
    get winnerVariantIndex() { return this.winner; }
    /** A captured frame can finish after the preview clock passes its batch deadline. */
    beginAttempt(capturedAt, maximumDurationMs) {
        this.expire(capturedAt);
        const token = Symbol('map-ocr');
        this.attempt = { token, capturedAt, batch: this.batch, deadline: Date.now() + maximumDurationMs };
        return token;
    }
    isAttemptCurrent(token) {
        return this.attempt?.token === token && Date.now() < this.attempt.deadline;
    }
    endAttempt(token) {
        if (this.attempt?.token !== token)
            return;
        this.attempt = null;
        this.expire(this.latestClock);
    }
    snapshot(capturedAt) {
        this.expire(capturedAt);
        return { ...this.diagnostic, sampleGapMs: this.windowMs, windowMs: this.windowMs,
            ...(this.batch ? { expiresAt: this.batch.startedAt + this.windowMs } : {}) };
    }
    needsRetry(capturedAt) {
        this.expire(capturedAt);
        return this.batch !== null;
    }
    isConfirmationPending(capturedAt) {
        return this.needsRetry(capturedAt) || this.diagnostic.state === 'recognizing';
    }
    /** Called for a new text image, not for each OCR attempt or enhancement. */
    imageChanged(capturedAt) {
        this.expire(capturedAt);
        if (this.batch || capturedAt <= this.lastObservedAt)
            return;
        this.batch = { startedAt: capturedAt, samples: [], hasCandidate: false };
        this.diagnostic = { state: 'confirming', confirmedSamples: 0, targetSamples: 2,
            pendingSince: capturedAt, mode: 'independent-frames', reason: 'collecting' };
    }
    nextVariantIndex(capturedAt, cursor) {
        this.expire(capturedAt);
        const valid = this.batch?.samples.filter(sample => sample.value !== null).at(-1);
        if (valid)
            return valid.variantIndex;
        return !this.batch && this.diagnostic.state === 'ready' && this.winner !== null
            ? this.winner : cursor % this.variantCount;
    }
    // Enhancements of one image never cast another vote. Retry on the next capture.
    nextUnusedVariantIndex(_capturedAt, _cursor) { return null; }
    observe(input, minimumConfidence, attempt) {
        if (attempt !== undefined && !this.isAttemptCurrent(attempt))
            return this.result(null);
        if (input.capturedAt <= this.lastObservedAt || this.batch && input.capturedAt < this.batch.startedAt)
            return this.result(null);
        this.expire(input.capturedAt);
        this.lastObservedAt = input.capturedAt;
        const valid = input.value !== null && input.confidence >= Math.max(MAP_NAME_MINIMUM_CONFIDENCE, minimumConfidence)
            && input.suffix?.state !== 'ambiguous' && input.suffix?.state !== 'clipped';
        const sample = { ...input, value: valid ? input.value : null };
        if (valid && sample.value === this.trustedName && !this.batch && this.diagnostic.state === 'ready')
            return this.adopt(sample);
        // A timeout stays visible while unchanged, unusable pixels are probed slowly.
        if (!valid && !this.batch && this.diagnostic.state === 'uncertain') {
            this.diagnostic = { ...this.diagnostic, ...(input.suffix ? { suffix: input.suffix } : {}) };
            return this.result(null);
        }
        this.batch ??= { startedAt: input.capturedAt, samples: [], hasCandidate: false };
        // Blank/loading pixels have a bounded probing window of their own. The
        // first qualifying candidate starts its full confirmation window; later
        // failures or conflicting names can never move that deadline.
        if (valid && !this.batch.hasCandidate) {
            this.batch = { startedAt: input.capturedAt, samples: [], hasCandidate: true };
        }
        const batch = this.batch;
        const previous = batch.samples.filter(entry => entry.value !== null).at(-1);
        const conflict = valid && previous && previous.value !== sample.value || input.suffix?.reason === 'conflict';
        if (conflict)
            batch.samples.length = 0;
        batch.samples.push(sample);
        if (batch.samples.length > 3)
            batch.samples.shift();
        const candidate = valid ? sample : batch.samples.filter(entry => entry.value !== null).at(-1);
        const count = candidate ? batch.samples.filter(entry => entry.value === candidate.value).length : 0;
        if (valid && count >= 2)
            return this.adopt(sample);
        this.diagnostic = { state: 'confirming', mode: 'independent-frames', pendingSince: batch.startedAt,
            confirmedSamples: count, targetSamples: 2,
            ...(candidate?.value ? { candidateValue: candidate.value } : {}),
            ...(input.suffix ? { suffix: input.suffix } : {}),
            reason: input.suffix?.state === 'clipped' ? 'suffix-clipped' : conflict ? 'conflict'
                : input.suffix?.state === 'ambiguous' ? 'suffix-ambiguous' : 'collecting' };
        return this.result(null, valid);
    }
    beginSession() {
        this.attempt = null;
        this.batch = null;
        this.diagnostic = { state: this.trustedName ? 'ready' : 'recognizing', confirmedSamples: 0, targetSamples: 2,
            mode: 'independent-frames' };
    }
    reset() {
        this.trustedName = null;
        this.winner = null;
        this.lastObservedAt = -Infinity;
        this.latestClock = -Infinity;
        this.beginSession();
    }
    expire(capturedAt) {
        this.latestClock = Math.max(this.latestClock, capturedAt);
        if (!this.batch || capturedAt - this.batch.startedAt < this.windowMs)
            return;
        const attempt = this.attempt;
        // Only a new source captured inside this exact batch may defer expiry. The
        // existing OCR task watchdog bounds the deferral; later captures never do.
        if (attempt && attempt.batch === this.batch && this.isAttemptCurrent(attempt.token)
            && attempt.capturedAt > this.lastObservedAt && attempt.capturedAt >= this.batch.startedAt
            && attempt.capturedAt < this.batch.startedAt + this.windowMs)
            return;
        this.expireBatch('window-limit');
    }
    expireBatch(expirationReason) {
        this.attempt = null;
        this.batch = null;
        const { pendingSince: _, ...diagnostic } = this.diagnostic;
        this.diagnostic = { ...diagnostic, state: 'uncertain', reason: 'expired', expirationReason, confirmedSamples: 0 };
    }
    adopt(sample) {
        if (sample.value === null)
            return this.result(null);
        this.trustedName = sample.value;
        this.winner = sample.variantIndex;
        this.batch = null;
        this.diagnostic = { state: 'ready', candidateValue: sample.value, confirmedSamples: 2, targetSamples: 2,
            mode: 'independent-frames', ...(sample.suffix ? { suffix: sample.suffix } : {}) };
        return this.result({ ...sample, value: sample.value });
    }
    result(accepted, needsIndependentFrame = false) {
        return { accepted, needsIndependentFrame, diagnostic: { ...this.diagnostic } };
    }
}
