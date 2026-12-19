// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
/** Learns seconds from visual cadence; never uses skill durations or digit colours. */
export class BuffSequenceTimer {
    intervalMs;
    history = [];
    endpoint = null;
    lastEvidence = -Infinity;
    previousEndpoint = null;
    estimatedEnd = null;
    restoredConflict = false;
    renewalPending = false;
    conflict = null;
    appearance = [];
    reset = null;
    constructor(intervalMs = 1000) {
        this.intervalMs = intervalMs;
    }
    configure(intervalMs) { this.intervalMs = intervalMs; }
    /** Retain the deadline for comparison, but require a fresh sequence to use it again. */
    suspend() {
        if (this.renewalPending)
            return;
        this.renewalPending = true;
        this.history = [];
        this.conflict = null;
    }
    /** A different icon invalidates the model; retain only its endpoint for renewal comparison. */
    invalidateIdentity() {
        this.history = [];
        this.conflict = null;
        this.endpoint = null;
        this.estimatedEnd = null;
        this.appearance = [];
        this.reset = null;
        this.restoredConflict = false;
        this.renewalPending = true;
    }
    restore(endpoint, estimatedEnd, evidenceAt, reason) {
        if (![...endpoint, estimatedEnd, evidenceAt].every(Number.isFinite) || endpoint[0] >= endpoint[1])
            return;
        this.endpoint = endpoint;
        this.estimatedEnd = estimatedEnd;
        this.lastEvidence = evidenceAt;
        this.previousEndpoint = endpoint[1];
        this.restoredConflict = reason === 'number-conflict-pending';
        this.renewalPending = reason === 'renewal-confirming';
    }
    /** Query the existing model without adding a frame, digit, or evidence lease. */
    predict(t) {
        const estimate = this.estimate(t, false, 'prediction');
        return estimate.reason === 'number-conflict-pending' || estimate.reason === 'renewal-confirming'
            ? { ...estimate, seconds: null, interval: undefined } : estimate;
    }
    step(t, read, sourceIntervalMs = 0) {
        const value = read.candidate;
        let conflict = false;
        const fitInterval = !this.endpoint || this.renewalPending ? Math.max(this.intervalMs, sourceIntervalMs) : this.intervalMs;
        const window = Math.max(8, 4 * fitInterval / 1000 + 2);
        this.history = this.history.filter(row => t - row.t <= window);
        this.appearance = this.appearance.filter(row => t - row.t <= 3);
        if (this.reset)
            this.reset.values = this.reset.values.filter(row => t - row.t <= window);
        if (read.progress !== undefined) {
            const baseline = Math.min(...this.appearance.map(row => row.value));
            if (this.previousEndpoint !== null && read.progress - baseline > .2 && !this.reset)
                this.reset = { t, baseline, values: [] };
            this.appearance.push({ t, value: read.progress });
            if (this.reset) {
                if (read.progress - this.reset.baseline > .35)
                    this.reset.strongAt ??= t;
                else
                    this.reset.strongAt = undefined;
                if (!this.renewalPending && this.reset.strongAt !== undefined && t - this.reset.strongAt >= .5) {
                    // After a sustained reset, only a complete fresh sequence may restore seconds.
                    this.suspend();
                }
                if ((!this.renewalPending && t - this.reset.t > window) || read.progress - this.reset.baseline < .12)
                    this.reset = null;
                else if (read.visibility !== 'blank' && read.usable !== false && value > 0 && read.score >= .82) {
                    this.reset.values.push({ t, value });
                    const values = this.reset.values;
                    if (values.length >= 3 && t - values[0].t >= 2.5 && new Set(values.map(row => row.value)).size === 1) {
                        this.history = [];
                        this.endpoint = null;
                        this.estimatedEnd = null;
                        this.previousEndpoint = null;
                        this.conflict = null;
                        this.reset = null;
                        this.renewalPending = false;
                        this.restoredConflict = false;
                        return { seconds: null, renewed: true, reason: 'coarse-renewal' };
                    }
                }
            }
        }
        // Blank segmentation is not numeric evidence. Keep independent appearance
        // renewal protection above, but never refit/extend a model from blank pixels.
        if (read.visibility === 'blank')
            return this.estimate(t, false, 'number-blank');
        const last = this.history.at(-1);
        // A long unchanged minute counter must not poison the first seconds sequence.
        // This only segments evidence; it does not declare renewal or assign units.
        if (!this.endpoint && last && read.usable !== false && read.score >= .82) {
            // A weak first frame of the higher counter may already have entered the
            // history. It must not hide the rise from a repeated earlier plateau and
            // leave minutes mixed into the first seconds fit. This segments evidence
            // only; the unchanged four-value/2.5s fit still has to establish units.
            const lower = this.history.filter(row => row.value + 2 < value);
            const repeatedLower = lower.some(row => lower.some(other => other.t > row.t && other.value === row.value));
            if (value > last.value + 2 || repeatedLower)
                this.history = [];
        }
        if (read.usable !== false && value >= 0 && value <= 59 && read.score >= .65) {
            if (!this.renewalPending && this.endpoint && Math.abs(value - ((this.endpoint[0] + this.endpoint[1]) / 2 - t)) > 2) {
                // A weak outlier is not evidence that the established timer changed.
                if (read.score < .82)
                    return this.estimate(t, false, 'weak-number-outlier');
                const previous = this.conflict;
                this.conflict = { t, value, score: read.score };
                if (!previous || t <= previous.t || t - previous.t > Math.max(2, this.intervalMs / 1000 + 1)
                    || Math.abs(previous.t + previous.value - t - value) > 1.5)
                    return this.estimate(t, false, 'number-conflict-pending');
                // Keep the old deadline available while the visual reset is being confirmed.
                if (this.reset?.strongAt !== undefined)
                    return this.estimate(t, false, 'number-conflict-pending');
                this.history = [previous];
                this.endpoint = null;
                this.estimatedEnd = null;
                conflict = true;
            }
            else {
                this.conflict = null;
                // Once cadence is established, a fresh agreeing digit renews its evidence
                // lease. Rebuilding a four-value fit on every frame can reject an entire
                // otherwise valid window merely because samples straddle digit changes.
                // Once several different digits establish cadence, an unambiguous,
                // freshly agreeing digit can maintain that endpoint at reduced pixel
                // quality. It cannot establish, extend or change a countdown by itself.
                const agreeingQuality = read.score >= .82 || read.score >= .75 && read.margin >= .08 || read.corroborated === true;
                if (!this.renewalPending && this.endpoint && this.estimatedEnd !== null && agreeingQuality) {
                    const remaining = this.estimatedEnd - t;
                    if (value <= remaining + .25 && value + 1 >= remaining - .25) {
                        this.lastEvidence = t;
                        this.restoredConflict = false;
                    }
                }
            }
            this.history.push({ t, value, score: read.score });
        }
        else if (!this.renewalPending && this.reset?.strongAt === undefined && read.usable !== false && read.candidate >= 0 && read.score >= .82 && this.endpoint
            && Math.abs(read.candidate - ((this.endpoint[0] + this.endpoint[1]) / 2 - t)) > 2) {
            this.endpoint = null;
            this.history = [];
            this.estimatedEnd = null;
            conflict = true;
        }
        const candidates = [];
        for (const row of this.history)
            for (const offset of [.25, .5, .75]) {
                const end = row.t + row.value + offset;
                const inliers = this.history.filter(r => r.t + r.value <= end && end < r.t + r.value + 1);
                if (inliers.length < 4 || new Set(inliers.map(r => r.value)).size < 4)
                    continue;
                if (inliers.at(-1).t - inliers[0].t < 2.5 || inliers.at(-1).t !== t)
                    continue;
                if (this.history.length - inliers.length > Math.max(1, Math.floor(this.history.length * .15)))
                    continue;
                if (inliers.reduce((n, r) => n + r.score, 0) / inliers.length < .82)
                    continue;
                const lo = Math.max(...inliers.map(r => r.t + r.value));
                const hi = Math.min(...inliers.map(r => r.t + r.value + 1));
                if (hi - lo < .1)
                    continue;
                candidates.push({ lo, hi, count: inliers.length, score: inliers.reduce((n, r) => n + r.score, 0), last: inliers.at(-1).t });
            }
        candidates.sort((a, b) => b.count - a.count || b.score - a.score);
        const best = candidates[0];
        let renewed = false;
        if (best && !candidates.some(c => (c.lo >= best.hi || c.hi <= best.lo) && c.count >= best.count - 1 && c.score >= best.score - .25)) {
            renewed = this.previousEndpoint !== null && best.lo > this.previousEndpoint + 3;
            if (this.renewalPending && !renewed && this.estimatedEnd !== null && t >= this.estimatedEnd)
                return this.estimate(t, false, 'endpoint-passed');
            const lo = this.endpoint ? Math.max(this.endpoint[0], best.lo) : best.lo;
            const hi = this.endpoint ? Math.min(this.endpoint[1], best.hi) : best.hi;
            this.endpoint = lo < hi ? [lo, hi] : [best.lo, best.hi];
            const midpoint = (this.endpoint[0] + this.endpoint[1]) / 2;
            // Keep a stable deadline; ordinary refinement must not count backwards.
            this.estimatedEnd = this.estimatedEnd === null || renewed ? midpoint : Math.min(this.estimatedEnd, midpoint);
            this.previousEndpoint = best.hi;
            this.lastEvidence = best.last;
            this.restoredConflict = false;
            if (this.renewalPending || renewed)
                this.reset = null;
            this.renewalPending = false;
        }
        return this.estimate(t, renewed, conflict ? 'number-conflict' : read.usable === false ? read.reason ?? 'crop-conflict' : !this.history.length ? 'no-number-evidence' : 'insufficient-sequence');
    }
    estimate(t, renewed, reason) {
        if (this.renewalPending)
            reason = 'renewal-confirming';
        if (!this.endpoint || this.estimatedEnd === null)
            return { seconds: null, renewed, reason };
        const validUntil = this.lastEvidence + Math.max(3, 2 * this.intervalMs / 1000 + 1);
        // Tracking gaps retain the deadline; confirmed digit loss suspends it in the tracker.
        const predictionValidUntil = this.estimatedEnd;
        const model = { endpoint: this.endpoint, estimatedEnd: this.estimatedEnd, evidenceAt: this.lastEvidence, validUntil, predictionValidUntil, predicted: t > this.lastEvidence };
        if (this.renewalPending)
            return { ...model, seconds: null, renewed, reason };
        if (t >= this.estimatedEnd)
            return { ...model, seconds: null, renewed, reason: 'endpoint-passed' };
        if (this.conflict || this.restoredConflict)
            return { ...model, seconds: null, renewed, reason: 'number-conflict-pending' };
        return { ...model, seconds: this.estimatedEnd - t, interval: [Math.max(0, this.endpoint[0] - t), Math.max(0, this.endpoint[1] - t)], renewed, reason };
    }
}
