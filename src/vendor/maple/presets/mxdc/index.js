// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { migrateRecognitionFrequencies } from '../../core/recognition-settings.js';
import { migrateManualRegions } from '../../core/capture-profile.js';
import { mxdcOcrModels } from '../../services/ocr-resource-manifest.js';
import { mesosFromReading } from '../mesos.js';
import { parseExp, parseJobName, parseMapName, parseMesos } from './parsers.js';
import { parseClassicResourceText } from './attribute-source.js';
import { LEVEL_IMAGE_ENHANCEMENTS, parseLevelDigits, prepareLevelImage } from './level-image.js';
import { MAP_IMAGE_ENHANCEMENTS, prepareMapLine } from './map-line.js';
import { MxdcRecognizer } from './recognizer.js';
import { locateMxdcLayoutAsync } from './layout-worker-client.js';
import { validateMxdcLayout } from './layout-locator.js';
import { barWithinStructure, PRESET_STRUCTURE_ROI, PRESET_TEXT_ROI, withCompactAutoRois } from './layout-regions.js';
const jobNameRoi = PRESET_TEXT_ROI.jobName;
const expImageEnhancement = {
    scale: 4, targetContentHeight: 120, minimumScale: 1.5, scaleStep: .25,
    padding: 3, contrast: 1.12, sharpen: .12, interpolation: 'smooth',
};
const preset = {
    id: 'mxdc',
    version: 14,
    layoutVersion: 1,
    locateLayout: locateMxdcLayoutAsync,
    validateLayout: validateMxdcLayout,
    gameVersion: '079',
    nameKey: 'presets.mxdc.name',
    descriptionKey: 'presets.mxdc.description',
    capabilities: {
        level: 'ocr',
        exp: 'fused',
        hp: 'fused',
        mp: 'fused',
        mesos: 'ocr',
        mapName: 'ocr',
        jobName: 'ocr',
    },
    hud: {
        searchBottomRatio: 0.20,
        fallback: { x: 0, y: 730 / 768, width: 1, height: 38 / 768 },
        minimumConfidence: 0.28,
    },
    roi: PRESET_TEXT_ROI,
    bars: [
        { metric: 'hp', space: 'hud', intervalMs: 250, roi: PRESET_STRUCTURE_ROI.hp, barWithinRoi: barWithinStructure('hp'), colors: [[224, 24, 35], [196, 18, 29]], tolerance: 78 },
        { metric: 'mp', space: 'hud', intervalMs: 250, roi: PRESET_STRUCTURE_ROI.mp, barWithinRoi: barWithinStructure('mp'), colors: [[21, 148, 211], [14, 111, 185]], tolerance: 76 },
        { metric: 'exp', space: 'hud', intervalMs: 500, roi: PRESET_STRUCTURE_ROI.exp, barWithinRoi: barWithinStructure('exp'), colors: [[205, 225, 12], [143, 199, 15]], tolerance: 82 },
    ],
    ocr: [
        {
            metric: 'level',
            space: 'hud',
            roi: PRESET_TEXT_ROI.level,
            intervalMs: 5_000,
            maxIntervalMs: 15_000,
            imageEnhancements: LEVEL_IMAGE_ENHANCEMENTS,
            prepareImage: prepareLevelImage,
            minimumConfidence: .9,
            inferenceOptions: { textDetUnclipRatio: 1.8 },
            parser: parseLevelDigits,
        },
        {
            metric: 'exp',
            space: 'hud',
            roi: PRESET_TEXT_ROI.exp,
            intervalMs: 1_000,
            maxIntervalMs: 2_000,
            sourcePadding: { left: 0.08, right: 0.08, top: 0.08, bottom: 0.08 },
            imageEnhancement: expImageEnhancement,
            // Native 150% HUD captures can merge 7 into 2 at the largest scale.
            // Try a different scale on a later source frame when recognition fails.
            imageEnhancements: [expImageEnhancement,
                { ...expImageEnhancement, targetContentHeight: 60, sharpen: 0 },
                { ...expImageEnhancement, targetContentHeight: 80, sharpen: 0, interpolation: 'pixelated' }],
            fallbackImageEnhancement: {
                scale: 4,
                targetContentHeight: 120,
                minimumScale: 1.5,
                scaleStep: 0.25,
                padding: 3,
                contrast: 1.16,
                sharpen: 0,
                interpolation: 'pixelated',
                grayscale: true,
            },
            inferenceOptions: { textDetUnclipRatio: 1.8 },
            parser: (text) => parseExp(text),
        },
        { metric: 'hp', space: 'hud', roi: PRESET_TEXT_ROI.hp, intervalMs: 1_000, maxIntervalMs: 4_000, parser: (text) => parseClassicResourceText('hp', text) },
        { metric: 'mp', space: 'hud', roi: PRESET_TEXT_ROI.mp, intervalMs: 1_000, maxIntervalMs: 4_000, parser: (text) => parseClassicResourceText('mp', text) },
        { metric: 'mesos', space: 'frame', roi: PRESET_TEXT_ROI.mesos, intervalMs: 1_000, maxIntervalMs: 2_000, parser: parseMesos, parseReading: mesosFromReading },
        {
            metric: 'mapName',
            space: 'frame',
            roi: PRESET_TEXT_ROI.mapName,
            intervalMs: 3_000,
            maxIntervalMs: 12_000,
            imageEnhancements: MAP_IMAGE_ENHANCEMENTS,
            prepareImage: prepareMapLine,
            inferenceOptions: { textDetUnclipRatio: 1.8 },
            parser: parseMapName,
        },
        {
            metric: 'jobName',
            space: 'hud',
            roi: jobNameRoi,
            intervalMs: 30_000,
            maxIntervalMs: 60_000,
            sourcePadding: { left: 0.02, right: 0.02, top: 0.04, bottom: 0.02 },
            imageEnhancements: [
                { scale: 4, padding: 3, contrast: 1.08, sharpen: 0.18, interpolation: 'smooth' },
                { scale: 4, padding: 3, contrast: 1.16, sharpen: 0.12, interpolation: 'pixelated' },
            ],
            inferenceOptions: { textDetUnclipRatio: 1.8 },
            parser: parseJobName,
        },
    ],
    remoteResources: {
        ocrModels: mxdcOcrModels(),
        gameIconUrl: '/stream-assets/maple-leaf.png',
    },
    createRecognizer() {
        return new MxdcRecognizer(this);
    },
    migrateProfile(profile) {
        if (profile.presetId !== preset.id || profile.presetVersion > preset.version)
            return null;
        const resetLayout = profile.layoutVersion !== preset.layoutVersion;
        return migrateManualRegions({
            ...profile,
            presetVersion: preset.version,
            ...(resetLayout ? {
                id: crypto.randomUUID(), layoutVersion: preset.layoutVersion,
                hudRect: preset.hud.fallback, roiOverrides: {}, autoRois: {}, colorCalibration: {},
            } : { autoRois: withCompactAutoRois(profile.autoRois) }),
            recognition: migrateRecognitionFrequencies(profile.recognition),
            updatedAt: Date.now(),
        });
    },
};
export default preset;
