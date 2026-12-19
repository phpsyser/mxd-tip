// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { recognitionMetricKeys } from '../domain/types.js';
const colorMetrics = ['hp', 'mp', 'exp'];
/** The previously selected attributes row takes precedence over its saved HUD fallback. */
export function migrateManualRegions(profile) {
    if (!profile.attributeSources)
        return profile;
    const { attributeSources, ...rest } = profile;
    const roiOverrides = { ...profile.roiOverrides };
    for (const [key, source] of Object.entries(attributeSources)) {
        const rect = source?.enabled ? source.region?.rect : undefined;
        if (rect && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite)
            && rect.x >= 0 && rect.y >= 0 && rect.width > 0 && rect.height > 0
            && rect.x + rect.width <= 1.001 && rect.y + rect.height <= 1.001) {
            roiOverrides[key] = { ...rect };
        }
    }
    return { ...rest, roiOverrides };
}
function cloneRect(rect) {
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}
export function cloneCaptureProfile(profile) {
    const roiOverrides = {};
    for (const metric of recognitionMetricKeys) {
        const rect = profile.roiOverrides[metric];
        if (rect)
            roiOverrides[metric] = cloneRect(rect);
    }
    const colorCalibration = {};
    for (const metric of colorMetrics) {
        const color = profile.colorCalibration[metric];
        if (color)
            colorCalibration[metric] = [color[0], color[1], color[2]];
    }
    return {
        ...profile,
        ...(profile.auxiliary ? { auxiliary: {
                ...profile.auxiliary,
                ...(profile.auxiliary.located ? { located: Object.fromEntries(Object.entries(profile.auxiliary.located).map(([key, rect]) => [key, cloneRect(rect)])) } : {}),
                ...(profile.auxiliary.buffRegion ? { buffRegion: cloneRect(profile.auxiliary.buffRegion) } : {}),
                ...(profile.auxiliary.quickbars ? { quickbars: Object.fromEntries(Object.entries(profile.auxiliary.quickbars).map(([key, value]) => [key, {
                            ...(value.region ? { region: cloneRect(value.region) } : {}),
                            ...(value.anchor ? { anchor: cloneRect(value.anchor) } : {}),
                            ...(value.slots ? { slots: Object.fromEntries(Object.entries(value.slots).map(([slot, rect]) => [slot, cloneRect(rect)])) } : {}),
                        }])) } : {}),
            } } : {}),
        ...(profile.eventRegions ? { eventRegions: Object.fromEntries(Object.entries(profile.eventRegions)
                .filter(([, rect]) => rect && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite)
                && rect.x >= 0 && rect.y >= 0 && rect.width > 0 && rect.height > 0
                && rect.x + rect.width <= 1.000001 && rect.y + rect.height <= 1.000001)
                .map(([key, rect]) => [key, cloneRect(rect)])) } : {}),
        ...(profile.attributeSources ? { attributeSources: Object.fromEntries(Object.entries(profile.attributeSources).map(([metric, source]) => [metric, {
                    ...source, ...(source.region ? { region: { rect: cloneRect(source.region.rect), valueRect: cloneRect(source.region.valueRect),
                            anchor: cloneRect(source.region.anchor), signature: [...source.region.signature] } } : {}),
                }])) } : {}),
        ...(profile.autoRois ? { autoRois: Object.fromEntries(Object.entries(profile.autoRois).map(([metric, region]) => [metric, {
                    ...region, rect: cloneRect(region.rect),
                    ...(region.textRect ? { textRect: cloneRect(region.textRect) } : {}),
                    ...(region.barRect ? { barRect: cloneRect(region.barRect) } : {}),
                }])) } : {}),
        hudRect: cloneRect(profile.hudRect),
        roiOverrides,
        colorCalibration,
        recognition: {
            ...profile.recognition,
            ...(profile.recognition.metricCaptureFps
                ? { metricCaptureFps: { ...profile.recognition.metricCaptureFps } }
                : {}),
            ...(profile.recognition.metricRecognitionIntervalsMs
                ? { metricRecognitionIntervalsMs: { ...profile.recognition.metricRecognitionIntervalsMs } }
                : {}),
        },
    };
}
