// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
export const metricKeys = ['level', 'exp', 'hp', 'mp', 'mesos', 'mapName'];
export const recognitionMetricKeys = [...metricKeys, 'jobName'];
export const autoLocateMetricKeys = recognitionMetricKeys;
export function isRankPresetId(value) {
    return value === 'mxdc' || value === 'gcw';
}
export const RANK_SOURCE_ORDER = ['all', 'fengji', 'mxdc'];
export const RANK_BRAND_SOURCE_ORDER = ['fengji', 'mxdc'];
export function orderedRankSources(sources) {
    const rank = new Map(RANK_SOURCE_ORDER.map((source, index) => [source, index]));
    return [...new Set(sources)].sort((left, right) => (rank.get(left) ?? Number.POSITIVE_INFINITY) - (rank.get(right) ?? Number.POSITIVE_INFINITY));
}
export function rankItemKey(item) {
    return `${item.presetId}:${item.mapKey}:${item.levelBucket}:${item.jobKey}`;
}
export const SESSION_JOURNEY_VERSION = 4;
export function isSupportedJourneyVersion(version) {
    return version === 1 || version === 2 || version === 3 || version === SESSION_JOURNEY_VERSION;
}
