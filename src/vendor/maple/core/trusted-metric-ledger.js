// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { SourceContinuity } from './source-continuity.js';
import { performanceDiagnostics } from '../services/performance-diagnostics.js';
import { SessionMesos } from './session-mesos.js';
import { TrustedExpLedger } from './trusted-exp-ledger.js';
const HOUR_MS = 3_600_000;
const MAX_TRUSTED_INTERVAL_MS = {
    mesos: 15_000,
};
const emptyClock = () => ({
    lastSourceAt: null,
    pendingIntervalMs: 0,
    trustedDurationMs: 0,
    updatedAt: null,
    hasBaseline: false,
    available: false,
});
const emptyClocks = () => ({
    mesos: emptyClock(),
});
export class TrustedMetricLedger {
    captureGeneration = 0;
    minimumSourceAt = 0;
    latestCapturedAt = 0;
    suspended = false;
    clocks = emptyClocks();
    presence = new SourceContinuity();
    expLedger;
    sessionMesos = new SessionMesos();
    mesosBaseline = null;
    mesosStartBalance = null;
    mesosCurrentBalance = null;
    mesosContinuityId = null;
    mesosSourceId;
    mesosStartSourceAt = null;
    mesosSourceAt = null;
    mesosStartActiveAt = null;
    mesosActiveAt = 0;
    mesosReason;
    constructor(preset) {
        void preset;
        this.expLedger = new TrustedExpLedger();
    }
    reset(at, captureGeneration = 0, initialState = null) {
        this.captureGeneration = captureGeneration;
        this.minimumSourceAt = at;
        this.latestCapturedAt = at;
        this.suspended = false;
        this.clocks = emptyClocks();
        this.presence.reset();
        this.expLedger.reset(at, initialState);
        this.mesosBaseline = null;
        this.mesosStartBalance = null;
        this.mesosCurrentBalance = null;
        this.mesosContinuityId = null;
        this.mesosSourceId = undefined;
        this.mesosStartSourceAt = null;
        this.mesosSourceAt = null;
        this.mesosStartActiveAt = null;
        this.mesosActiveAt = 0;
        this.mesosReason = undefined;
        this.sessionMesos = new SessionMesos();
        this.sessionMesos.segment(at);
        this.seedInitialState(initialState);
        this.publishMesosAccounting();
    }
    /** Used only for the confirmed handoff from local unknown-level tracking. */
    seedExpBaseline(at, state, activeAt, admission) { this.expLedger.seedBaseline(at, state, activeAt, admission); }
    /** A local estimate must never bridge two ranked exact endpoints. */
    breakExpContinuity(at) { this.expLedger.changeGeneration(at); }
    suspend() {
        this.suspended = true;
        performanceDiagnostics.breakContinuity('mesos', 'paused');
        this.expLedger.suspend();
        this.rebaselineMetrics(false);
        this.mesosReason = 'paused';
        this.publishMesosAccounting();
    }
    resume(at, captureGeneration) {
        this.sessionMesos.segment(at);
        this.suspended = false;
        this.minimumSourceAt = at;
        this.mesosReason = 'source-changed';
        if (captureGeneration !== this.captureGeneration) {
            this.captureGeneration = captureGeneration;
            this.minimumSourceAt = at;
            this.rebaselineMetrics(false);
        }
        this.expLedger.resume(at);
        this.publishMesosAccounting();
    }
    changeGeneration(at, captureGeneration) {
        if (captureGeneration === this.captureGeneration)
            return;
        this.sessionMesos.segment(at);
        this.captureGeneration = captureGeneration;
        this.minimumSourceAt = at;
        performanceDiagnostics.breakContinuity('mesos', 'generation-changed');
        this.expLedger.changeGeneration(at);
        this.rebaselineMetrics(false);
        this.mesosReason = 'source-changed';
        this.publishMesosAccounting();
    }
    ingest(state, events, observation, activeAt, captureGeneration) {
        this.changeGeneration(state.capturedAt, captureGeneration);
        this.latestCapturedAt = Math.max(this.latestCapturedAt, state.capturedAt);
        if (this.suspended)
            return this.emptyFrame(state.capturedAt);
        if (observation) {
            const broken = this.presence.observe(observation);
            for (const metric of ['mesos']) {
                if (broken[metric]) {
                    this.breakPresence(metric);
                    performanceDiagnostics.breakContinuity(metric, broken[metric]);
                }
            }
        }
        const exp = this.expLedger.ingest(state, events, observation, activeAt);
        const mesos = this.ingestMesos(state, observation, activeAt);
        this.publishMesosAccounting();
        return { capturedAt: state.capturedAt, captureGeneration: this.captureGeneration, exp, mesos };
    }
    aggregate() {
        const exp = this.expLedger.aggregate();
        const mesosBalanceChange = this.mesosStartBalance === null || this.mesosCurrentBalance === null
            ? null
            : this.mesosCurrentBalance - this.mesosStartBalance;
        return {
            expGained: exp.gained,
            expTrustedDurationMs: exp.trustedDurationMs,
            expTrustedPerHour: exp.perHour,
            mesosStartBalance: this.mesosStartBalance,
            mesosBalanceIntervals: this.sessionMesos.balanceIntervals,
            mesosCurrentBalance: this.mesosCurrentBalance,
            mesosBalanceChange,
            mesosDelta: this.sessionMesos.delta,
            mesosTrustedDurationMs: this.clocks.mesos.trustedDurationMs,
            mesosRateDurationMs: this.sessionMesos.durationMs,
            mesosPerHour: this.mesosLiveRate().value,
        };
    }
    liveRates(_now = this.latestCapturedAt) {
        return {
            expTrustedPerHour: this.expLedger.liveRate(),
            mesosPerHour: this.mesosLiveRate(),
        };
    }
    ingestMesos(state, observation, activeAt) {
        if (state.capturedAt < this.latestCapturedAt)
            return this.emptyMesosUpdate('ignored');
        const sourceId = observation?.metricSourceIds?.mesos;
        if (sourceId !== this.mesosSourceId) {
            this.mesosSourceId = sourceId;
            this.breakPresence('mesos');
            this.mesosReason = 'source-changed';
        }
        if (this.presence.hasEvidence && this.presence.startAt('mesos') === null) {
            this.breakPresence('mesos');
            this.mesosReason = 'source-hidden';
            return this.emptyMesosUpdate('unavailable');
        }
        if (observation && !observation.accepted.mesos) {
            const completion = observation.diagnostics.metrics?.mesos?.completion;
            const failedAttempt = completion && ['no-text', 'parse-failed', 'low-confidence', 'no-result'].includes(completion.status);
            if (observation.mesosConfirmation?.status === 'confirming')
                this.mesosReason = 'confirming-change';
            else if (failedAttempt || observation.mesos.availability === 'unavailable')
                this.mesosReason = 'source-unreadable';
            else if (observation.mesosConfirmation?.status === 'accepted')
                this.mesosReason = undefined;
            if (this.presence.hasEvidence)
                return this.emptyMesosUpdate('pending');
            if (observation.mesos.availability === 'unavailable') {
                this.markUnavailable('mesos');
                this.mesosBaseline = null;
                return this.emptyMesosUpdate('unavailable');
            }
            return this.emptyMesosUpdate('pending', observation.mesos.capturedAt);
        }
        if (state.mesos === null)
            return this.emptyMesosUpdate('ignored');
        const sourceAt = this.metricObservedAt(state, observation, 'mesos');
        if (sourceAt === null || !Number.isFinite(sourceAt) || sourceAt > state.capturedAt
            || sourceAt < this.minimumSourceAt || this.mesosSourceAt !== null && sourceAt <= this.mesosSourceAt)
            return this.emptyMesosUpdate('ignored', sourceAt);
        if (!Number.isSafeInteger(state.mesos) || state.mesos < 0)
            return this.emptyMesosUpdate('ignored', sourceAt);
        if (this.presence.hasEvidence && !this.presence.contains('mesos', sourceAt))
            return this.emptyMesosUpdate('ignored', sourceAt);
        const continuityId = observation?.mesosContinuityId;
        if (continuityId !== undefined
            && (!Number.isSafeInteger(continuityId)
                || continuityId < 0
                || (this.mesosContinuityId !== null && continuityId < this.mesosContinuityId))) {
            return this.emptyMesosUpdate('ignored', sourceAt);
        }
        // The accepted frame belongs to the current running segment; subtract delivery latency,
        // not paused time. Earlier-segment completions are rejected by minimumSourceAt.
        const sourceActiveAt = activeAt - (state.capturedAt - sourceAt);
        if (!Number.isFinite(sourceActiveAt) || sourceActiveAt < 0
            || this.mesosStartActiveAt !== null && sourceActiveAt < this.mesosActiveAt)
            return this.emptyMesosUpdate('ignored', sourceAt);
        this.sessionMesos.balance(sourceAt, state.mesos);
        this.mesosStartSourceAt ??= sourceAt;
        this.mesosStartActiveAt ??= sourceActiveAt;
        this.mesosSourceAt = sourceAt;
        this.mesosActiveAt = sourceActiveAt;
        this.mesosReason = undefined;
        if (continuityId !== undefined && continuityId !== this.mesosContinuityId) {
            this.mesosContinuityId = continuityId;
            this.markUnavailable('mesos');
            this.mesosBaseline = state.mesos;
            this.mesosStartBalance ??= state.mesos;
            this.mesosCurrentBalance = state.mesos;
            this.resetClockBaseline('mesos', sourceAt);
            return this.emptyMesosUpdate('baseline', sourceAt, state.mesos);
        }
        const clockObservation = this.observeClock('mesos', sourceAt);
        if (clockObservation.continuity === 'ignored')
            return this.emptyMesosUpdate('ignored', sourceAt);
        if (clockObservation.continuity === 'baseline' || clockObservation.continuity === 'discontinuous' || this.mesosBaseline === null) {
            this.mesosBaseline = state.mesos;
            this.mesosStartBalance ??= state.mesos;
            this.mesosCurrentBalance = state.mesos;
            return this.emptyMesosUpdate(clockObservation.continuity, sourceAt, state.mesos);
        }
        const delta = state.mesos - this.mesosBaseline;
        const startValue = this.mesosBaseline;
        this.mesosBaseline = state.mesos;
        this.mesosCurrentBalance = state.mesos;
        const trustedIntervalMs = this.commitClock('mesos');
        return {
            continuity: 'contiguous',
            sourceAt,
            trustedIntervalMs,
            delta,
            startValue,
            endValue: state.mesos,
        };
    }
    observeClock(metric, sourceAt) {
        const clock = this.clocks[metric];
        if (clock.lastSourceAt !== null && sourceAt <= clock.lastSourceAt)
            return { continuity: 'ignored', sourceAt };
        clock.available = true;
        clock.updatedAt = sourceAt;
        if (!clock.hasBaseline || clock.lastSourceAt === null) {
            clock.hasBaseline = true;
            clock.lastSourceAt = sourceAt;
            clock.pendingIntervalMs = 0;
            return { continuity: 'baseline', sourceAt };
        }
        const continuousPresence = this.presence.hasEvidence
            && this.presence.contains(metric, clock.lastSourceAt) && this.presence.contains(metric, sourceAt);
        if ((this.presence.hasEvidence && !continuousPresence)
            || (!this.presence.hasEvidence && sourceAt - clock.lastSourceAt > MAX_TRUSTED_INTERVAL_MS[metric])) {
            performanceDiagnostics.breakContinuity(metric, this.presence.hasEvidence ? 'sample-gap' : 'legacy-timeout');
            clock.lastSourceAt = sourceAt;
            clock.pendingIntervalMs = 0;
            return { continuity: 'discontinuous', sourceAt };
        }
        // The balance and elapsed time must refer to the same two source frames, regardless of OCR latency.
        clock.pendingIntervalMs += sourceAt - clock.lastSourceAt;
        clock.lastSourceAt = sourceAt;
        return { continuity: 'contiguous', sourceAt };
    }
    commitClock(metric) {
        const clock = this.clocks[metric];
        const interval = Math.max(0, clock.pendingIntervalMs);
        clock.trustedDurationMs += interval;
        clock.pendingIntervalMs = 0;
        return interval;
    }
    markUnavailable(metric) {
        const clock = this.clocks[metric];
        clock.lastSourceAt = null;
        clock.pendingIntervalMs = 0;
        clock.hasBaseline = false;
        clock.available = false;
    }
    breakPresence(metric) {
        this.markUnavailable(metric);
        this.mesosBaseline = null;
    }
    rebaselineMetrics(clearAvailability) {
        this.presence.reset();
        for (const metric of Object.keys(this.clocks)) {
            const clock = this.clocks[metric];
            clock.lastSourceAt = null;
            clock.pendingIntervalMs = 0;
            clock.hasBaseline = false;
            if (clearAvailability)
                clock.available = false;
        }
        this.mesosBaseline = null;
        this.mesosContinuityId = null;
        this.mesosSourceId = undefined;
    }
    seedInitialState(state) {
        if (!state)
            return;
        const mesosSourceAt = state.observedAt?.mesos ?? state.capturedAt;
        if (state.mesos !== null && Number.isSafeInteger(state.mesos) && state.mesos >= 0
            && Number.isFinite(mesosSourceAt) && mesosSourceAt >= this.minimumSourceAt && mesosSourceAt <= state.capturedAt) {
            this.sessionMesos.balance(mesosSourceAt, state.mesos);
            this.mesosBaseline = state.mesos;
            this.mesosStartBalance = state.mesos;
            this.mesosCurrentBalance = state.mesos;
            this.mesosStartSourceAt = mesosSourceAt;
            this.mesosSourceAt = mesosSourceAt;
            this.mesosStartActiveAt = mesosSourceAt - this.minimumSourceAt;
            this.mesosActiveAt = this.mesosStartActiveAt;
            this.resetClockBaseline('mesos', mesosSourceAt);
        }
    }
    resetClockBaseline(metric, sourceAt) {
        const clock = this.clocks[metric];
        clock.lastSourceAt = sourceAt;
        clock.pendingIntervalMs = 0;
        clock.hasBaseline = true;
        clock.available = true;
        clock.updatedAt = sourceAt;
    }
    metricObservedAt(state, observation, metric) {
        if (observation)
            return observation[metric].capturedAt;
        return state.observedAt?.[metric] ?? state.capturedAt;
    }
    publishMesosAccounting() {
        performanceDiagnostics.observeMesosAccounting({
            startBalance: this.mesosStartBalance, balance: this.mesosCurrentBalance,
            startSourceAt: this.mesosStartSourceAt, sourceAt: this.mesosSourceAt,
            ...this.mesosLiveRate(),
        });
    }
    mesosLiveRate() {
        const duration = this.sessionMesos.durationMs;
        const delta = this.sessionMesos.delta;
        const value = this.rate(delta ?? 0, duration, delta !== null);
        const reason = delta === null ? 'waiting-baseline' : duration <= 0 ? 'waiting-interval'
            : this.sessionMesos.updatedAt === this.mesosSourceAt || this.suspended ? this.mesosReason : undefined;
        return { value, status: value === null ? 'unavailable' : reason ? 'provisional' : 'ready',
            activeDurationMs: duration, trustedDurationMs: this.clocks.mesos.trustedDurationMs,
            updatedAt: this.sessionMesos.updatedAt, ...(reason ? { reason } : {}) };
    }
    rate(total, durationMs, hasBaseline) {
        if (!hasBaseline || durationMs <= 0)
            return null;
        const value = durationMs > 0 ? total / durationMs * HOUR_MS : 0;
        return Number.isFinite(value) ? value : 0;
    }
    emptyFrame(capturedAt) {
        return {
            capturedAt,
            captureGeneration: this.captureGeneration,
            exp: this.emptyExpUpdate('ignored'),
            mesos: this.emptyMesosUpdate('ignored'),
        };
    }
    emptyExpUpdate(continuity) {
        return {
            continuity,
            sourceAt: null,
            sourceStartAt: null,
            sourceEndAt: null,
            activeStartAt: null,
            activeEndAt: null,
            trustedIntervalMs: 0,
            delta: null,
            exact: false,
            start: null,
            end: null,
        };
    }
    emptyMesosUpdate(continuity, sourceAt = null, value = null) {
        return { continuity, sourceAt, trustedIntervalMs: 0, delta: null, startValue: null, endValue: value };
    }
}
