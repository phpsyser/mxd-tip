// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { SourceContinuity } from './source-continuity.js';
import { normalizeRomanNumerals } from '../utils/roman-numerals.js';
import { metricKeys, } from '../domain/types.js';
const emptyResource = { current: null, max: null, ratio: null };
export class GameStateEngine {
    preset;
    state = null;
    pendingLevelIncrease = null;
    pendingExpWrap = null;
    mesosDiscontinuous = false;
    discontinuousMetrics = new Set();
    totals = Object.fromEntries(metricKeys.map((key) => [key, 0]));
    accepted = Object.fromEntries(metricKeys.map((key) => [key, 0]));
    lastSampleAt = Object.fromEntries(metricKeys.map((key) => [key, null]));
    presence = new SourceContinuity();
    constructor(preset) {
        this.preset = preset;
    }
    apply(sessionId, observation) {
        const previous = this.state;
        const breaks = this.presence.observe(observation);
        for (const metric of ['mesos']) {
            if (breaks[metric])
                this.discontinuousMetrics.add(metric);
        }
        if (observation.mesos.availability === 'unavailable'
            && !(this.presence.hasEvidence && this.presence.startAt('mesos') !== null))
            this.mesosDiscontinuous = true;
        for (const metric of ['hp', 'mp', 'mesos', 'mapName']) {
            if (observation[metric].availability === 'unavailable'
                && !(metric === 'mesos' && this.presence.hasEvidence && this.presence.startAt(metric) !== null))
                this.discontinuousMetrics.add(metric);
        }
        for (const key of metricKeys) {
            if (this.preset.capabilities[key] === 'unavailable')
                continue;
            const sample = observation[key];
            if (sample.availability === 'unavailable')
                continue;
            const sampleAt = sample.capturedAt;
            if (this.lastSampleAt[key] === sampleAt)
                continue;
            this.lastSampleAt[key] = sampleAt;
            if (this.totals[key] === 0 && !observation.accepted[key])
                continue;
            this.totals[key] += 1;
            if (observation.accepted[key])
                this.accepted[key] += 1;
        }
        const level = observation.accepted.level ? observation.level.value : (previous?.level ?? null);
        const exp = observation.accepted.exp
            ? this.resolveExp(observation.exp.value, level, previous?.level === level ? previous.exp : undefined)
            : previous?.level === level
                ? previous.exp
                : { absolute: null, ratio: null };
        const state = {
            capturedAt: observation.capturedAt,
            observedAt: Object.fromEntries(metricKeys.map((key) => [
                key,
                observation.accepted[key] ? observation[key].capturedAt : (previous?.observedAt?.[key] ?? null),
            ])),
            level,
            exp,
            hp: observation.accepted.hp ? this.mergeResource(previous?.hp, observation.hp.value, observation.hp.source) : (previous?.hp ?? emptyResource),
            mp: observation.accepted.mp ? this.mergeResource(previous?.mp, observation.mp.value, observation.mp.source) : (previous?.mp ?? emptyResource),
            mesos: observation.accepted.mesos ? observation.mesos.value : (previous?.mesos ?? null),
            mapName: observation.accepted.mapName ? observation.mapName.value : (previous?.mapName ?? null),
            jobName: observation.accepted.jobName ? observation.jobName.value : (previous?.jobName ?? null),
            confidence: Object.fromEntries(metricKeys.map((key) => [key, observation.accepted[key] ? observation[key].confidence : (previous?.confidence[key] ?? 0)])),
            coverage: Object.fromEntries(metricKeys.map((key) => [key, this.totals[key] ? this.accepted[key] / this.totals[key] : 0])),
        };
        // A confirmed baseline reset must neither consume old level-up evidence nor
        // leave its downward jump available to a later level reading.
        if (observation.expRebaseline) {
            this.pendingLevelIncrease = null;
            this.pendingExpWrap = null;
        }
        const events = previous ? this.createEvents(sessionId, previous, state) : [];
        if (observation.expRebaseline) {
            this.pendingLevelIncrease = null;
            this.pendingExpWrap = null;
        }
        this.state = state;
        for (const metric of ['hp', 'mp', 'mesos', 'mapName']) {
            if (observation.accepted[metric])
                this.discontinuousMetrics.delete(metric);
        }
        if (observation.accepted.mesos)
            this.mesosDiscontinuous = false;
        return { state, events };
    }
    markMetricsDiscontinuous(metrics) {
        for (const metric of metrics) {
            this.discontinuousMetrics.add(metric);
            if (metric === 'mesos')
                this.presence.invalidate(metric);
        }
        if (metrics.includes('mesos'))
            this.mesosDiscontinuous = true;
    }
    resetBaseline(state = null) {
        this.state = state;
        this.presence.reset();
        this.pendingLevelIncrease = null;
        this.pendingExpWrap = null;
        this.mesosDiscontinuous = false;
        this.discontinuousMetrics.clear();
    }
    createEvents(sessionId, previous, current) {
        const events = [];
        const push = (event) => events.push({
            ...event,
            id: crypto.randomUUID(),
            sessionId,
            capturedAt: current.capturedAt,
        });
        const levelIncreased = previous.level !== null && current.level === previous.level + 1;
        if (levelIncreased) {
            this.pendingLevelIncrease = {
                from: previous.level,
                to: current.level,
                capturedAt: current.capturedAt,
                confidence: current.confidence.level,
                expAbsolute: previous.exp.absolute,
                expRatio: previous.exp.ratio,
                expRequired: previous.exp.requiredExp ?? null,
            };
        }
        const previousExpAt = previous.observedAt?.exp ?? previous.capturedAt;
        const currentExpAt = current.observedAt?.exp ?? current.capturedAt;
        const expObservationAdvanced = previousExpAt !== null
            && currentExpAt !== null
            && currentExpAt > previousExpAt;
        const ratioReset = previous.exp.ratio !== null
            && current.exp.ratio !== null
            && current.exp.ratio < previous.exp.ratio - 0.018;
        const absoluteReset = previous.exp.absolute !== null
            && current.exp.absolute !== null
            && current.exp.absolute < previous.exp.absolute;
        const highToLowWrap = previous.exp.ratio !== null
            && current.exp.ratio !== null
            && previous.exp.ratio >= 0.85
            && current.exp.ratio <= 0.2;
        const levelSupportsReset = this.pendingLevelIncrease !== null
            && current.level === this.pendingLevelIncrease.to;
        const pendingLevelReset = levelSupportsReset
            && expObservationAdvanced
            && ((this.pendingLevelIncrease.expRatio !== null
                && current.exp.ratio !== null
                && current.exp.ratio < this.pendingLevelIncrease.expRatio - 0.018)
                || (this.pendingLevelIncrease.expAbsolute !== null
                    && current.exp.absolute !== null
                    && current.exp.absolute < this.pendingLevelIncrease.expAbsolute));
        const wrapped = highToLowWrap
            || pendingLevelReset
            || (levelSupportsReset && expObservationAdvanced && (ratioReset || absoluteReset));
        if (wrapped) {
            this.pendingExpWrap = {
                capturedAt: current.capturedAt,
                confidence: current.confidence.exp,
                previousAbsolute: previous.exp.absolute ?? this.pendingLevelIncrease?.expAbsolute ?? null,
                previousRequired: previous.exp.requiredExp ?? this.pendingLevelIncrease?.expRequired ?? null,
            };
        }
        if (this.pendingLevelIncrease && current.capturedAt - this.pendingLevelIncrease.capturedAt > 15_000)
            this.pendingLevelIncrease = null;
        if (this.pendingExpWrap && current.capturedAt - this.pendingExpWrap.capturedAt > 15_000)
            this.pendingExpWrap = null;
        if (this.pendingLevelIncrease && this.pendingExpWrap) {
            const required = this.pendingExpWrap.previousRequired ?? this.pendingLevelIncrease.expRequired;
            const previousAbsolute = this.pendingExpWrap.previousAbsolute ?? this.pendingLevelIncrease.expAbsolute;
            if (required !== null && previousAbsolute !== null && previousAbsolute <= required) {
                push({
                    type: 'level-up',
                    from: this.pendingLevelIncrease.from,
                    to: this.pendingLevelIncrease.to,
                    confidence: Math.min(this.pendingLevelIncrease.confidence, this.pendingExpWrap.confidence),
                });
                this.pendingLevelIncrease = null;
                this.pendingExpWrap = null;
            }
        }
        if (!this.mesosDiscontinuous && !this.discontinuousMetrics.has('mesos') && previous.mesos !== null && current.mesos !== null && previous.mesos !== current.mesos
            && (!this.presence.hasEvidence || (this.presence.contains('mesos', previous.observedAt?.mesos ?? previous.capturedAt)
                && this.presence.contains('mesos', current.observedAt?.mesos ?? current.capturedAt)))) {
            push({ type: 'mesos-changed', amount: current.mesos - previous.mesos, from: previous.mesos, to: current.mesos, confidence: current.confidence.mesos });
        }
        if (!this.discontinuousMetrics.has('mapName') && previous.mapName !== null && current.mapName !== null
            && normalizeRomanNumerals(previous.mapName) !== normalizeRomanNumerals(current.mapName)) {
            push({ type: 'map-changed', previousMapName: previous.mapName, mapName: current.mapName, confidence: current.confidence.mapName });
        }
        return events;
    }
    mergeResource(previous, current, source) {
        // Bar-only frames refresh the live ratio, but keep the last OCR numbers so the
        // dashboard can keep showing current / max until the next exact reading.
        if (source === 'bar') {
            return {
                current: previous?.current ?? null,
                max: previous?.max ?? null,
                ratio: current.ratio ?? previous?.ratio ?? null,
            };
        }
        return {
            current: current.current ?? previous?.current ?? null,
            max: current.max ?? previous?.max ?? null,
            ratio: current.ratio ?? previous?.ratio ?? null,
        };
    }
    resolveExp(value, level, previous) {
        if (value.absolute !== null) {
            const required = value.requiredExp ?? previous?.requiredExp;
            return required === null || required === undefined
                ? value
                : {
                    ...value,
                    requiredExp: required,
                    requiredExpApproximate: value.requiredExpApproximate ?? previous?.requiredExpApproximate ?? true,
                };
        }
        if (value.ratio === null || level === null)
            return value;
        const required = value.requiredExp ?? previous?.requiredExp ?? null;
        if (required === null || required <= 0)
            return value;
        return {
            ...value,
            absolute: Math.round(required * value.ratio),
            estimated: true,
            requiredExp: required,
            requiredExpApproximate: value.requiredExpApproximate ?? previous?.requiredExpApproximate ?? true,
        };
    }
}
