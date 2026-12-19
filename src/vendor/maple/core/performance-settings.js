// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { recognitionMetricKeys } from '../domain/types.js';
import { METRIC_RECOGNITION_INTERVAL_VERSION, normalizeMetricRecognitionIntervalsMs } from './recognition-settings.js';
export const EVENT_CAPTURE_FPS = 30;
export const eventCaptureRates = [4, 8, 10, 20, EVENT_CAPTURE_FPS];
export const performanceTiers = ['low', 'medium', 'default', 'high', 'ultra'];
function config(capture, processing, fast, slow, map, resource) {
    return Object.freeze({ captureFpsLimit: capture, processingFpsLimit: processing, buffRecognitionIntervalMs: fast / 2,
        metricRecognitionIntervalsMs: Object.freeze({ exp: fast, mesos: fast, hp: resource, mp: resource, level: slow, mapName: map, jobName: 30_000 }) });
}
export const performanceConfigs = Object.freeze({
    low: config(.25, .25, 4_000, 10_000, 4_000, 4_000),
    medium: config(.5, .5, 2_000, 5_000, 4_000, 3_000),
    default: config(1, 1, 1_000, 4_000, 2_000, 2_000),
    high: config(4, 0, 500, 2_000, 2_000, 1_000),
    ultra: config(8, 0, 250, 1_000, 1_000, 500),
});
export function normalizePerformanceSettings(value) {
    const input = value && typeof value === 'object' ? value : {};
    const tier = input.version === 1 && performanceTiers.includes(input.tier) ? input.tier : 'default';
    const eventCaptureFps = input.version === 1 ? eventCaptureRates.find(fps => fps === input.eventCaptureFps) : undefined;
    return eventCaptureFps === undefined ? { version: 1, tier } : { version: 1, tier, eventCaptureFps };
}
export function recognitionForTier(recognition, tier) {
    const { metricCaptureFps: _legacy, ...rest } = recognition;
    const normalized = normalizeMetricRecognitionIntervalsMs(recognition.metricRecognitionIntervalsMs);
    const intervals = { ...performanceConfigs[tier].metricRecognitionIntervalsMs };
    for (const metric of recognitionMetricKeys) {
        if (normalized[metric] === 0)
            intervals[metric] = 0;
    }
    return {
        ...rest,
        metricRecognitionIntervalsVersion: METRIC_RECOGNITION_INTERVAL_VERSION,
        metricRecognitionIntervalsMs: normalizeMetricRecognitionIntervalsMs(intervals),
    };
}
export function normalizeCaptureLimit(limit) {
    return [.25, .5, 1, 2, ...eventCaptureRates].includes(limit) ? limit : 1;
}
export function captureFrameRateConstraint(limit) {
    const fps = normalizeCaptureLimit(limit);
    return { ideal: fps, max: fps };
}
export function limitedProcessingInterval(intervalMs, limit) {
    return Number.isFinite(limit) && limit > 0 ? Math.max(intervalMs, 1_000 / limit) : intervalMs;
}
export function finalSamplingBudgetMs(captureIntervalMs) {
    return Math.min(10_000, Math.max(2_000, captureIntervalMs * 2 + 2_000));
}
