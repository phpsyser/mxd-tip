// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { BuffSequenceTimer } from './timer.js';
function clearNumberHiding(track) { track.numberHidden = false; track.blankSince = null; track.blankFrames = 0; }
function timerFields(timer) {
    return {
        seconds: timer.seconds, upperSeconds: timer.interval?.[1] ?? null, timeReason: timer.reason,
        predicted: timer.predicted, predictionValidUntil: timer.predictionValidUntil === undefined ? undefined : timer.predictionValidUntil * 1000,
        numberEvidenceAt: timer.evidenceAt === undefined ? undefined : timer.evidenceAt * 1000,
        numberValidUntil: timer.validUntil === undefined ? undefined : timer.validUntil * 1000,
        endpoint: timer.endpoint?.map(t => t * 1000),
        estimatedEndAt: timer.estimatedEnd === undefined ? undefined : timer.estimatedEnd * 1000,
    };
}
export class BuffTracker {
    intervalMs;
    searchEpoch;
    lastCapturedAt = -Infinity;
    tracks = new Map();
    constructor(ids, previous = [], intervalMs = 1000) {
        this.intervalMs = intervalMs;
        for (const id of ids) {
            const old = previous.find(item => item.id === id), timer = new BuffSequenceTimer(intervalMs);
            if (old?.presence !== 'missing' && old?.endpoint && old.estimatedEndAt !== undefined && old.numberEvidenceAt !== undefined)
                timer.restore(old.endpoint.map(t => t / 1000), old.estimatedEndAt / 1000, old.numberEvidenceAt / 1000, old.timeReason);
            this.tracks.set(id, { active: old?.presence === 'present' || old?.presence === 'unknown' && old.cycle > 0, everSeen: (old?.cycle ?? 0) > 0, hits: 0, misses: 0, missingAt: null, absenceSweepAt: null, cycle: old?.cycle ?? 0, timer, initializedMissing: false, last: old, hitAt: -Infinity,
                numberHidden: old?.presence !== 'missing' && old?.numberHidden === true, blankSince: null, blankFrames: 0 });
        }
    }
    configure(intervalMs) { this.intervalMs = intervalMs; for (const track of this.tracks.values())
        track.timer.configure(intervalMs); }
    resume(sourceChanged = false) {
        for (const track of this.tracks.values()) {
            track.misses = 0;
            track.missingAt = null;
            track.absenceSweepAt = null;
            track.blankSince = null;
            track.blankFrames = 0;
            if (sourceChanged) {
                clearNumberHiding(track);
                track.timer = new BuffSequenceTimer(this.intervalMs);
                track.hits = 0;
                track.last = undefined;
                track.active = false;
                track.everSeen = false;
            }
        }
    }
    step(result, capturedAt, sourceIntervalMs = 0, frameValidUntil = 0) {
        const duplicate = capturedAt <= this.lastCapturedAt;
        this.lastCapturedAt = Math.max(this.lastCapturedAt, capturedAt);
        if (result.searchEpoch !== this.searchEpoch) {
            this.searchEpoch = result.searchEpoch;
            for (const track of this.tracks.values()) {
                track.misses = 0;
                track.missingAt = null;
                track.absenceSweepAt = null;
                track.hits = 0;
                track.blankSince = null;
                track.blankFrames = 0;
            }
        }
        return [...this.tracks].map(([id, track]) => {
            const box = result.boxes[id];
            const status = result.searchStatus?.[id];
            const pending = status === 'pending' || !status && (result.searchComplete === false || !!result.searched && !result.searched.includes(id));
            const ambiguous = status === 'ambiguous';
            const contradicted = !!result.identityContradicted?.[id];
            const partial = result.parts[id];
            const support = partial ? partial.reduce((sum, score) => sum + score, 0) / partial.length : 0;
            const recognizable = !!partial && (partial.filter(score => score >= .85).length >= 2 && support >= .7
                || Math.max(...partial) >= .9 && partial.filter(score => score >= .75).length >= 3 && support >= .75);
            const obscured = result.panel[id];
            const unavailable = result.quality === 'capture-unavailable' || !status && result.quality !== 'located';
            const localAbsent = !!result.localAbsent?.[id];
            // A completed negative sweep may precede expiry of the independent icon
            // lease. Preserve it only through fresh, uninterrupted negative local
            // checks; another pending work slice must not discard that conclusion.
            if (box || unavailable || ambiguous || contradicted || obscured || pending && !duplicate && !localAbsent)
                track.absenceSweepAt = null;
            const absenceAfterLease = pending && localAbsent && track.absenceSweepAt !== null
                && track.missingAt !== null && track.misses >= 3 && capturedAt - track.missingAt >= 800
                && capturedAt > (track.last?.validUntil ?? -Infinity);
            const uncertain = duplicate || unavailable || ambiguous || contradicted || (!box && (pending && !absenceAfterLease || obscured));
            // Another positively identified BUFF in the old slot invalidates this model.
            if (contradicted) {
                clearNumberHiding(track);
                track.last = undefined;
                track.timer.invalidateIdentity();
            }
            const prediction = track.timer.predict(capturedAt / 1000);
            const read = result.reads[id];
            const numberObservable = !uncertain && !pending && !!box && !obscured
                && ![read?.reason, read?.visibilityReason].some(reason => reason === 'number-obscured' || reason === 'identity-unconfirmed');
            const confirmsBlank = numberObservable && read?.visibility === 'blank' && prediction.seconds !== null;
            if (!confirmsBlank) {
                track.blankSince = null;
                track.blankFrames = 0;
            }
            const validUntil = Math.max(capturedAt + Math.max(2000, this.intervalMs + 1000), frameValidUntil);
            const base = { ...timerFields(prediction), id, capturedAt, validUntil, cycle: track.cycle, seconds: null, upperSeconds: null,
                numberHidden: track.numberHidden, iconEvidenceAt: track.last?.iconEvidenceAt, ...(box ? { box } : {}) };
            // A new source frame can sustain delivery freshness, never numeric evidence.
            // Missing/ambiguous/search-exhausted results all use the established endpoint.
            if (!box && !duplicate && !unavailable && !contradicted && track.active && prediction.seconds !== null) {
                track.misses = 0;
                track.missingAt = null;
                track.hits = 0;
                const observation = { ...base, ...timerFields(prediction), presence: 'present', reason: 'tracking-gap', predicted: true, held: true,
                    validUntil: Math.min(base.validUntil, prediction.predictionValidUntil * 1000) };
                track.last = observation;
                return observation;
            }
            // The numeric deadline does not expire a recent, independent icon lease.
            // End flashing may outlive its last digit; dropping that lease at zero
            // can manufacture disappearance and a second cycle when artwork returns.
            // `predicted` describes the number result. A real icon hit on that same
            // observation retains its own lease even when no seconds remain.
            const holdable = track.last?.presence === 'present' && (!track.last.predicted
                || track.last.iconEvidenceAt === track.last.capturedAt);
            const hold = (reason) => ({ ...track.last, reason, held: true,
                ...(prediction.seconds === null || capturedAt >= (track.last?.predictionValidUntil ?? Infinity)
                    ? { seconds: null, upperSeconds: null, timeReason: prediction.reason ?? 'endpoint-passed' } : {}) });
            // End flashing can preserve artwork while its colour disappears. Strong
            // patches plus aggregate support may bridge one delivery interval, but cannot keep a
            // partial icon alive indefinitely or refresh its numeric evidence.
            if (!box && !unavailable && !ambiguous && !duplicate && holdable && track.last
                && recognizable) {
                const fullEvidence = track.last.iconEvidenceAt ?? track.last.capturedAt;
                const limit = fullEvidence + Math.max(2000, this.intervalMs + 1000) + Math.min(500, this.intervalMs);
                if (capturedAt <= limit)
                    track.last = { ...track.last, validUntil: Math.max(track.last.validUntil ?? 0, limit) };
            }
            if (uncertain) {
                // Discovery can be split across frames after absence was already
                // confirmed. A fresh negative local check preserves that conclusion;
                // pending broad work alone must not turn it back into uncertainty.
                if (pending && localAbsent && !unavailable && !ambiguous && !contradicted && !obscured && !duplicate && !box && track.initializedMissing) {
                    const observation = { ...base, presence: 'missing', reason: track.everSeen ? 'disappeared' : 'initial-missing' };
                    track.last = observation;
                    return observation;
                }
                if (!duplicate && (ambiguous || contradicted || unavailable || localAbsent))
                    track.hits = 0;
                // A pending work slice is not another missing frame, nor a contradiction of
                // previous completed sweeps. Never count duplicate timestamps as evidence.
                if (!pending || obscured || ambiguous || unavailable) {
                    track.misses = 0;
                    track.missingAt = null;
                }
                else if (!duplicate && localAbsent) {
                    // A fresh failed local check is independent negative evidence, but it
                    // can never produce missing until a complete spatial/scale sweep ends.
                    track.missingAt ??= capturedAt;
                    track.misses++;
                }
                // Untimed targets retain only their original short display lease.
                // A panel heuristic alone never establishes disappearance.
                if (!unavailable && !contradicted && (holdable || duplicate && track.last?.predicted) && track.last && capturedAt <= track.last.validUntil)
                    return hold(duplicate ? 'duplicate-frame' : 'tracking-gap');
                return { ...base, presence: 'unknown', reason: duplicate ? 'duplicate-frame' : unavailable ? result.quality : ambiguous ? 'candidate-ambiguous' : result.panel[id] ? 'panel-obscured' : localAbsent ? 'local-reacquire' : pending ? 'search-incomplete' : 'partial-icon' };
            }
            if (box) {
                if (capturedAt - track.hitAt > Math.max(2000, this.intervalMs * 2 + 1000, sourceIntervalMs + 500))
                    track.hits = 0;
                track.hits++;
                track.hitAt = capturedAt;
                track.misses = 0;
                track.missingAt = null;
                if (!track.active && track.hits >= 2) {
                    clearNumberHiding(track);
                    track.active = true;
                    track.everSeen = true;
                    track.cycle++;
                    track.initializedMissing = false;
                }
                let timer = track.timer.step(capturedAt / 1000, read ?? { candidate: -1, value: null, score: 0, margin: 0 }, sourceIntervalMs);
                if (timer.renewed && track.active) {
                    track.cycle++;
                    clearNumberHiding(track);
                }
                if (timer.seconds === null) {
                    track.blankSince = null;
                    track.blankFrames = 0;
                }
                if (confirmsBlank && track.active && !timer.renewed && timer.seconds !== null) {
                    track.blankSince ??= capturedAt;
                    track.blankFrames++;
                    if (track.blankFrames >= 2 && capturedAt - track.blankSince >= 500)
                        track.numberHidden = true;
                }
                else if (read && read.visibility !== 'blank' && timer.seconds !== null && timer.evidenceAt === capturedAt / 1000
                    && read.usable !== false && read.candidate >= 0 && read.candidate <= 59
                    && (read.score >= .82 || read.score >= .75 && read.margin >= .08 || read.corroborated === true)
                    && (prediction.reason === 'renewal-confirming' || prediction.seconds !== null
                        && read.candidate <= prediction.seconds + .25 && read.candidate + 1 >= prediction.seconds - .25)
                    && timer.reason !== 'number-conflict-pending' && timer.reason !== 'renewal-confirming')
                    track.numberHidden = false;
                // Read this frame first: an agreeing fresh digit can renew the evidence lease.
                if (track.active && numberObservable && (timer.seconds !== null || timer.reason === 'number-conflict-pending')
                    && (track.numberHidden || timer.validUntil !== undefined && capturedAt / 1000 > timer.validUntil)) {
                    track.timer.suspend();
                    timer = track.timer.predict(capturedAt / 1000);
                }
                if (!track.active || !track.last && track.hits < 2)
                    return { ...base, presence: 'unknown', reason: 'confirming' };
                const observation = { ...base, ...timerFields(timer), numberHidden: track.numberHidden, cycle: track.cycle, presence: 'present', reason: timer.seconds === null ? 'time-unknown' : 'seconds', iconEvidenceAt: capturedAt };
                track.last = observation;
                return observation;
            }
            track.hits = 0;
            if (!pending)
                track.absenceSweepAt = capturedAt;
            track.missingAt ??= capturedAt;
            track.misses++;
            // New targets require multiple independent anchors before declaring initial absence.
            const observable = track.everSeen || Object.keys(result.boxes).length >= 2;
            if (!observable || track.misses < 3 || capturedAt - track.missingAt < 800
                || holdable && track.last && capturedAt < track.last.validUntil) {
                if (holdable && track.last && capturedAt <= track.last.validUntil)
                    return hold('confirming-missing');
                return { ...base, presence: 'unknown', reason: 'confirming-missing' };
            }
            clearNumberHiding(track);
            if (track.active) {
                track.active = false;
                track.timer = new BuffSequenceTimer(this.intervalMs);
            }
            track.initializedMissing = true;
            const observation = { ...base, ...timerFields({ seconds: null, renewed: false }), numberHidden: false, presence: 'missing', reason: track.everSeen ? 'disappeared' : 'initial-missing' };
            track.last = observation;
            return observation;
        });
    }
}
