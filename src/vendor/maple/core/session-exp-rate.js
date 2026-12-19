// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { EXP_RATE_WINDOW_MS } from './session-exp-history.js';
export const REALTIME_EXP_WINDOW_MS = EXP_RATE_WINDOW_MS;
/** Compares the history calculator's shared window; stores no source observations. */
export class SessionExpRateTracker {
    direction = null;
    reset() { this.direction = null; }
    snapshot(recent, average, sourceAverage, displayStatus, running) {
        const windowMs = recent.windowMs ?? REALTIME_EXP_WINDOW_MS;
        const empty = (status) => {
            this.direction = null;
            return { value: null, delta: null, status, direction: null, windowMs,
                windowStartAt: null, updatedAt: recent.at, approximate: false };
        };
        if (!running || average === null || !Number.isFinite(average))
            return empty('unavailable');
        if (displayStatus === 'pending-transition' || displayStatus === 'unresolved-level')
            return empty('pending');
        if (recent.status !== 'ready')
            return empty(recent.status === 'paused' ? 'unavailable' : recent.status);
        const value = recent.value;
        if (value === null || !Number.isFinite(value))
            return empty('unavailable');
        const delta = value - average;
        if (!Number.isFinite(delta))
            return empty('unavailable');
        if (sourceAverage === null || !Number.isFinite(sourceAverage))
            return empty('unavailable');
        const bias = Math.abs(sourceAverage - average);
        const next = delta > 0 ? 'up' : delta < 0 ? 'down' : null;
        if (next !== this.direction)
            this.direction = null;
        const threshold = Math.max(1, Math.abs(average) * (this.direction ? .02 : .04)) + bias;
        const precision = Number.EPSILON * Math.max(1, Math.abs(value), Math.abs(average)) * 8;
        if (this.direction ? Math.abs(delta) <= threshold + precision : Math.abs(delta) + precision < threshold)
            this.direction = null;
        else
            this.direction = next;
        return { value, delta, status: 'ready', direction: this.direction, windowMs,
            windowStartAt: recent.windowStartAt ?? (recent.at === null ? null : recent.at - windowMs), updatedAt: recent.at,
            approximate: recent.approximate ?? false };
    }
}
