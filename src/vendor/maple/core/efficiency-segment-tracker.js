// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { matchRankJob } from './rank-job.js';
export const RANK_MINIMUM_DURATION_MS = 30 * 60 * 1_000;
export const RANK_UPDATE_INTERVAL_MS = 5 * 60 * 1_000;
export const RANK_MAP_FRESHNESS_MS = 15_000;
export const RANK_RECOGNITION_GRACE_MS = 120_000;
export const RANK_MAXIMUM_SEGMENT_MS = 7 * 24 * 60 * 60 * 1_000;
const emptyExp = () => ({
    start: null,
    end: null,
    last: null,
    startedAt: null,
    endedAt: null,
    gain: 0,
    trustedDurationMs: 0,
});
export function rankLevelBucket(level) {
    return Math.floor(level / 5) * 5;
}
export function normalizeRankMapName(value) {
    return value
        .normalize('NFKC')
        .replace(/[\u0000-\u001f\u007f-\u009f]+/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim();
}
export function toRankExpPoint(point) {
    return { level: point.level, absolute: point.absolute };
}
export class EfficiencySegmentTracker {
    presetVersion;
    presetId;
    segment = null;
    closed = [];
    constructor(presetVersion, presetId = 'mxdc') {
        this.presetVersion = presetVersion;
        this.presetId = presetId;
    }
    reset() {
        this.segment = null;
        this.closed = [];
    }
    suspend() {
        return this.finish();
    }
    takeClosedSnapshots() {
        const closed = this.closed;
        this.closed = [];
        return closed;
    }
    ingest(state, accounting) {
        const mapName = state.mapName ? normalizeRankMapName(state.mapName) : '';
        const mapObservedAt = state.observedAt?.mapName ?? null;
        const levelBucket = state.level === null ? null : rankLevelBucket(state.level);
        const job = matchRankJob(state.jobName, this.presetId);
        if (!this.segment) {
            if (!this.mapIsFresh(state.capturedAt, mapName, mapObservedAt) || levelBucket === null)
                return null;
            this.startSegment(state, accounting, mapName, levelBucket, mapObservedAt);
            this.observeExp(accounting);
            return null;
        }
        const segment = this.segment;
        const segmentStartAt = segment.exp.startedAt ?? segment.lastContinuousAt;
        if (state.capturedAt - segmentStartAt >= RANK_MAXIMUM_SEGMENT_MS) {
            const completed = this.finish(segment.lastContinuousAt);
            if (this.mapIsFresh(state.capturedAt, mapName, mapObservedAt) && levelBucket !== null) {
                this.startSegment(state, accounting, mapName, levelBucket, mapObservedAt);
                this.observeExp(accounting);
            }
            return completed;
        }
        if (levelBucket === null)
            return this.finish(segment.lastContinuousAt);
        // A missed map or EXP read used to end the segment. Short gaps now keep the
        // same submission and drop only the unread interval. A real break still ends it.
        if (accounting.exp.continuity === 'rebaseline'
            || accounting.captureGeneration !== segment.captureGeneration
            || accounting.exp.delta !== null && accounting.exp.delta < 0) {
            const completed = this.finish(segment.lastContinuousAt);
            if (this.mapIsFresh(state.capturedAt, mapName, mapObservedAt)) {
                this.startSegment(state, accounting, mapName, levelBucket, mapObservedAt);
                this.observeExp(accounting);
            }
            return completed;
        }
        const recognitionGapMs = Math.max(0, state.capturedAt - segment.lastMapObservedAt);
        if (recognitionGapMs > RANK_RECOGNITION_GRACE_MS) {
            const completed = this.finish(segment.lastContinuousAt);
            if (this.mapIsFresh(state.capturedAt, mapName, mapObservedAt)) {
                this.startSegment(state, accounting, mapName, levelBucket, mapObservedAt);
                this.observeExp(accounting);
            }
            return completed;
        }
        const hasNewMapObservation = mapObservedAt !== null && mapObservedAt > segment.lastMapObservedAt;
        const jobChanged = job !== null && segment.job !== null && job.jobKey !== segment.job.jobKey;
        const frozenJobChanged = segment.identityFrozen && job !== null && job.jobKey !== segment.job?.jobKey;
        if ((hasNewMapObservation && mapName !== segment.mapName) || levelBucket !== segment.levelBucket || jobChanged || frozenJobChanged) {
            const completed = this.finish(segment.lastContinuousAt);
            if (this.mapIsFresh(state.capturedAt, mapName, mapObservedAt)) {
                this.startSegment(state, accounting, mapName, levelBucket, mapObservedAt);
                this.observeExp(accounting);
            }
            return completed;
        }
        if (hasNewMapObservation && mapName === segment.mapName) {
            segment.lastMapObservedAt = mapObservedAt;
        }
        if (!segment.identityFrozen) {
            if (job)
                segment.job = job;
            if (state.jobName)
                segment.jobName = state.jobName;
        }
        const mapAgeMs = Math.max(0, state.capturedAt - segment.lastMapObservedAt);
        if (!mapName || mapName !== segment.mapName)
            return this.finish(segment.lastContinuousAt);
        if (mapAgeMs > RANK_MAP_FRESHNESS_MS) {
            // The next accepted reading reseeds from its own endpoint, so the gap
            // adds neither EXP nor trusted time.
            segment.exp.last = null;
            return null;
        }
        segment.lastContinuousAt = state.capturedAt;
        this.observeAccounting(accounting);
        return null;
    }
    finish(now = Date.now(), finishReason = 'boundary') {
        const snapshot = this.snapshot(now);
        this.segment = null;
        if (snapshot)
            this.closed.push({ submission: snapshot, finished: true, finishReason });
        return snapshot && qualifiesForRank(snapshot) ? snapshot : null;
    }
    snapshot(now = Date.now()) {
        const segment = this.segment;
        const exp = segment?.exp;
        if (!segment || !exp?.start || !exp.end || exp.startedAt === null || exp.endedAt === null)
            return null;
        const endedAt = Math.max(exp.startedAt, Math.min(wholeMilliseconds(now), exp.endedAt));
        if (endedAt <= exp.startedAt)
            return null;
        if (endedAt - exp.startedAt >= RANK_MINIMUM_DURATION_MS
            && exp.trustedDurationMs >= RANK_MINIMUM_DURATION_MS && exp.gain > 0)
            segment.identityFrozen = true;
        const job = segment.job;
        return {
            submissionId: segment.submissionId,
            presetId: this.presetId,
            presetVersion: this.presetVersion,
            mapName: segment.mapName,
            levelBucket: segment.levelBucket,
            ...(job ? { jobKey: job.jobKey, jobName: job.jobName } : segment.jobName ? { jobName: segment.jobName } : {}),
            startedAt: exp.startedAt,
            endedAt,
            exp: {
                gain: exp.gain,
                trustedDurationMs: Math.min(exp.trustedDurationMs, endedAt - exp.startedAt),
                start: toRankExpPoint(exp.start),
                end: toRankExpPoint(exp.end),
            },
        };
    }
    startSegment(state, accounting, mapName, levelBucket, mapObservedAt) {
        if (!accounting.exp.exact || !accounting.exp.end
            || ['pending', 'ignored', 'unavailable'].includes(accounting.exp.continuity)) {
            this.segment = null;
            return;
        }
        this.segment = {
            submissionId: crypto.randomUUID(),
            identityFrozen: false,
            mapName,
            levelBucket,
            lastContinuousAt: state.capturedAt,
            lastMapObservedAt: mapObservedAt,
            captureGeneration: accounting.captureGeneration,
            job: matchRankJob(state.jobName, this.presetId),
            jobName: state.jobName ?? null,
            exp: emptyExp(),
        };
    }
    observeAccounting(accounting) {
        if (!this.segment)
            return;
        if (this.segment.captureGeneration !== accounting.captureGeneration) {
            this.segment.captureGeneration = accounting.captureGeneration;
            this.segment.exp.last = null;
        }
        this.observeExp(accounting);
    }
    observeExp(accounting) {
        if (!this.segment)
            return;
        const update = accounting.exp;
        const metric = this.segment.exp;
        if (update.continuity === 'ignored' || update.continuity === 'pending')
            return;
        if (update.continuity === 'unavailable' || update.continuity === 'discontinuous') {
            metric.last = update.end ? toRankExpPoint(update.end) : update.end;
            if (update.end && rankLevelBucket(update.end.level) === this.segment.levelBucket) {
                this.seedExp(metric, update.end, update.sourceEndAt ?? update.sourceAt ?? accounting.capturedAt);
            }
            return;
        }
        if (!update.exact || !update.end || rankLevelBucket(update.end.level) !== this.segment.levelBucket)
            return;
        if (!metric.last || update.continuity === 'baseline' || !update.start) {
            this.seedExp(metric, update.end, update.sourceEndAt ?? update.sourceAt ?? accounting.capturedAt);
            return;
        }
        if (rankLevelBucket(update.start.level) !== this.segment.levelBucket
            || !this.sameExpPoint(metric.last, update.start)
            || update.delta === null
            || update.delta < 0) {
            this.seedExp(metric, update.end, update.sourceEndAt ?? update.sourceAt ?? accounting.capturedAt);
            return;
        }
        metric.gain += update.delta;
        metric.trustedDurationMs += Math.round(Math.max(0, update.trustedIntervalMs));
        metric.last = toRankExpPoint(update.end);
        metric.end = toRankExpPoint(update.end);
        metric.endedAt = wholeMilliseconds(update.sourceEndAt ?? update.sourceAt ?? accounting.capturedAt);
    }
    seedExp(metric, point, capturedAt) {
        const rankPoint = toRankExpPoint(point);
        const at = wholeMilliseconds(capturedAt);
        metric.start ??= rankPoint;
        metric.startedAt ??= at;
        metric.end = rankPoint;
        metric.last = rankPoint;
        metric.endedAt = at;
    }
    mapIsFresh(capturedAt, mapName, mapObservedAt) {
        return Boolean(mapName && mapObservedAt !== null && capturedAt - mapObservedAt <= RANK_MAP_FRESHNESS_MS);
    }
    sameExpPoint(left, right) {
        return left.level === right.level && left.absolute === right.absolute;
    }
}
/** Rank submissions are rejected unless every timestamp and duration is an integer. */
function wholeMilliseconds(value) {
    return Math.round(value);
}
export function qualifiesForRank(submission) {
    return submission.endedAt - submission.startedAt >= RANK_MINIMUM_DURATION_MS
        && submission.exp.trustedDurationMs >= RANK_MINIMUM_DURATION_MS && submission.exp.gain > 0;
}
