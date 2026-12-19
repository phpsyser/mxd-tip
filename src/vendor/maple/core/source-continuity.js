// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
export function samplingGapBudgetMs(intervalMs) {
    return Math.max(2_000, 3 * (Number.isFinite(intervalMs) && intervalMs > 0 ? intervalMs : 0) + 2_000);
}
/** Tracks new visibility observations separately from much slower numeric OCR. */
export class SourceContinuity {
    chains = new Map();
    lastFrameAt = -Infinity;
    lastIdentity = null;
    enabled = false;
    reset() { this.chains.clear(); this.lastFrameAt = -Infinity; this.lastIdentity = null; this.enabled = false; }
    invalidate(metric) { this.chains.delete(metric); }
    get hasEvidence() { return this.enabled; }
    startAt(metric) { return this.chains.get(metric)?.startAt ?? null; }
    lastAt(metric) { return this.chains.get(metric)?.lastAt ?? null; }
    contains(metric, at) {
        const chain = this.chains.get(metric);
        return !!chain && at >= chain.startAt && at <= chain.lastAt;
    }
    observe(reading) {
        const broken = {};
        const identity = reading.mesosContinuityId;
        if (!Number.isFinite(reading.capturedAt) || reading.capturedAt <= this.lastFrameAt
            || identity !== undefined && (!Number.isSafeInteger(identity) || identity < 0
                || this.lastIdentity !== null && identity < this.lastIdentity))
            return broken;
        if (identity !== undefined)
            this.lastIdentity = identity;
        this.lastFrameAt = reading.capturedAt;
        const source = reading.sourceObservation;
        if (!source) {
            if (this.enabled)
                for (const metric of ['mesos'])
                    broken[metric] = 'missing-evidence';
            this.enabled = false;
            this.chains.clear();
            return broken;
        }
        this.enabled = true;
        const budget = samplingGapBudgetMs(source.samplingIntervalMs);
        for (const metric of ['mesos']) {
            const previous = this.chains.get(metric);
            const at = reading.capturedAt;
            const visible = source.mesosVisibility === 'visible';
            let reason;
            if (!visible)
                reason = source.mesosVisibility === 'uncertain' ? 'source-uncertain' : 'source-hidden';
            else if (!Number.isFinite(at) || at > reading.capturedAt || reading.capturedAt - at > budget)
                reason = 'sample-gap';
            else if (previous && identity !== previous.identity)
                reason = 'source-changed';
            else if (previous && (at - previous.lastAt > budget || reading.capturedAt - previous.lastAt > budget))
                reason = 'sample-gap';
            if (reason) {
                if (previous)
                    broken[metric] = reason;
                this.chains.delete(metric);
            }
            if (!visible || !Number.isFinite(at) || at > reading.capturedAt || reading.capturedAt - at > budget)
                continue;
            const chain = this.chains.get(metric);
            if (!chain)
                this.chains.set(metric, { startAt: at, lastAt: at, identity });
            else if (at > chain.lastAt)
                chain.lastAt = at;
        }
        return broken;
    }
}
