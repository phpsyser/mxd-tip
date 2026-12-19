// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { PercentageExpProgress } from './percentage-exp-progress.js';
import { ConsumptionLedger } from '../consumables/ledger.js';
import { UnknownLevelExpTracker } from './unknown-level-exp.js';
import { SessionMapTracker } from './session-map.js';
import { metricKeys, SESSION_JOURNEY_VERSION } from '../domain/types.js';
import { EfficiencySegmentTracker } from './efficiency-segment-tracker.js';
import { isRankPresetId } from '../domain/types.js';
import { SessionExpCounter } from './session-exp-counter.js';
import { SessionExpRateTracker } from './session-exp-rate.js';
import { SessionExpHistory } from './session-exp-history.js';
import { SessionExpReadout } from './session-exp-readout.js';
import { SessionJourneyRecorder } from './session-journey.js';
import { TrustedMetricLedger } from './trusted-metric-ledger.js';
const emptyCoverage = () => Object.fromEntries(metricKeys.map((key) => [key, 0]));
export const SESSION_ACCOUNTING_VERSION = 13;
const HOUR_MS = 3_600_000;
export class SessionEngine {
    preset;
    consumables = new ConsumptionLedger();
    percentageProgress = new PercentageExpProgress();
    mapTracker = new SessionMapTracker();
    mapBoundaryAt = -Infinity;
    partialExp = null;
    knownExpStartedActiveAt = null;
    partialKnownGain = 0;
    partialKnownDuration = 0;
    record = null;
    pauseStartedAt = null;
    accumulatedPauseMs = 0;
    latestState = null;
    captureGeneration = 0;
    ledger;
    expCounter;
    expRateTracker = new SessionExpRateTracker();
    journeyRecorder = new SessionJourneyRecorder();
    expHistory = new SessionExpHistory(at => this.journeyRecorder.markRateBoundary(at));
    expReadout = new SessionExpReadout((display, invalidated, uncommitted, accounting) => this.expHistory.ingest(display, invalidated, 'recovery', uncommitted, accounting), at => this.expHistory.breakContinuity(at));
    rankTracker;
    pendingRankSubmissions = [];
    closedRankSnapshots = new Map();
    latestAccounting = null;
    confirmedLosses = new Set();
    rankSourceRestricted = null;
    percentageRankingGap = false;
    constructor(preset) {
        this.preset = preset;
        this.ledger = new TrustedMetricLedger(preset);
        this.expCounter = new SessionExpCounter((display, invalidated, uncommitted, accounting) => {
            this.expHistory.ingest(display, invalidated, 'session', uncommitted, accounting);
        }, preset.id === 'gcw');
        this.rankTracker = isRankPresetId(preset.id) ? new EfficiencySegmentTracker(preset.version, preset.id) : null;
    }
    start(profileId, now = Date.now(), initialState = null, captureGeneration = 0) {
        if (this.record && this.record.status !== 'ended')
            throw new Error('A record is already active');
        this.consumables.reset();
        this.percentageProgress.reset();
        if (initialState?.exp.percentageOnly && initialState.exp.estimated && initialState.exp.absolute === null) {
            this.percentageProgress.observe({ value: { ...initialState.exp, estimated: true }, level: initialState.level,
                sourceAt: now, deliveredAt: now, confidence: initialState.confidence.exp, confirmation: 'consensus' });
        }
        this.pauseStartedAt = null;
        this.accumulatedPauseMs = 0;
        this.partialExp = initialState?.level === null && initialState.exp.absolute !== null && initialState.exp.ratio !== null
            ? new UnknownLevelExpTracker(initialState, now) : null;
        this.knownExpStartedActiveAt = null;
        this.partialKnownGain = 0;
        this.partialKnownDuration = 0;
        this.latestState = initialState;
        this.mapTracker.reset(initialState?.mapName ?? null);
        this.mapBoundaryAt = now;
        this.latestAccounting = null;
        this.captureGeneration = captureGeneration;
        this.pendingRankSubmissions = [];
        this.closedRankSnapshots.clear();
        this.percentageRankingGap = initialState?.exp.estimated === true;
        this.confirmedLosses.clear();
        this.rankSourceRestricted = null;
        this.rankTracker?.reset();
        this.ledger.reset(now, captureGeneration, initialState);
        this.expRateTracker.reset();
        this.expHistory.reset(now);
        this.record = {
            id: crypto.randomUUID(),
            presetId: this.preset.id,
            presetVersion: this.preset.version,
            profileId,
            status: 'running',
            startedAt: now,
            activeDurationMs: 0,
            sessionAccountingVersion: SESSION_ACCOUNTING_VERSION,
            journeyVersion: SESSION_JOURNEY_VERSION,
            aggregate: this.emptyAggregate(),
            ...(initialState ? { startState: initialState, endState: initialState } : {}),
        };
        this.expCounter.reset(initialState, now);
        this.expReadout.reset();
        if (initialState)
            this.expReadout.ingest(this.expCounter, initialState, undefined, [], .62, at => this.activeDuration(at));
        const baseline = this.expCounter.snapshot();
        if (initialState && baseline.sourceAt !== null)
            this.expHistory.ingest({ ...baseline, sourceAt: now });
        const record = this.update({}, now);
        this.journeyRecorder.start(record, initialState);
        return record;
    }
    get pickupAccounting() { return this.ledger.sessionMesos; }
    updateConsumableCount(item, consumed, now = Date.now()) {
        if (!this.record || this.record.status === 'ended')
            return null;
        if (!this.consumables.setConsumed(item, consumed, now))
            return null;
        return this.update({}, now);
    }
    pause(now = Date.now()) {
        this.assertStatus('running');
        this.percentageProgress.breakContinuity();
        this.partialExp?.breakContinuity(now);
        this.expHistory.breakContinuity(now, 'paused');
        this.pauseStartedAt = now;
        this.ledger.suspend();
        this.expCounter.breakContinuity(now);
        this.expReadout.breakContinuity(now);
        this.expRateTracker.reset();
        this.closeRankSegment(now);
        const record = this.update({ status: 'paused', pausedAt: now }, now);
        this.journeyRecorder.mark('pause', record, now);
        return record;
    }
    resume(now = Date.now(), captureGeneration = this.captureGeneration + 1) {
        this.assertStatus('paused', 'interrupted');
        this.percentageProgress.breakContinuity();
        this.partialExp?.breakContinuity(now);
        this.expHistory.breakContinuity(now);
        const previousStatus = this.record.status;
        if (this.pauseStartedAt !== null)
            this.accumulatedPauseMs += Math.max(0, now - this.pauseStartedAt);
        this.pauseStartedAt = null;
        this.mapTracker.observe(this.activeDuration(now), null);
        this.mapBoundaryAt = now;
        this.captureGeneration = captureGeneration;
        this.ledger.resume(now, captureGeneration);
        this.expCounter.breakContinuity(now);
        this.expReadout.breakContinuity(now);
        this.expRateTracker.reset();
        const record = this.update({ status: 'running', pausedAt: undefined }, now);
        this.journeyRecorder.mark(previousStatus === 'interrupted' ? 'capture-restored' : 'resume', record, now);
        return record;
    }
    interrupt(now = Date.now()) {
        this.assertStatus('running');
        this.percentageProgress.breakContinuity();
        this.partialExp?.breakContinuity(now);
        this.expHistory.breakContinuity(now);
        this.pauseStartedAt = now;
        this.ledger.suspend();
        this.expCounter.breakContinuity(now);
        this.expReadout.breakContinuity(now);
        this.expRateTracker.reset();
        this.closeRankSegment(now);
        const record = this.update({ status: 'interrupted', pausedAt: now }, now);
        this.journeyRecorder.mark('capture-interrupted', record, now);
        return record;
    }
    ingest(state, events, observation, captureGeneration = this.captureGeneration) {
        return this.ingestWithAccounting(state, events, observation, captureGeneration).record;
    }
    reconnectCapture(now, captureGeneration) {
        this.assertStatus('running');
        this.closeRankSegment(now);
        this.mapTracker.observe(this.activeDuration(now), null);
        this.mapBoundaryAt = now;
        this.percentageProgress.breakContinuity();
        this.partialExp?.breakContinuity(now);
        this.expHistory.breakContinuity(now);
        this.expCounter.reconnectCapture(now);
        this.expReadout.breakContinuity(now);
        this.expRateTracker.reset();
        this.journeyRecorder.breakContinuity();
        this.ledger.changeGeneration(now, captureGeneration);
        this.captureGeneration = captureGeneration;
        return this.update({}, now);
    }
    ingestWithAccounting(state, events, observation, captureGeneration = this.captureGeneration, minimumConfidence = .62) {
        this.assertStatus('running');
        if (this.captureGeneration !== captureGeneration) {
            this.mapTracker.observe(this.activeDuration(state.capturedAt), null);
            this.mapBoundaryAt = state.capturedAt;
            this.percentageProgress.breakContinuity();
            this.partialExp?.breakContinuity(state.capturedAt);
            this.expHistory.breakContinuity(state.capturedAt);
            this.expCounter.invalidateContinuity(state.capturedAt);
            this.expReadout.breakContinuity(state.capturedAt);
            this.expRateTracker.reset();
        }
        this.captureGeneration = captureGeneration;
        const activeAt = this.activeDuration(state.capturedAt);
        const mapAt = observation?.mapName.capturedAt ?? state.observedAt?.mapName ?? state.capturedAt;
        if ((observation ? observation.accepted.mapName : state.mapName !== null) && mapAt !== null && mapAt >= this.mapBoundaryAt) {
            this.mapTracker.observe(activeAt, observation ? observation.mapName.value : state.mapName);
            this.mapBoundaryAt = mapAt;
        }
        let expState = state, expObservation = observation;
        const unknown = this.partialExp?.snapshot().waitingForLevel;
        if (unknown) {
            const candidate = observation?.expExactCandidate;
            const levelConfirmed = observation?.accepted.level && observation.level.confirmation === 'consensus'
                && observation.level.value === candidate?.level;
            const recovered = this.partialExp.observe(candidate && !levelConfirmed ? { ...candidate, level: null, levelSourceAt: null } : candidate, state.capturedAt, minimumConfidence);
            if (recovered) {
                expState = { ...state, level: recovered.level, exp: recovered.value,
                    observedAt: { ...state.observedAt, level: recovered.levelSourceAt, exp: recovered.sourceAt } };
                this.knownExpStartedActiveAt = this.activeDuration(recovered.sourceAt);
                this.ledger.seedExpBaseline(recovered.sourceAt, expState, this.knownExpStartedActiveAt, observation?.expCandidateAdmission?.accounting?.sourceAt === recovered.sourceAt ? observation.expCandidateAdmission : observation?.expEvidenceAdmission);
                this.expCounter.reset(expState, recovered.sourceAt);
                this.expReadout.reset();
                this.closeRankSegment(state.capturedAt);
                // Both paths share this endpoint. The handoff frame cannot credit it twice.
                expObservation = undefined;
            }
            else {
                expState = { ...state, level: null, exp: { absolute: null, ratio: null } };
                expObservation = observation ? { ...observation, expExactCandidate: undefined, expExactEvidence: undefined,
                    expExactEvidenceAccepted: false, accepted: { ...observation.accepted, exp: false, level: false },
                    level: { ...observation.level, value: null, availability: 'unavailable' },
                    exp: { ...observation.exp, value: null, availability: 'unavailable' } } : undefined;
            }
        }
        const percentageRankingGap = this.preset.id === 'gcw' && (expObservation?.expPercentCandidate !== undefined || expState.exp.estimated === true);
        if (percentageRankingGap || this.percentageRankingGap) {
            this.closeRankSegment(state.capturedAt);
            this.ledger.breakExpContinuity(state.capturedAt);
        }
        this.percentageRankingGap = percentageRankingGap;
        const accounting = this.ledger.ingest(expState, unknown ? [] : events, expObservation, activeAt, captureGeneration);
        const percentEvidence = expObservation?.expEstimatedEvidence;
        if (percentEvidence && expObservation?.expEstimatedAdmission?.status === 'accepted') {
            if (percentEvidence.value.absolute === null && !this.percentageProgress.snapshot() && this.expCounter.snapshot().point)
                this.expCounter.invalidateContinuity(percentEvidence.sourceAt);
            this.percentageProgress.observe(percentEvidence, expObservation.expEstimatedAdmission.transition === 'rebaseline');
        }
        else if (expObservation?.accepted.exp && !expState.exp.percentageOnly)
            this.percentageProgress.reset();
        const wasIncomplete = this.expCounter.isIncomplete();
        if (expObservation)
            this.expCounter.ingestObservation(expObservation, minimumConfidence);
        else
            this.expCounter.ingestState(expState);
        this.expCounter.confirmLevelUp(unknown ? [] : events);
        this.expReadout.ingest(this.expCounter, expState, expObservation, unknown ? [] : events, minimumConfidence, at => this.activeDuration(at));
        if (wasIncomplete && !this.expCounter.isIncomplete())
            this.journeyRecorder.breakContinuity();
        const change = this.expCounter.snapshot().journeyTransition;
        if (change?.id && change.status === 'confirmed') {
            if (change.kind === 'loss')
                this.confirmedLosses.add(change.id);
            else if (change.kind === 'level-up' && (change.revision ?? 0) > 1)
                this.confirmedLosses.delete(change.id);
        }
        if (this.confirmedLosses.size) {
            this.stopRank('confirmed-exp-loss');
        }
        this.latestAccounting = accounting;
        const startState = this.record.startState ?? state;
        this.latestState = state;
        const record = this.update({ startState, endState: state }, state.capturedAt);
        this.journeyRecorder.ingest(record, accounting, unknown ? events.filter(event => event.type !== 'level-up') : events, state, this.expReadout.journeyDisplay(this.expCounter));
        const completedRankSegment = record.rankIneligibleReason || unknown || percentageRankingGap ? null : this.rankTracker?.ingest(state, accounting);
        if (completedRankSegment)
            this.pendingRankSubmissions.push(completedRankSegment);
        return { record, accounting };
    }
    end(now = Date.now()) {
        this.assertStatus('running', 'paused', 'interrupted');
        if (this.pauseStartedAt !== null)
            this.accumulatedPauseMs += Math.max(0, now - this.pauseStartedAt);
        this.pauseStartedAt = null;
        this.expCounter.closePending(now);
        this.expReadout.finish(this.expCounter, now);
        this.expRateTracker.reset();
        const record = this.update({ status: 'ended', endedAt: now, pausedAt: undefined }, now);
        this.journeyRecorder.finish(record, now);
        this.closeRankSegment(now, 'manual-end');
        return record;
    }
    current(now = Date.now()) {
        if (!this.record)
            return null;
        this.expCounter.expireJourney(now);
        this.journeyRecorder.expirePending(now);
        return this.update({}, now);
    }
    liveRates(now = this.latestState?.capturedAt ?? Date.now()) {
        this.expCounter.expireJourney(now);
        const trusted = this.ledger.liveRates(now);
        const durationMs = this.currentActiveDuration(now);
        const partialExp = this.partialStatistics(durationMs);
        const gained = partialExp?.gained ?? this.expCounter.total();
        const rateDuration = partialExp?.durationMs ?? durationMs;
        const average = this.expPerHour(gained, rateDuration);
        const expChart = this.expHistory.snapshot(this.record?.endedAt ?? now, this.expCounter.isIncomplete() ? null : average, this.record?.status ?? 'idle');
        const readout = this.expReadout.snapshot(this.expCounter, now, this.record?.status === 'running', durationMs);
        return {
            ...trusted,
            ...(partialExp ? { partialExp } : {}),
            expChart: this.percentageProgress.chart(now) ?? { ...expChart, approximate: this.expCounter.approximate() },
            ...(this.percentageProgress.snapshot() ? { percentageExp: this.percentageProgress.snapshot() } : {}),
            ...readout,
            expRealtime: this.expRateTracker.snapshot(expChart.recent, average, this.expPerHour(gained, this.activeDuration(expChart.recent.at ?? now)), this.expCounter.snapshot().status, this.record?.status === 'running' && readout.expReadout?.scope !== 'recovery'),
            expPerHour: {
                value: this.expPerHour(gained, rateDuration),
                calculationStatus: this.expCounter.snapshot().status,
                approximate: this.expCounter.approximate(),
                status: gained === null ? 'unavailable' : 'ready',
                activeDurationMs: rateDuration,
                updatedAt: this.expCounter.latestSourceAt(),
            },
        };
    }
    accountingFrame() {
        return this.latestAccounting;
    }
    expDisplayStatus() {
        return this.expCounter.snapshot();
    }
    journey() {
        return this.journeyRecorder.snapshot();
    }
    restrictRankForPerformance(tier, captureFps = null) {
        if (!this.record || this.record.status === 'ended')
            return this.record;
        // A low-rate shared stream remains low-rate until the next share, even after changing tiers.
        if (tier !== 'low' && tier !== 'medium' && !(captureFps !== null && captureFps > 0 && captureFps < 1))
            return this.record;
        this.stopRank(this.rankSourceRestricted ?? 'low-performance-tier');
        return this.record;
    }
    restrictRankForSource(reason) {
        if (!reason || !this.record || this.record.status === 'ended')
            return this.record;
        this.rankSourceRestricted ??= reason;
        this.stopRank(this.rankSourceRestricted);
        return this.record;
    }
    restrictRankForSourceChange() {
        this.stopRank('capture-source-changed');
        return this.record;
    }
    stopRank(reason) {
        if (!this.record || this.record.status === 'ended' || this.record.rankIneligibleReason)
            return;
        this.closeRankSegment();
        this.record = { ...this.record, rankIneligibleReason: reason };
    }
    closeRankSegment(now = Date.now(), reason = 'boundary') {
        const completed = this.rankTracker?.finish(now, reason);
        if (completed)
            this.pendingRankSubmissions.push(completed);
    }
    rankSnapshots() {
        for (const snapshot of this.rankTracker?.takeClosedSnapshots() ?? []) {
            this.closedRankSnapshots.set(snapshot.submission.submissionId, snapshot);
        }
        const current = this.rankTracker?.snapshot();
        return [...this.closedRankSnapshots.values(), ...(current ? [{ submission: current, finished: false }] : [])];
    }
    setExpSamplingInterval(intervalMs) {
        this.percentageProgress.setSamplingInterval(intervalMs);
        this.partialExp?.setSamplingInterval(intervalMs);
        this.expHistory.setSamplingInterval(intervalMs);
    }
    setExpReadoutInterval(intervalMs) {
        this.expReadout.setSamplingInterval(intervalMs);
    }
    rankSubmissions() {
        return [...this.pendingRankSubmissions];
    }
    update(patch, now) {
        if (!this.record)
            throw new Error('No active record');
        const activeDurationMs = this.currentActiveDuration(now);
        const next = { ...this.record, ...patch, activeDurationMs, mapSummary: this.mapTracker.snapshot(activeDurationMs) };
        this.record = { ...next, aggregate: this.aggregate(next, activeDurationMs) };
        return this.record;
    }
    activeDuration(now) {
        if (!this.record)
            return 0;
        const effectiveNow = this.record.status === 'ended' && this.record.endedAt !== undefined
            ? Math.min(now, this.record.endedAt)
            : now;
        const currentPause = this.pauseStartedAt === null ? 0 : Math.max(0, effectiveNow - this.pauseStartedAt);
        return Math.max(0, effectiveNow - this.record.startedAt - this.accumulatedPauseMs - currentPause);
    }
    currentActiveDuration(now) {
        return Math.max(this.record?.activeDurationMs ?? 0, this.activeDuration(now));
    }
    aggregate(record, durationMs) {
        const end = this.latestState ?? record.endState;
        const trustedAggregate = this.ledger.aggregate();
        const partialExp = this.partialStatistics(durationMs);
        const expGained = partialExp?.gained ?? this.expCounter.total();
        return {
            durationMs,
            ...trustedAggregate,
            ...(this.consumables.snapshot ? { consumables: this.consumables.snapshot } : {}),
            ...(this.percentageProgress.snapshot() ? { percentageExp: this.percentageProgress.snapshot() } : {}),
            ...(partialExp ? { partialExp } : {}),
            expGained,
            expDisplayStatus: this.expCounter.snapshot().status,
            expGainedApproximate: this.expCounter.approximate(),
            expRateGained: trustedAggregate.expGained,
            expPerHour: this.expPerHour(expGained, partialExp?.durationMs ?? durationMs),
            coverage: end?.coverage ?? emptyCoverage(),
        };
    }
    partialStatistics(durationMs) {
        const recovered = this.expReadout.partialStatistics(this.expCounter);
        if (!this.partialExp)
            return recovered;
        const partial = this.partialExp.snapshot();
        if (recovered)
            return { ...partial, gained: partial.gained + recovered.gained,
                durationMs: partial.durationMs + recovered.durationMs,
                segments: [...partial.segments, ...recovered.segments], gaps: [...partial.gaps, ...recovered.gaps] };
        const display = this.expCounter.snapshot();
        if (this.knownExpStartedActiveAt !== null && display.status === 'ready' && display.netGain !== null) {
            this.partialKnownGain = display.netGain;
            this.partialKnownDuration = Math.max(this.partialKnownDuration, Math.min(durationMs, this.activeDuration(display.sourceAt ?? 0)) - this.knownExpStartedActiveAt);
        }
        return { ...partial, gained: partial.gained + this.partialKnownGain,
            durationMs: partial.durationMs + this.partialKnownDuration };
    }
    emptyAggregate() {
        return {
            durationMs: 0,
            expGained: null,
            expRateGained: null,
            expTrustedDurationMs: 0,
            expTrustedPerHour: null,
            expPerHour: null,
            mesosStartBalance: null,
            mesosCurrentBalance: null,
            mesosBalanceChange: null,
            mesosDelta: null,
            mesosTrustedDurationMs: 0,
            mesosRateDurationMs: 0,
            mesosPerHour: null,
            coverage: emptyCoverage(),
        };
    }
    expPerHour(gained, durationMs) {
        if (gained === null)
            return null;
        const value = durationMs > 0 ? gained / durationMs * HOUR_MS : 0;
        return Number.isFinite(value) ? value : null;
    }
    assertStatus(...allowed) {
        if (!this.record || !allowed.includes(this.record.status))
            throw new Error(`Invalid record transition from ${this.record?.status ?? 'none'}`);
    }
}
