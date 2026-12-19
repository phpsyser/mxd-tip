// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { EXP_TRANSITION_REVIEW_MS } from './exp-transition.js';
import { interpolateExpGain } from './exp-rate-window.js';
export const EXP_CHART_SPAN_MS = 300_000;
export const EXP_CHART_STEP_MS = 10_000;
export const EXP_RATE_WINDOW_MS = 60_000;
export const EXP_RATE_MINIMUM_WINDOW_MS = 10_000;
export const EXP_RATE_RECOVERY_WINDOW_MS = EXP_RATE_MINIMUM_WINDOW_MS;
const minimumWindowMs = EXP_RATE_MINIMUM_WINDOW_MS;
/** Source observations, not timer-generated rates. Revisions rebuild affected windows. */
export class SessionExpHistory {
    onAdmissionBoundary;
    constructor(onAdmissionBoundary) {
        this.onAdmissionBoundary = onAdmissionBoundary;
    }
    points = [];
    gaps = [];
    openGap = null;
    segment = 0;
    origin = 0;
    boundary = -Infinity;
    resolution = null;
    freshnessMs = 15_000;
    scope = 'session';
    admissionEpoch = null;
    reset(at) {
        this.points = [];
        this.gaps = [];
        this.openGap = null;
        this.origin = at;
        this.boundary = at;
        this.segment = 0;
        this.resolution = null;
        this.scope = 'session';
        this.admissionEpoch = null;
    }
    setSamplingInterval(ms) {
        if (Number.isFinite(ms) && ms > 0)
            this.freshnessMs = Math.max(15_000, ms * 3);
    }
    breakContinuity(at, reason = 'interrupted') {
        if (!this.openGap) {
            this.segment++;
            this.openGap = { from: at, reason };
        }
        this.boundary = Math.max(this.boundary, at);
        this.resolution = null;
    }
    ingest(display, invalidated = false, scope = 'session', uncommitted, accounting) {
        const at = display.sourceAt;
        if (at === null || !display.point || !Number.isFinite(at) || at < this.boundary)
            return;
        if (this.scope === 'recovery' && scope === 'session' && (display.status !== 'ready' || display.netGain === null))
            return;
        let last = this.points.at(-1);
        if (last && at < last.at)
            return;
        if (scope !== this.scope) {
            this.breakContinuity(last?.at ?? at);
            this.scope = scope;
            this.admissionEpoch = null;
        }
        // A pending candidate has no new source point. Its presentation snapshot
        // must not replace the previous trusted point with a null earnings value.
        if (!invalidated && uncommitted?.status === 'pending' && at < uncommitted.fromSourceAt)
            return;
        const change = display.journeyTransition;
        const key = change ? `${change.id ?? change.fromSourceAt}:${change.revision}:${change.status}:${change.toSourceAt}` : null;
        const revised = key !== null && key !== this.resolution;
        const discardedCandidate = uncommitted?.status === 'discarded' && change?.status === 'discarded'
            && uncommitted.fromSourceAt === change.fromSourceAt && display.continuity === 'contiguous';
        if (invalidated || revised && (change?.status === 'discarded' && !discardedCandidate || change?.status === 'unavailable'
            || change?.status === 'confirmed' && change.kind === 'correction')) {
            const from = Math.min(change?.fromSourceAt ?? at, last?.at ?? at);
            // Remove the suspect interval so an old false spike cannot survive a correction.
            this.points = this.points.filter(p => p.at < from);
            this.breakContinuity(from, 'pending');
            last = this.points.at(-1);
        }
        if (accounting && display.status === 'ready' && display.netGain !== null) {
            const changed = this.admissionEpoch === null ? last && accounting.epochStartAt > last.at
                : accounting.epoch !== this.admissionEpoch;
            // Deaths already reconcile the loss; an upgrade must still pass gain admission.
            const reconciled = change?.status === 'confirmed' && change.kind === 'loss';
            if (last && changed && !reconciled) {
                this.breakContinuity(last.at, 'pending');
                this.onAdmissionBoundary?.(at);
            }
            this.admissionEpoch = accounting.epoch;
        }
        if (last && !this.openGap && (at - last.at > this.freshnessMs || display.continuity === 'discontinuous' && !change)) {
            this.breakContinuity(last.at);
        }
        if (this.openGap) {
            this.gaps.push({ ...this.openGap, to: at });
            this.openGap = null;
        }
        if (key)
            this.resolution = key;
        const point = { at, gain: display.netGain
                ?? (change?.status === 'pending' && at < change.fromSourceAt ? display.pendingNetGain ?? null : null),
            provisional: display.pendingNetGain ?? display.netGain, absolute: display.point.absolute, segment: this.segment, approximate: display.approximate };
        if (this.points.at(-1)?.at === at)
            this.points[this.points.length - 1] = point;
        else
            this.points.push(point);
        if (change?.status === 'pending') {
            for (const p of this.points)
                if (p.segment === this.segment && p.at >= change.fromSourceAt)
                    p.gain = null;
        }
        else if (change?.status === 'confirmed' && revised) {
            if (change.netOffset == null || !Number.isFinite(change.netOffset)) {
                this.breakContinuity(at, 'pending');
            }
            else
                for (const p of this.points) {
                    if (p.segment === this.segment && p.at >= change.fromSourceAt && p.at <= change.toSourceAt) {
                        p.gain = p.at >= (change.correctionFromSourceAt ?? change.fromSourceAt) ? p.absolute + change.netOffset : p.provisional;
                        p.approximate = display.approximate;
                    }
                }
        }
        this.prune(at);
    }
    prune(now) {
        const cutoff = now - EXP_CHART_SPAN_MS - EXP_RATE_WINDOW_MS - EXP_TRANSITION_REVIEW_MS - this.freshnessMs;
        let remove = 0;
        while (remove + 1 < this.points.length && this.points[remove + 1].at < cutoff)
            remove++;
        if (remove)
            this.points.splice(0, remove);
        this.gaps = this.gaps.filter(g => g.to >= cutoff);
    }
    window(at) {
        let lo = 0, hi = this.points.length;
        while (lo < hi) {
            const mid = Math.floor((lo + hi) / 2);
            if (this.points[mid].at < at)
                lo = mid + 1;
            else
                hi = mid;
        }
        const b = lo;
        const end = this.points[b];
        const minimum = minimumWindowMs;
        const missing = { value: null, segment: -1, approximate: false, windowMs: minimum };
        if (!end || end.gain === null)
            return missing;
        let first = b;
        let approximate = end.approximate;
        while (first > 0 && at - this.points[first].at < EXP_RATE_WINDOW_MS) {
            const left = this.points[first - 1], right = this.points[first];
            if (left.gain === null || left.segment !== end.segment || right.at - left.at > this.freshnessMs)
                break;
            approximate ||= left.approximate;
            first--;
        }
        const duration = Math.min(EXP_RATE_WINDOW_MS, at - this.points[first].at);
        if (duration < minimum)
            return missing;
        const start = at - duration;
        // The continuity walk already validated the interpolation interval.
        const a = this.points[first].at < start ? first + 1 : first;
        const gain = (index, time) => {
            const right = this.points[index], l = right.at === time ? right : this.points[index - 1];
            return interpolateExpGain(l.at, l.gain, right.at, right.gain, time);
        };
        const value = (gain(b, at) - gain(a, start)) * 3_600_000 / duration;
        return { value: Number.isFinite(value) ? value : null, segment: end.segment, windowMs: duration,
            approximate: approximate || this.points[a].at !== start || end.at !== at };
    }
    snapshot(now, average, status = 'running') {
        this.prune(now);
        const from = now - EXP_CHART_SPAN_MS;
        const points = [];
        for (let at = this.origin + Math.max(0, Math.ceil((from - this.origin) / EXP_CHART_STEP_MS)) * EXP_CHART_STEP_MS; at <= now; at += EXP_CHART_STEP_MS)
            points.push({ at, ...this.window(at) });
        const last = this.points.at(-1);
        const stale = last && now - last.at > this.freshnessMs;
        const gaps = [...this.gaps];
        if (this.openGap)
            gaps.push({ ...this.openGap, to: now });
        else if (stale)
            gaps.push({ from: last.at, to: now, reason: 'interrupted' });
        // Pending points represent genuinely unavailable values, not zero earnings.
        let pendingAt = null;
        for (const p of this.points) {
            if (p.gain === null)
                pendingAt ??= p.at;
            else if (pendingAt !== null) {
                gaps.push({ from: pendingAt, to: p.at, reason: 'pending' });
                pendingAt = null;
            }
        }
        if (pendingAt !== null)
            gaps.push({ from: pendingAt, to: now, reason: 'pending' });
        // Derive warmup from trusted source runs, including revised history. Timer ticks
        // cannot manufacture coverage, and warmup is not an additional capture outage.
        let runStart = null;
        let previous;
        let continuousMs = 0;
        const finishRun = () => {
            if (runStart === null || !previous)
                return;
            const windowMs = minimumWindowMs;
            const to = Math.min(previous.at, runStart + windowMs);
            if (to > runStart)
                gaps.push({ from: runStart, to, reason: 'warming', windowMs });
        };
        for (const p of this.points) {
            if (p.gain === null || !previous || previous.gain === null || p.segment !== previous.segment
                || p.at - previous.at > this.freshnessMs) {
                finishRun();
                runStart = p.gain === null ? null : p.at;
            }
            continuousMs = runStart === null ? 0 : Math.min(EXP_RATE_WINDOW_MS, p.at - runStart);
            previous = p;
        }
        finishRun();
        const state = status === 'paused' ? 'paused' : status === 'interrupted' || stale ? 'stale'
            : status !== 'running' && status !== 'ended' ? 'unavailable' : last?.gain === null ? 'pending'
                : this.openGap || !last ? 'warming' : 'ready';
        const recentWindow = state === 'ready' && last ? this.window(last.at) : null;
        const value = recentWindow?.value ?? null;
        const windowMs = recentWindow?.windowMs ?? minimumWindowMs;
        return { from, to: now, points, gaps: gaps.filter(g => g.to >= from && g.from <= now),
            average: average !== null && Number.isFinite(average) ? average : null,
            recent: { value, at: last?.at ?? null, windowMs, continuousMs: this.openGap ? 0 : continuousMs,
                approximate: recentWindow?.approximate ?? false, windowStartAt: value !== null && last ? last.at - windowMs : null, status: state === 'ready' && value === null ? 'warming' : state } };
    }
}
