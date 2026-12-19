// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { attributeMetrics, isAttributeMetric, parseManualText, recoverClassicResourceText } from './attribute-source.js';
import { gcwPercentageValue } from '../gcw/exp-image.js';
import { prepareArtaleExpNumbers, ARTALE_EXP_NUMBER_ENHANCEMENT } from '../artale/exp-image.js';
import { analyzeColorBar } from '../../core/bar-analyzer.js';
import { prepareJobLine } from '../../core/job-line.js';
import { AdaptiveRoiTracker, detectRatioBarRect, selectAdaptiveText, } from '../../core/adaptive-roi.js';
import { clampRect, composeRect } from '../../core/geometry.js';
import { expRequirementRange, intersectExpRequirementRanges } from '../../core/exp-requirement-estimator.js';
import { drawSourceToImageData, enhancePreparedOcrImage, imageInferenceRequired, isImageDataSource, prepareOcrImage } from '../../core/image.js';
import { classifyOcrError, OcrRecoveryBackoff } from '../../core/ocr-recovery.js';
import { performanceDiagnostics } from '../../services/performance-diagnostics.js';
import { OCR_TINY_RECOGNITION_MODEL } from '../../services/ocr-resource-manifest.js';
import { ClassicExpVerifier, CLASSIC_EXP_INVERSE_ENHANCEMENT, CLASSIC_EXP_ROW_ENHANCEMENT, CLASSIC_EXP_WIDE_ROW_PX, prepareClassicExpInverseRecovery, prepareClassicExpRowRecovery, recognizeClassicExpRecovery } from './exp-recovery.js';
import { effectiveMetricRecognitionIntervalMs, metricRecognitionEnabled, metricRecognitionRefreshIntervalMs, } from '../../core/recognition-settings.js';
import { recognitionMetricKeys } from '../../domain/types.js';
import { compactTextRect } from './layout-regions.js';
import { locatedJobRect, repairAutomaticMapRect, validMxdcBar } from './layout-locator.js';
import { parseExpPercentage, parseExpText, parseMapName } from './parsers.js';
import { MapNameConsensus, MAP_NAME_MINIMUM_CONFIDENCE } from './map-name-consensus.js';
import { verifyMapSuffix } from './map-suffix.js';
import { mapNameFromReading, splitMapName } from './map-name.js';
import { cropMapPixels, mapLineChanged, mapLinePixels } from './map-line.js';
export { MapNameConsensus, MAP_NAME_CONSENSUS_WINDOW_MS } from './map-name-consensus.js';
import { getSharedOcrEngine } from '../../services/ocr-engine.js';
import { prepareDefinitionOcrImage, prepareManualOcrImage } from '../ocr-image.js';
function narrowedReading(reading, selected) {
    return {
        ...reading,
        text: selected.text,
        fullText: selected.fullText,
        confidence: selected.confidence,
    };
}
function adaptiveValueKey(value) {
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
}
function adaptiveValueRatio(value) {
    if (typeof value !== 'object' || value === null || !('ratio' in value))
        return null;
    const ratio = value.ratio;
    return typeof ratio === 'number' && Number.isFinite(ratio) ? ratio : null;
}
export function expPercentagePrecision(rawText) {
    return parseExpPercentage(rawText)?.precision ?? 0;
}
export const MXDC_OCR_TASK_TIMEOUT_MS = 18_000;
const CLASSIC_EXP_FRESHNESS_MS = 15_000;
const EXP_BAR_REFRESH_DELTA = 0.0005;
const EXP_BAR_MATCH_TOLERANCE = 0.018;
const EXACT_EXP_RATIO_TOLERANCE = 0.0002;
const EXP_CONFLICT_CONFIRMATION_MS = 10_000;
const EXP_BAR_RECOVERY_SAMPLES = 3;
const OCR_DEADLINE_TIE_ORDER = {
    level: 0,
    mapName: 1,
    exp: 2,
    mesos: 3,
    hp: 4,
    mp: 5,
    jobName: 6,
};
class MxdcOcrTaskTimeoutError extends Error {
    constructor() {
        super(`OCR task timed out after ${MXDC_OCR_TASK_TIMEOUT_MS}ms`);
        this.name = 'MxdcOcrTaskTimeoutError';
    }
}
function waitForOcrTask(task, maximumWaitMs, signal) {
    return new Promise((resolve) => {
        let settled = false;
        let timeoutId;
        const finish = (completed) => {
            if (settled)
                return;
            settled = true;
            if (timeoutId !== undefined)
                clearTimeout(timeoutId);
            signal.removeEventListener('abort', onAbort);
            resolve(completed);
        };
        const onAbort = () => finish(false);
        if (signal.aborted) {
            finish(false);
            return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
        if (maximumWaitMs <= 0) {
            finish(false);
            return;
        }
        if (Number.isFinite(maximumWaitMs)) {
            timeoutId = setTimeout(() => finish(false), maximumWaitMs);
        }
        void task.then(() => finish(true), () => finish(true));
    });
}
const JOB_NAME_REPLACEMENT_WINDOW_MS = 65_000;
class JobNameResolver {
    trustedName = null;
    pending = null;
    observe(name, capturedAt) {
        if (this.trustedName === null) {
            this.trustedName = name;
            this.pending = null;
            return true;
        }
        if (name === this.trustedName) {
            this.pending = null;
            return true;
        }
        if (this.pending
            && this.pending.name === name
            && capturedAt > this.pending.capturedAt
            && capturedAt - this.pending.capturedAt <= JOB_NAME_REPLACEMENT_WINDOW_MS) {
            this.trustedName = name;
            this.pending = null;
            return true;
        }
        this.pending = { name, capturedAt };
        return false;
    }
    beginSession() {
        this.pending = null;
    }
    reset() {
        this.trustedName = null;
        this.pending = null;
    }
}
export { expandOcrSourceRect } from '../../core/image.js';
export class MesosVisibilityContinuity {
    state = 'hidden';
    continuityId = 0;
    visibleFrames = 0;
    observe(detected) {
        if (detected !== 'visible') {
            this.visibleFrames = 0;
            const changed = detected !== this.state;
            this.state = detected;
            return { state: this.state, continuityId: this.continuityId, changed };
        }
        if (this.state === 'visible') {
            return { state: this.state, continuityId: this.continuityId, changed: false };
        }
        this.visibleFrames += 1;
        if (this.visibleFrames < 2) {
            const changed = this.state !== 'uncertain';
            this.state = 'uncertain';
            return { state: this.state, continuityId: this.continuityId, changed };
        }
        this.state = 'visible';
        this.continuityId += 1;
        this.visibleFrames = 0;
        return { state: this.state, continuityId: this.continuityId, changed: true };
    }
    reset() {
        this.state = 'hidden';
        this.continuityId = 0;
        this.visibleFrames = 0;
    }
    relocate() {
        this.state = 'hidden';
        this.visibleFrames = 0;
        this.continuityId += 1;
    }
}
export function selectOcrEnhancement(definition, cursor) {
    const enhancements = definition.imageEnhancements?.length
        ? definition.imageEnhancements
        : definition.imageEnhancement
            ? [definition.imageEnhancement]
            : [];
    const variantCount = Math.max(1, enhancements.length);
    const variantIndex = ((cursor % variantCount) + variantCount) % variantCount;
    return {
        enhancement: enhancements[variantIndex],
        variantIndex,
        nextCursor: (variantIndex + 1) % variantCount,
    };
}
function unavailable(capturedAt, source = 'ocr') {
    return { value: null, confidence: 0, source, availability: 'unavailable', capturedAt };
}
function available(value, confidence, source, capturedAt, rawText) {
    return { value, confidence, source, availability: 'available', capturedAt, ...(rawText ? { rawText } : {}) };
}
export function fuseExpCandidates(ocr, bar, capturedAt, maxOcrAgeMs) {
    const barMovedSinceOcr = Boolean(ocr
        && ocr.barRatioAtCapture !== null
        && ocr.barRatioAtCapture !== undefined
        && bar?.ratio !== null
        && bar?.ratio !== undefined
        && Math.abs(bar.ratio - ocr.barRatioAtCapture) >= EXP_BAR_REFRESH_DELTA);
    const ocrIsFresh = Boolean(ocr
        && capturedAt >= ocr.capturedAt
        && capturedAt - ocr.capturedAt <= maxOcrAgeMs
        && !barMovedSinceOcr);
    const ocrRatio = ocrIsFresh ? ocr?.value.ratio ?? null : null;
    const ratio = ocrRatio ?? bar?.ratio ?? null;
    const absolute = ocrIsFresh ? ocr?.value.absolute ?? null : null;
    if (ratio === null && absolute === null)
        return unavailable(capturedAt, 'fused');
    const ratiosAgree = ocrRatio !== null
        && bar?.ratio !== null
        && bar?.ratio !== undefined
        && Math.abs(ocrRatio - bar.ratio) <= EXP_BAR_MATCH_TOLERANCE;
    const usesOcr = ocrIsFresh && (ocrRatio !== null || absolute !== null);
    const usesBar = bar?.ratio !== null && bar?.ratio !== undefined && (ocrRatio === null || ratiosAgree);
    const confidence = usesOcr && usesBar && ocr
        ? Math.min(1, (ocr.confidence + bar.confidence) / 2 + 0.1)
        : usesOcr
            ? ocr?.confidence ?? 0
            : bar?.confidence ?? 0;
    const source = usesOcr && usesBar ? 'fused' : usesOcr ? 'ocr' : 'bar';
    // A fused reading represents the current bar. The historical OCR endpoint is
    // delivered separately through expExactEvidence with its original timestamp.
    const observedAt = usesBar ? bar?.capturedAt ?? capturedAt : ocr?.capturedAt ?? capturedAt;
    return available({ absolute, ratio }, confidence, source, observedAt, usesOcr ? ocr?.rawText : undefined);
}
export function expConflictSamplesAreCompatible(first, second) {
    const firstRange = expRequirementRange(first.value, first.percentagePrecision);
    const secondRange = expRequirementRange(second.value, second.percentagePrecision);
    if (firstRange === undefined || secondRange === undefined
        || first.value.absolute === null || first.value.ratio === null
        || second.value.absolute === null || second.value.ratio === null)
        return false;
    const elapsed = second.capturedAt - first.capturedAt;
    const requirementsAgree = firstRange === null && secondRange === null
        || firstRange !== null
            && secondRange !== null
            && intersectExpRequirementRanges([firstRange, secondRange]) !== undefined;
    return elapsed > 0
        && elapsed <= EXP_CONFLICT_CONFIRMATION_MS
        && second.value.absolute >= first.value.absolute
        && second.value.ratio >= first.value.ratio - EXACT_EXP_RATIO_TOLERANCE
        && requirementsAgree;
}
export function assessExpOcrQuality(value, rawText) {
    if (value === null || (value.absolute === null && value.ratio === null))
        return 'invalid';
    if (value.absolute === null || value.ratio === null)
        return 'ratio-only';
    const parsed = parseExpText(rawText);
    return !parsed.ambiguous && parsed.value?.absolute === value.absolute && parsed.value?.ratio === value.ratio
        ? 'exact' : 'ratio-only';
}
export function reconcileExpOcrResults(primary, fallback) {
    const primaryQuality = assessExpOcrQuality(primary.value, primary.rawText);
    const fallbackQuality = assessExpOcrQuality(fallback.value, fallback.rawText);
    const score = (quality) => quality === 'exact' ? 2 : quality === 'ratio-only' ? 1 : 0;
    const selected = score(fallbackQuality) > score(primaryQuality) ? 'fallback' : 'primary';
    const chosen = selected === 'fallback' ? fallback : primary;
    const chosenQuality = selected === 'fallback' ? fallbackQuality : primaryQuality;
    if (primaryQuality === 'exact'
        && fallbackQuality === 'exact'
        && (primary.value?.absolute !== fallback.value?.absolute || primary.value?.ratio !== fallback.value?.ratio)) {
        return {
            selected,
            value: chosen.value ? { ...chosen.value, absolute: null } : null,
            quality: 'ratio-only',
        };
    }
    return { selected, value: chosen.value, quality: chosenQuality };
}
const RESOURCE_RATIO_TOLERANCE = 0.035;
function normalizeRatio(value) {
    if (value === null || value === undefined || !Number.isFinite(value))
        return null;
    return Math.min(1, Math.max(0, value));
}
function exactResourceRatio(value) {
    if (value.current === null || value.max === null || value.max <= 0)
        return normalizeRatio(value.ratio);
    return normalizeRatio(value.current / value.max);
}
export function fuseResourceCandidates(ocr, bar, capturedAt, maxOcrAgeMs) {
    const barRatio = normalizeRatio(bar?.ratio);
    const ocrIsFresh = Boolean(ocr && (!bar || bar.capturedAt - ocr.capturedAt <= maxOcrAgeMs));
    const ocrRatio = ocrIsFresh && ocr ? exactResourceRatio(ocr.value) : null;
    if (ocrIsFresh && ocr && ocrRatio !== null) {
        if (barRatio === null) {
            return available({ ...ocr.value, ratio: ocrRatio }, ocr.confidence, 'ocr', ocr.capturedAt, ocr.rawText);
        }
        if (Math.abs(ocrRatio - barRatio) <= RESOURCE_RATIO_TOLERANCE) {
            const confidence = Math.min(1, (ocr.confidence + (bar?.confidence ?? 0)) / 2 + 0.1);
            return available({ ...ocr.value, ratio: ocrRatio }, confidence, 'fused', ocr.capturedAt, ocr.rawText);
        }
    }
    if (barRatio !== null && bar) {
        return available({ current: null, max: null, ratio: barRatio }, bar.confidence, 'bar', bar.capturedAt);
    }
    if (ocrIsFresh && ocr) {
        const ratio = exactResourceRatio(ocr.value);
        if (ratio !== null || ocr.value.current !== null || ocr.value.max !== null) {
            return available({ ...ocr.value, ratio }, ocr.confidence, 'ocr', ocr.capturedAt, ocr.rawText);
        }
    }
    return unavailable(capturedAt, 'fused');
}
const LEVEL_CONFIRMATION_SAMPLES = 2;
const LEVEL_UP_PREVIOUS_MIN_RATIO = 0.85;
const LEVEL_UP_CURRENT_MAX_RATIO = 0.2;
const LEVEL_UP_EVIDENCE_MAX_AGE_MS = 15_000;
export class LevelReadingResolver {
    review;
    normalMinimum;
    trusted = null;
    pendingDirect = null;
    lastSourceAt = -Infinity;
    progressValue = null;
    recentHighExpAt = null;
    recentExpResetAt = null;
    previousExp = null;
    constructor(review, normalMinimum = .9) {
        this.review = review;
        this.normalMinimum = normalMinimum;
    }
    get progress() {
        return this.progressValue ? { ...this.progressValue } : null;
    }
    /** Only a completed, newer rejection breaks a review; pending work is not a vote. */
    rejectFrame(capturedAt) {
        if (!this.review || !Number.isFinite(capturedAt) || capturedAt <= this.lastSourceAt)
            return;
        this.lastSourceAt = capturedAt;
        this.pendingDirect = null;
        this.progressValue = null;
    }
    get isConfirmationPending() {
        return this.pendingDirect !== null;
    }
    resolve(level, exp) {
        this.observeExp(exp);
        const rawValue = level.availability === 'available'
            && typeof level.value === 'number'
            && Number.isInteger(level.value)
            && level.value >= 1
            && level.value <= 200
            && Number.isFinite(level.confidence) && level.confidence >= 0 && level.confidence <= 1
            && Number.isFinite(level.capturedAt)
            && (!this.review || level.confidence >= this.review.minimumConfidence && level.capturedAt >= this.lastSourceAt)
            ? level.value
            : null;
        if (rawValue !== null && this.trusted?.value === rawValue) {
            this.pendingDirect = null;
            if (this.progressValue?.candidate !== rawValue)
                this.progressValue = null;
            if (level.capturedAt > this.trusted.capturedAt)
                this.trusted = { value: rawValue, confidence: level.confidence, capturedAt: level.capturedAt };
            this.lastSourceAt = Math.max(this.lastSourceAt, level.capturedAt);
            return { ...level, confidence: this.trusted.confidence, capturedAt: this.trusted.capturedAt, ocrValue: rawValue, confirmation: 'consensus' };
        }
        const wrapConfirmed = rawValue !== null
            && this.trusted !== null
            && rawValue === this.trusted.value + 1
            && this.hasRecentExpWrap(exp);
        if (rawValue !== null) {
            const previous = this.pendingDirect;
            if (level.capturedAt > this.lastSourceAt) {
                const compatible = previous?.value === rawValue
                    && (!this.review || level.capturedAt - previous.firstAt <= LEVEL_UP_EVIDENCE_MAX_AGE_MS);
                const reviewRequired = !!this.review && (level.confidence < this.normalMinimum || compatible && previous.target === this.review.requiredSamples);
                this.pendingDirect = { value: rawValue, capturedAt: level.capturedAt,
                    count: compatible ? previous.count + 1 : 1, firstAt: compatible ? previous.firstAt : level.capturedAt,
                    confidence: this.review && compatible ? Math.min(previous.confidence, level.confidence) : level.confidence,
                    target: reviewRequired ? this.review.requiredSamples : LEVEL_CONFIRMATION_SAMPLES };
                this.lastSourceAt = level.capturedAt;
            }
            const pending = this.pendingDirect;
            if (pending)
                this.progressValue = { candidate: pending.value, samples: pending.count, target: pending.target,
                    mode: pending.target === 3 ? 'gcw-review' : 'standard' };
            if (pending && (wrapConfirmed && pending.target === 2 || pending.count >= pending.target)) {
                this.trusted = { value: rawValue, confidence: pending.confidence, capturedAt: pending.capturedAt };
                this.pendingDirect = null;
                this.recentHighExpAt = null;
                return { ...level, confidence: pending.confidence, ocrValue: rawValue, confirmation: 'consensus' };
            }
        }
        if (!this.trusted) {
            return {
                ...level,
                value: null,
                confidence: 0,
                availability: 'unavailable',
                ...(rawValue === null ? {} : { ocrValue: rawValue }),
            };
        }
        const confidence = rawValue === null
            ? this.trusted.confidence
            : Math.min(level.confidence, this.trusted.confidence);
        return {
            ...available(this.trusted.value, confidence, 'fused', this.trusted.capturedAt, level.rawText),
            ...(rawValue !== null ? { ocrValue: rawValue } : {}),
            confirmation: 'consensus',
        };
    }
    reset() {
        this.trusted = null;
        this.lastSourceAt = -Infinity;
        this.progressValue = null;
        this.pendingDirect = null;
        this.recentHighExpAt = null;
        this.recentExpResetAt = null;
        this.previousExp = null;
    }
    beginSession() {
        this.pendingDirect = null;
        this.progressValue = null;
        this.recentHighExpAt = null;
        this.recentExpResetAt = null;
        this.previousExp = null;
    }
    observeExp(exp) {
        if (this.recentHighExpAt !== null && exp.capturedAt - this.recentHighExpAt > LEVEL_UP_EVIDENCE_MAX_AGE_MS) {
            this.recentHighExpAt = null;
        }
        if (this.recentExpResetAt !== null && exp.capturedAt - this.recentExpResetAt > LEVEL_UP_EVIDENCE_MAX_AGE_MS) {
            this.recentExpResetAt = null;
        }
        const ratio = exp.availability === 'available' ? exp.value?.ratio ?? null : null;
        if (ratio === null)
            return;
        const previous = this.previousExp;
        if (previous
            && exp.capturedAt > previous.capturedAt
            && exp.capturedAt - previous.capturedAt <= LEVEL_UP_EVIDENCE_MAX_AGE_MS
            && ratio < previous.ratio - EXP_BAR_MATCH_TOLERANCE) {
            this.recentExpResetAt = exp.capturedAt;
        }
        if (ratio >= LEVEL_UP_PREVIOUS_MIN_RATIO)
            this.recentHighExpAt = exp.capturedAt;
        if (!previous || exp.capturedAt > previous.capturedAt)
            this.previousExp = { ratio, capturedAt: exp.capturedAt };
    }
    hasRecentExpWrap(exp) {
        const ratio = exp.value?.ratio;
        if (exp.availability !== 'available' || ratio === null || ratio === undefined)
            return false;
        const resetIsRecent = this.recentExpResetAt !== null
            && exp.capturedAt >= this.recentExpResetAt
            && exp.capturedAt - this.recentExpResetAt <= LEVEL_UP_EVIDENCE_MAX_AGE_MS;
        const highToLowIsRecent = this.recentHighExpAt !== null
            && exp.capturedAt >= this.recentHighExpAt
            && exp.capturedAt - this.recentHighExpAt <= LEVEL_UP_EVIDENCE_MAX_AGE_MS
            && ratio <= LEVEL_UP_CURRENT_MAX_RATIO;
        return resetIsRecent || highToLowIsRecent;
    }
}
function scanInventoryRegion(frame, yStart, yEnd, normalizedStart, normalizedEnd) {
    const xStart = Math.max(0, Math.floor(normalizedStart * frame.width));
    const xEnd = Math.min(frame.width, Math.ceil(normalizedEnd * frame.width));
    const sampledRows = Math.max(1, Math.ceil((yEnd - yStart) / 2));
    let gold = 0;
    let pale = 0;
    let samples = 0;
    let currentPaleRun = 0;
    let longestPaleRun = 0;
    for (let x = xStart; x < xEnd; x += 1) {
        let paleInColumn = 0;
        for (let y = yStart; y < yEnd; y += 2) {
            const index = (y * frame.width + x) * 4;
            const r = frame.data[index] ?? 0;
            const g = frame.data[index + 1] ?? 0;
            const b = frame.data[index + 2] ?? 0;
            if (r > 145 && g > 105 && g < r && b < 90)
                gold += 1;
            if (r > 150 && g > 155 && b > 155 && Math.max(r, g, b) - Math.min(r, g, b) < 60) {
                pale += 1;
                paleInColumn += 1;
            }
            samples += 1;
        }
        if (paleInColumn / sampledRows >= 0.3) {
            currentPaleRun += 1;
            longestPaleRun = Math.max(longestPaleRun, currentPaleRun);
        }
        else {
            currentPaleRun = 0;
        }
    }
    const width = Math.max(1, xEnd - xStart);
    return {
        gold,
        goldRatio: gold / Math.max(1, samples),
        paleRatio: pale / Math.max(1, samples),
        paleRunRatio: longestPaleRun / width,
    };
}
export function detectInventoryPanel(frame, mesosRect) {
    const yStart = Math.max(0, Math.floor(mesosRect.y * frame.height));
    const yEnd = Math.min(frame.height, Math.ceil((mesosRect.y + mesosRect.height) * frame.height));
    if (yEnd <= yStart || mesosRect.width <= 0)
        return { state: 'hidden', confidence: 0, layout: null };
    const outsideWidth = Math.max(mesosRect.width * .32, mesosRect.height * frame.height / frame.width * 2.4);
    const candidates = [
        { layout: 'icon-outside', iconStart: mesosRect.x - outsideWidth, iconEnd: mesosRect.x, textStart: mesosRect.x },
        ...[0.14, 0.2, 0.28, 0.35].map((split) => ({
            layout: 'icon-inside',
            iconStart: mesosRect.x,
            iconEnd: mesosRect.x + mesosRect.width * split,
            textStart: mesosRect.x + mesosRect.width * split,
        })),
    ];
    let best = { state: 'hidden', confidence: 0, layout: null };
    let hasPartialStructure = false;
    for (const candidate of candidates) {
        const icon = scanInventoryRegion(frame, yStart, yEnd, candidate.iconStart, candidate.iconEnd);
        const text = scanInventoryRegion(frame, yStart, yEnd, candidate.textStart, mesosRect.x + mesosRect.width);
        const goldScore = Math.min(1, icon.goldRatio / 0.025);
        const paleScore = Math.min(1, text.paleRatio / 0.42);
        const runScore = Math.min(1, text.paleRunRatio / 0.5);
        const confidence = goldScore * 0.35 + paleScore * 0.3 + runScore * 0.35;
        const visible = icon.gold >= 2
            && icon.goldRatio >= 0.008
            && text.paleRatio >= 0.28
            && text.paleRunRatio >= 0.32;
        hasPartialStructure ||= icon.gold >= 2 || text.paleRunRatio >= 0.32;
        if (visible && confidence > best.confidence) {
            best = { state: 'visible', confidence, layout: candidate.layout };
        }
        else if (best.state !== 'visible' && confidence > best.confidence) {
            best = { state: 'hidden', confidence, layout: null };
        }
    }
    if (best.state === 'visible')
        return best;
    return hasPartialStructure
        ? { state: 'uncertain', confidence: Math.min(0.69, best.confidence), layout: null }
        : { state: 'hidden', confidence: Math.min(0.49, best.confidence), layout: null };
}
export function inventoryPanelVisible(frame, mesosRect) {
    return detectInventoryPanel(frame, mesosRect).state === 'visible';
}
export function detectInventoryPanelFromSource(source, width, height, mesosRect) {
    if (isImageDataSource(source))
        return detectInventoryPanel(source, mesosRect);
    const outsideWidth = Math.max(mesosRect.width * .32, mesosRect.height * height / width * 2.4);
    const bounds = clampRect({
        x: mesosRect.x - outsideWidth,
        y: mesosRect.y,
        width: mesosRect.width + outsideWidth,
        height: mesosRect.height,
    });
    const image = drawSourceToImageData(source, width, height, bounds);
    return detectInventoryPanel(image, relativeRect(mesosRect, bounds));
}
function analyzeColorBarFromSource(source, width, height, rect, targets, tolerance) {
    if (isImageDataSource(source))
        return analyzeColorBar(source, rect, targets, tolerance);
    const image = drawSourceToImageData(source, width, height, rect);
    return analyzeColorBar(image, { x: 0, y: 0, width: 1, height: 1 }, targets, tolerance);
}
function detectRatioBarRectFromSource(source, width, height, searchRect, fallbackRect, targets, tolerance, ratio, capturedAt) {
    if (isImageDataSource(source)) {
        return detectRatioBarRect(source, searchRect, fallbackRect, targets, tolerance, ratio, capturedAt);
    }
    const image = drawSourceToImageData(source, width, height, searchRect);
    const candidate = detectRatioBarRect(image, { x: 0, y: 0, width: 1, height: 1 }, relativeRect(fallbackRect, searchRect), targets, tolerance, ratio, capturedAt);
    return candidate ? { ...candidate, rect: composeRect(searchRect, candidate.rect) } : null;
}
function rectsDiffer(left, right) {
    return Math.abs(left.x - right.x) > 1e-6
        || Math.abs(left.y - right.y) > 1e-6
        || Math.abs(left.width - right.width) > 1e-6
        || Math.abs(left.height - right.height) > 1e-6;
}
function relativeRect(rect, bounds) {
    return clampRect({
        x: (rect.x - bounds.x) / Math.max(Number.EPSILON, bounds.width),
        y: (rect.y - bounds.y) / Math.max(Number.EPSILON, bounds.height),
        width: rect.width / Math.max(Number.EPSILON, bounds.width),
        height: rect.height / Math.max(Number.EPSILON, bounds.height),
    });
}
const classicUiAdapter = {
    validBar: validMxdcBar, locatedJobRect, repairAutomaticMapRect,
    detectInventory: detectInventoryPanelFromSource, compactTextRect, verifyMapSuffix,
};
export class MxdcRecognizer {
    preset;
    ui;
    ocrEngine;
    ocrCache = new Map();
    ocrSchedule = new Map();
    barCache = new Map();
    barHistory = new Map();
    unverifiedBars = new Set();
    mapNameConsensus;
    mapWatchImage = null;
    mapWatchAt = -Infinity;
    mapFrameChanged = false;
    mapUrgentRemaining = 2;
    consecutiveMapTasks = 0;
    lastNonMapScheduledMetric = null;
    expFallbackYieldedToMap = false;
    pendingOcrCapture = null;
    jobNameResolver = new JobNameResolver();
    mesosContinuity = new MesosVisibilityContinuity();
    levelResolver;
    adaptiveRois = new AdaptiveRoiTracker();
    latestMetricRois = null;
    colorCalibration = {};
    ocrCompletions = new Map();
    ocrDiagnostics = new Map();
    pendingLevelDiagnostic = null;
    levelConfirmationEnhancementIndex = null;
    enhancementCursors = new Map();
    ocrCursor = 0;
    mesosVisibility = 'hidden';
    manualMesos = false;
    mesosContinuityId = 0;
    mesosConfirmationPending = false;
    mesosConfirmationSourceAt = -Infinity;
    mesosPriorityWindowAt = -Infinity;
    mesosPriorityAttempts = 0;
    ocrTask = null;
    ocrRunId = 0;
    lastOcrError;
    recoveryBackoff = new OcrRecoveryBackoff();
    expOcrRequestVersion = 0;
    expOcrCompletedVersion = 0;
    lastExpPriorityAt = -Infinity;
    expRecoveryAfter = null;
    lastCompleteExpAt = -Infinity;
    lastAdmittedExpAt = -Infinity;
    recentClassicExpTaskMs = [];
    recentClassicExpQueueMs = [];
    classicTaskCostMs = new Map();
    expAdmissionRecoveryAfter = null;
    samplingIntervalMs = 0;
    lowCadenceMapTurns = 0;
    lowCadenceLevelTurns = 0;
    lowCadenceExpTurns = 0;
    sessionMapRefreshPending = false;
    lastScheduledMetric = null;
    lastMetricScheduledAt = new Map();
    lastStart = new Map();
    priorityMetrics = [];
    confirmationMetrics = [];
    recognitionRetryBursts = new Map();
    pendingExpConflict = null;
    latestExpExactCandidate = null;
    expBarQuarantined = false;
    expBarRecoveryCount = 0;
    priorityOcrTasks = 0;
    sessionStartPriorityPrepared = false;
    minimumSessionSourceAt = 0;
    latestResolvedLevel = null;
    classicLevelStarts = [];
    classicLevelYieldPending = false;
    classicExpVerifier = new ClassicExpVerifier();
    classicExpVerification = null;
    disposed = false;
    activeRecognitionMetrics = new Set(recognitionMetricKeys);
    configuredDisabledMetrics = new Set();
    recognitionDiagnosticMetric = null;
    recognitionConfigurationSignature = '';
    constructor(preset, ui = classicUiAdapter) {
        this.preset = preset;
        this.ui = ui;
        const levelDefinition = preset.ocr.find(entry => entry.metric === 'level');
        this.levelResolver = new LevelReadingResolver(preset.id === 'gcw' ? levelDefinition?.levelConsensusReview : undefined, levelDefinition?.minimumConfidence);
        this.ocrEngine = getSharedOcrEngine(preset.remoteResources.ocrModels);
        const mapDefinition = preset.ocr.find((entry) => entry.metric === 'mapName');
        this.mapNameConsensus = new MapNameConsensus(Math.max(1, mapDefinition?.imageEnhancements?.length ?? 1));
    }
    warmup() {
        return this.ocrEngine.warmup();
    }
    requestMetrics(metrics) {
        for (const metric of metrics) {
            if (!this.activeRecognitionMetrics.has(metric))
                continue;
            if (!this.preset.ocr.some((definition) => definition.metric === metric))
                continue;
            if (!this.priorityMetrics.includes(metric))
                this.priorityMetrics.push(metric);
            this.ocrSchedule.delete(metric);
            if (metric === 'exp')
                this.requestExpOcr();
        }
    }
    requestExpConfirmation() {
        this.requestMetrics(['level', 'exp']);
        // A syntactically complete OCR result can still fail accounting validation.
        // Its explicit recheck needs a fresh recovery read, not an ordinary refresh.
        if (Number.isFinite(this.lastCompleteExpAt)) {
            this.expRecoveryAfter = Math.max(this.expRecoveryAfter ?? -Infinity, this.lastCompleteExpAt);
            this.expAdmissionRecoveryAfter = Math.max(this.expAdmissionRecoveryAfter ?? -Infinity, this.expRecoveryAfter);
        }
    }
    observeExpAdmission(sourceAt, accepted, waitingForLevel = false) {
        if (!Number.isFinite(sourceAt) || sourceAt < this.minimumSessionSourceAt || sourceAt < this.lastAdmittedExpAt)
            return;
        if (accepted) {
            if ((this.preset.id === 'mxdc' || this.preset.id === 'artale' || this.preset.id === 'gcw') && sourceAt > this.lastAdmittedExpAt)
                performanceDiagnostics.observeExpAdoptionDelay(Math.max(0, Date.now() - sourceAt));
            this.lastAdmittedExpAt = sourceAt;
            if (this.expAdmissionRecoveryAfter !== null && (sourceAt > this.expAdmissionRecoveryAfter
                || this.preset.id === 'gcw' && sourceAt === this.expAdmissionRecoveryAfter)) {
                this.expAdmissionRecoveryAfter = null;
                this.lastCompleteExpAt = sourceAt;
                if (this.expRecoveryAfter !== null && this.expRecoveryAfter <= sourceAt)
                    this.expRecoveryAfter = null;
            }
        }
        else if (this.expAdmissionRecoveryAfter === null || sourceAt > this.expAdmissionRecoveryAfter) {
            this.expAdmissionRecoveryAfter = sourceAt;
            this.expRecoveryAfter = Math.max(this.expRecoveryAfter ?? sourceAt, sourceAt);
            this.lastCompleteExpAt = this.lastAdmittedExpAt;
            this.requestExpOcr();
            // Percentage admission may be waiting for a level read newer than its review anchor.
            const exp = this.ocrCache.get('exp')?.value;
            if (waitingForLevel && this.preset.id === 'gcw' && exp && typeof exp === 'object' && 'percentageOnly' in exp
                && exp.percentageOnly)
                this.requestMetrics(['level']);
        }
    }
    observeMesosConfirmation(sourceAt, confirmation) {
        if (confirmation.status !== 'confirming' || this.mesosVisibility !== 'visible') {
            this.mesosConfirmationPending = false;
        }
        else if (confirmation.status === 'confirming' && confirmation.samples > 0
            && Number.isFinite(sourceAt) && sourceAt > this.mesosConfirmationSourceAt) {
            this.mesosConfirmationSourceAt = sourceAt;
            this.mesosConfirmationPending = true;
        }
    }
    resetMesosPriority() {
        this.mesosConfirmationPending = false;
        this.mesosConfirmationSourceAt = -Infinity;
        this.mesosPriorityWindowAt = -Infinity;
        this.mesosPriorityAttempts = 0;
    }
    updateRecognitionSettings(recognition, diagnosticMetric = null) {
        if (diagnosticMetric !== 'mesos') {
            const completion = this.ocrCompletions.get('mesos');
            if (completion?.input) {
                const { input: _input, ...metadata } = completion;
                this.ocrCompletions.set('mesos', metadata);
            }
        }
        const active = new Set(recognitionMetricKeys.filter((metric) => (effectiveMetricRecognitionIntervalMs(recognition, metric) > 0)));
        const disabled = new Set(recognitionMetricKeys.filter((metric) => !metricRecognitionEnabled(recognition, metric)));
        const signature = recognitionMetricKeys.map((metric) => `${metric}:${effectiveMetricRecognitionIntervalMs(recognition, metric)}`).join('|');
        if (signature === this.recognitionConfigurationSignature
            && diagnosticMetric === this.recognitionDiagnosticMetric)
            return;
        const changedAvailability = recognitionMetricKeys.filter((metric) => active.has(metric) !== this.activeRecognitionMetrics.has(metric));
        const changedConfiguredState = recognitionMetricKeys.filter((metric) => disabled.has(metric) !== this.configuredDisabledMetrics.has(metric));
        const metricsToReset = [...new Set([...changedAvailability, ...changedConfiguredState])];
        if (metricsToReset.length && this.ocrTask)
            this.ocrRunId += 1;
        this.activeRecognitionMetrics = active;
        this.configuredDisabledMetrics = disabled;
        this.recognitionDiagnosticMetric = diagnosticMetric;
        this.recognitionConfigurationSignature = signature;
        for (const metric of metricsToReset) {
            this.clearMetricRuntimeState(metric);
            if (active.has(metric)) {
                if (this.preset.ocr.some((definition) => definition.metric === metric))
                    this.requestMetrics([metric]);
            }
            else {
                this.ocrDiagnostics.set(metric, { status: 'disabled', capturedAt: Date.now() });
            }
        }
        for (const metric of disabled) {
            this.ocrDiagnostics.set(metric, { status: 'disabled', capturedAt: Date.now() });
        }
    }
    isBusy() { return this.ocrTask !== null && this.ocrTask !== undefined; }
    delayedUntil = 0;
    statisticsDelayed(now) {
        // Once two full rounds consumed a third of the window each, protect the
        // next inference from its first frame instead of waiting another 2s.
        if (this.ocrTask?.metric === 'exp' && this.recentClassicExpTaskMs.filter((ms, i) => ms + (this.recentClassicExpQueueMs[i] ?? 0) >= CLASSIC_EXP_FRESHNESS_MS / 3).length >= 2)
            return true;
        return now < this.delayedUntil || !!this.ocrTask && now - this.ocrTask.startedAt > Math.max(2000, 2 * this.samplingIntervalMs);
    }
    async waitForIdle() {
        while (this.ocrTask) {
            const task = this.ocrTask;
            try {
                await task.promise;
            }
            catch { /* Recovery is handled by the task owner. */ }
            if (this.ocrTask === task)
                break;
        }
    }
    levelReviewSignals = new WeakSet();
    levelReviewSignal = null;
    async preparePriorityRecognition(maximumTaskAgeMs, signal) {
        if (signal.aborted || this.disposed)
            return;
        this.levelReviewSignal = signal;
        if (this.preset.id === 'gcw' && !this.levelReviewSignals.has(signal)) {
            this.levelReviewSignals.add(signal);
            signal.addEventListener('abort', () => {
                if (this.levelReviewSignal !== signal)
                    return;
                this.levelReviewSignal = null;
                this.levelResolver.beginSession();
                this.pendingLevelDiagnostic = null;
                this.levelConfirmationEnhancementIndex = null;
            }, { once: true });
        }
        if (!this.sessionStartPriorityPrepared) {
            this.pendingExpConflict = null;
            this.sessionStartPriorityPrepared = true;
        }
        const task = this.ocrTask;
        if (!task)
            return;
        const remainingWaitMs = Number.isFinite(maximumTaskAgeMs)
            ? Math.max(0, maximumTaskAgeMs - (Date.now() - task.startedAt))
            : Number.POSITIVE_INFINITY;
        const settled = await waitForOcrTask(task.promise, remainingWaitMs, signal);
        if (settled || signal.aborted || this.disposed || this.ocrTask?.id !== task.id)
            return;
    }
    requestSessionMapRefresh() { if (!this.disposed)
        this.sessionMapRefreshPending = true; }
    beginSession(minimumSourceAt) {
        if (this.disposed)
            return;
        this.minimumSessionSourceAt = minimumSourceAt;
        this.classicExpVerifier.reset();
        this.classicExpVerification = null;
        this.expAdmissionRecoveryAfter = null;
        this.expRecoveryAfter = null;
        this.lastCompleteExpAt = -Infinity;
        this.lastAdmittedExpAt = -Infinity;
        this.resetClassicTimings();
        this.lastExpPriorityAt = -Infinity;
        this.lastMetricScheduledAt.delete('exp');
        this.pendingExpConflict = null;
        this.latestExpExactCandidate = null;
        this.expBarRecoveryCount = 0;
        this.sessionStartPriorityPrepared = false;
        this.mapNameConsensus.beginSession();
        this.pendingOcrCapture?.release?.();
        this.pendingOcrCapture = null;
        this.mapUrgentRemaining = 0;
        this.mapFrameChanged = false;
        this.consecutiveMapTasks = 0;
        this.lastNonMapScheduledMetric = null;
        this.lowCadenceMapTurns = 0;
        this.lowCadenceLevelTurns = 0;
        this.classicLevelStarts = [];
        this.classicLevelYieldPending = false;
        this.lowCadenceExpTurns = 0;
        this.expFallbackYieldedToMap = false;
        this.jobNameResolver.beginSession();
        this.levelResolver.beginSession();
        this.pendingLevelDiagnostic = null;
        this.levelConfirmationEnhancementIndex = null;
        this.priorityMetrics.length = 0;
        this.confirmationMetrics.length = 0;
        const cachedExp = this.ocrCache.get('exp');
        if (cachedExp)
            cachedExp.expPublished = true;
        this.requestMetrics(['exp']);
        this.requestSessionMapRefresh();
    }
    resetContinuity(adaptiveMetricToReset) {
        if (this.disposed)
            return;
        const quarantine = this.expBarQuarantined && adaptiveMetricToReset !== 'exp';
        this.ocrRunId += 1;
        this.clearContinuityState(adaptiveMetricToReset);
        // Pausing does not make a conflicting bar trustworthy. Region changes reset it separately.
        this.expBarQuarantined = quarantine;
    }
    manualActive = new Set();
    manualSourceIds = {};
    manualPending = new Map();
    regionEpoch = 0;
    manualConfigured = false;
    manualSourceVersions = {};
    fixedLayoutProfile = null;
    unlocatedMetrics = new Set();
    invalidateRegions(metrics) {
        this.pendingOcrCapture?.release?.();
        this.pendingOcrCapture = null;
        this.ocrRunId += 1;
        this.regionEpoch++;
        for (const metric of metrics)
            this.clearMetricRuntimeState(metric);
        if (metrics.includes('exp')) {
            this.pendingExpConflict = null;
            this.latestExpExactCandidate = null;
            this.expBarQuarantined = false;
            this.expBarRecoveryCount = 0;
        }
        this.requestMetrics(metrics);
    }
    async recognizeOcr(definition, image, options) {
        const reading = await this.ocrEngine.recognize(image, options);
        const normalize = definition.normalizeText;
        if (!reading || !normalize)
            return reading;
        return { ...reading, fullText: reading.fullText ?? reading.text, text: normalize(reading.text),
            items: reading.items?.map(item => ({ ...item, text: normalize(item.text) })) };
    }
    normalizeResourceReading(metric, reading) {
        if (this.preset.id !== 'mxdc' || (metric !== 'hp' && metric !== 'mp'))
            return reading;
        const recovered = recoverClassicResourceText(metric, reading.text);
        if (recovered.kind === 'unchanged')
            return reading;
        // Keep rejected text out of permissive/manual parsers while retaining its original evidence.
        return { ...reading, fullText: reading.fullText ?? reading.text,
            text: recovered.kind === 'recovered' ? recovered.text : '',
            ...(recovered.kind === 'recovered' && recovered.reasons.length ? { formatRecoveries: recovered.reasons } : {}) };
    }
    async recognize(context) {
        const startedAt = performance.now();
        this.samplingIntervalMs = Number.isFinite(context.samplingIntervalMs) ? Math.max(0, context.samplingIntervalMs) : 0;
        this.adaptiveRois.setSamplingCadence(context.samplingIntervalMs ?? 0, context.profile.recognition.metricRecognitionIntervalsMs ?? {}, this.preset.ocr.length);
        const diagnosticMetric = context.diagnosticMetric ?? null;
        this.updateRecognitionSettings(context.profile.recognition, diagnosticMetric);
        this.mapNameConsensus.setSamplingCadence(context.samplingIntervalMs ?? 0, this.preset.ocr.filter(definition => this.activeRecognitionMetrics.has(definition.metric)).length);
        const dimensions = this.dimensions(context.frame, context.profile.sourceWidth, context.profile.sourceHeight);
        this.colorCalibration = context.profile.colorCalibration;
        const frame = context.frame;
        const manualMesosRect = context.profile.roiOverrides.mesos;
        this.manualMesos = Boolean(manualMesosRect);
        this.fixedLayoutProfile = this.preset.layoutVersion && context.profile.layoutVersion === this.preset.layoutVersion ? context.profile : null;
        const switched = [];
        const nextManual = new Set();
        if (this.preset.id === 'mxdc' || this.preset.attributes)
            for (const metric of attributeMetrics) {
                const rect = context.profile.roiOverrides[metric];
                if (rect) {
                    this.manualConfigured = true;
                    nextManual.add(metric);
                }
                const identity = rect ? JSON.stringify(rect) : 'hud';
                if (this.manualSourceIds[metric] !== undefined && this.manualSourceIds[metric] !== identity)
                    switched.push(metric);
                this.manualSourceIds[metric] = identity;
            }
        this.manualActive = nextManual;
        if (switched.length) {
            for (const metric of switched)
                if (isAttributeMetric(metric))
                    this.manualSourceVersions[metric] = (this.manualSourceVersions[metric] ?? 0) + 1;
            this.invalidateRegions(switched);
            if (switched.includes('level'))
                this.levelResolver.reset();
        }
        const previouslyUnlocated = this.unlocatedMetrics;
        this.unlocatedMetrics = new Set(this.fixedLayoutProfile ? recognitionMetricKeys.filter(metric => !context.profile.roiOverrides[metric] && !context.profile.autoRois?.[metric]) : []);
        // GCW validates the layout on every frame. Inventory and background repair
        // can use those same pixels. Keep the original source for scaled OCR crops.
        const layout = this.preset.id === 'gcw' && context.layoutPixels ? context.layoutPixels() : frame;
        for (const metric of this.ui.unavailableRegions?.(layout, dimensions.width, dimensions.height, context.profile) ?? [])
            this.unlocatedMetrics.add(metric);
        for (const metric of recognitionMetricKeys) {
            if (context.profile.roiOverrides[metric])
                this.unlocatedMetrics.delete(metric);
        }
        if (this.fixedLayoutProfile) {
            const newlyUnavailable = [...this.unlocatedMetrics].filter(metric => !previouslyUnlocated.has(metric));
            if (newlyUnavailable.length)
                this.invalidateRegions(newlyUnavailable);
        }
        const metricRois = this.metricRois(context.hudRect, context.profile.roiOverrides);
        if (manualMesosRect)
            metricRois.mesos = { ...metricRois.mesos,
                searchRect: manualMesosRect, textRect: manualMesosRect, effectiveRect: manualMesosRect,
                source: 'manual', status: 'adapted', mode: 'legacy', textMode: 'legacy', barMode: 'legacy' };
        for (const metric of this.manualActive) {
            const rect = context.profile.roiOverrides[metric];
            metricRois[metric] = { ...metricRois[metric], searchRect: rect, textRect: rect, effectiveRect: rect,
                barRect: undefined, source: 'manual', status: 'adapted', mode: 'legacy', textMode: 'legacy', barMode: 'legacy' };
        }
        if (this.activeRecognitionMetrics.has('mapName') && !this.unlocatedMetrics.has('mapName')
            && this.preset.ocr.some(definition => definition.metric === 'mapName')
            && context.capturedAt > this.mapWatchAt
            && (!context.navigationMapSampling || context.capturedAt - this.mapWatchAt >= 950)) {
            const repaired = this.fixedLayoutProfile && this.ui.repairAutomaticMapRect(frame, dimensions.width, dimensions.height, this.fixedLayoutProfile);
            if (repaired)
                metricRois.mapName = { ...metricRois.mapName, searchRect: repaired, textRect: repaired, effectiveRect: repaired };
            const current = (this.ui.mapPixels ?? mapLinePixels)(prepareOcrImage(frame, dimensions.width, dimensions.height, metricRois.mapName.searchRect).source);
            if ((this.ui.mapChanged ?? mapLineChanged)(this.mapWatchImage, current)) {
                // A clear map after a fade needs its own opportunities, even while the
                // review opened by the blank transition frame is still pending.
                this.mapUrgentRemaining = 2;
                this.mapNameConsensus.imageChanged(context.capturedAt);
                this.mapFrameChanged = true;
            }
            this.mapWatchImage = current;
            this.mapWatchAt = context.capturedAt;
        }
        const barValues = new Map();
        const mesosRecognitionActive = this.activeRecognitionMetrics.has('mesos') && !this.unlocatedMetrics.has('mesos');
        const inventoryDetection = mesosRecognitionActive
            ? this.manualMesos ? { state: 'visible', confidence: 1, layout: null } : this.ui.detectInventory(layout, dimensions.width, dimensions.height, metricRois.mesos.searchRect, context.profile)
            : { state: 'hidden', confidence: 0, layout: null };
        // A manual GCW crop authorizes OCR; it is not inventory visibility evidence.
        const mesosContinuity = this.manualMesos && mesosRecognitionActive
            ? { state: 'visible', continuityId: this.mesosContinuityId, changed: this.mesosVisibility !== 'visible' }
            : this.mesosContinuity.observe(inventoryDetection.state);
        const inventory = { ...inventoryDetection, state: mesosContinuity.state };
        const mesosVisible = mesosContinuity.state === 'visible';
        if (mesosContinuity.changed) {
            this.mesosVisibility = mesosContinuity.state;
            this.mesosContinuityId = mesosContinuity.continuityId;
            this.clearMesosRecognitionState();
            this.mesosConfirmationPending = mesosVisible;
            this.mesosConfirmationSourceAt = -Infinity;
        }
        if (mesosRecognitionActive && !mesosVisible) {
            this.ocrCache.delete('mesos');
            if (inventory.state === 'hidden' || this.ocrDiagnostics.get('mesos')?.status === 'source-hidden') {
                this.ocrDiagnostics.set('mesos', {
                    status: inventory.state === 'hidden' ? 'source-hidden' : 'confirming',
                    ...(inventory.failureReason ? { failureReason: inventory.failureReason } : {}),
                    capturedAt: context.capturedAt,
                });
            }
        }
        for (const bar of this.preset.bars) {
            if (this.manualActive.has(bar.metric))
                continue;
            if (!this.activeRecognitionMetrics.has(bar.metric) || this.unlocatedMetrics.has(bar.metric))
                continue;
            const cached = this.barCache.get(bar.metric);
            const intervalMs = effectiveMetricRecognitionIntervalMs(context.profile.recognition, bar.metric);
            if (cached && context.capturedAt - cached.capturedAt < intervalMs) {
                barValues.set(bar.metric, cached);
                continue;
            }
            const metricRoi = metricRois[bar.metric];
            const savedRegion = this.fixedLayoutProfile?.autoRois?.[bar.metric];
            if (this.fixedLayoutProfile && (!savedRegion?.barRect
                || !this.ui.validBar(frame, dimensions.width, dimensions.height, bar.metric, savedRegion))) {
                const missing = { ratio: null, confidence: 0, capturedAt: context.capturedAt };
                this.unverifiedBars.add(bar.metric);
                this.barCache.set(bar.metric, missing);
                this.barHistory.delete(bar.metric);
                barValues.set(bar.metric, missing);
                continue;
            }
            this.unverifiedBars.delete(bar.metric);
            const fallbackBarRect = composeRect(metricRoi.searchRect, bar.barWithinRoi);
            const barRect = metricRoi.barRect ?? fallbackBarRect;
            const calibrated = context.profile.colorCalibration[bar.metric];
            let analysis = this.smoothBar(bar.metric, analyzeColorBarFromSource(frame, dimensions.width, dimensions.height, barRect, calibrated ? [calibrated] : bar.colors, bar.tolerance), context.capturedAt);
            if (metricRoi.barMode === 'adaptive' && analysis.ratio === null) {
                const legacy = this.smoothBar(bar.metric, analyzeColorBarFromSource(frame, dimensions.width, dimensions.height, fallbackBarRect, calibrated ? [calibrated] : bar.colors, bar.tolerance), context.capturedAt);
                if (legacy.ratio !== null) {
                    analysis = legacy;
                    this.adaptiveRois.markLegacySuccess(bar.metric, context.capturedAt, 'bar');
                    metricRois[bar.metric] = this.resolveMetricRoi(bar.metric, metricRoi.searchRect, metricRoi.source);
                }
                else {
                    this.adaptiveRois.markAdaptiveFailure(bar.metric, context.capturedAt, 'bar');
                }
            }
            else if (metricRoi.barMode === 'adaptive') {
                this.adaptiveRois.markAdaptiveSuccess(bar.metric, context.capturedAt, 'bar');
            }
            else if (analysis.ratio === null) {
                this.adaptiveRois.markLegacyFailure(bar.metric, context.capturedAt, 'bar');
            }
            if (bar.metric === 'exp'
                && cached?.ratio !== null
                && cached?.ratio !== undefined
                && analysis.ratio !== null
                && Math.abs(analysis.ratio - cached.ratio) >= EXP_BAR_REFRESH_DELTA) {
                this.requestExpOcr();
                if (analysis.ratio < cached.ratio)
                    this.requestMetrics(['level', 'exp']);
            }
            this.barCache.set(bar.metric, analysis);
            if (bar.metric === 'exp')
                this.observeExpBarRecovery(analysis, context.capturedAt);
            barValues.set(bar.metric, analysis);
        }
        if (context.mode === 'settlement') {
            this.priorityOcrTasks += 1;
            try {
                await this.runSettlementOcr(frame, dimensions, metricRois, context.capturedAt, context.profile.recognition.ocrChangeThreshold, context.profile.recognition, inventory.state, this.mesosContinuityId, context.requestedMetrics ?? ['level', 'exp'], context.signal);
            }
            finally {
                this.priorityOcrTasks = Math.max(0, this.priorityOcrTasks - 1);
            }
        }
        const onExpCompleted = (this.preset.id === 'mxdc' || this.preset.id === 'artale' || this.preset.id === 'gcw') && context.mode !== 'settlement'
            && this.samplingIntervalMs < 2000 && !diagnosticMetric ? context.onExpCompleted : undefined;
        const onResourceCompleted = this.preset.id === 'mxdc' && context.mode !== 'settlement'
            && this.samplingIntervalMs < 2000 && !diagnosticMetric ? context.onResourceCompleted : undefined;
        const onMesosCompleted = context.mode !== 'settlement' && this.samplingIntervalMs < 2000
            && !diagnosticMetric ? context.onMesosCompleted : undefined;
        const onNavigationMapReading = context.onNavigationMapReading;
        const scheduleOcr = () => {
            if (context.mode !== 'settlement' && !this.ocrTask && !this.ocrEngine.busy && this.priorityOcrTasks === 0 && this.recoveryBackoff.ready()) {
                const forcedMetric = this.selectNextOcrMetric(context.capturedAt, context.profile.recognition, inventory.state, diagnosticMetric, context.navigationMapSampling, Date.now());
                if (forcedMetric === 'exp')
                    this.lastExpPriorityAt = context.capturedAt;
                this.startScheduledOcr(frame, dimensions, metricRois, context.capturedAt, context.profile.recognition.ocrChangeThreshold, context.profile.recognition, inventory.state, this.mesosContinuityId, diagnosticMetric, forcedMetric, context.onOcrIdle ? () => context.onOcrIdle(this.ocrEngine) : undefined, onExpCompleted, onResourceCompleted, onMesosCompleted, onNavigationMapReading, context.retainFrame);
            }
        };
        // A whole extra processing period costs 2–4 seconds at low cadence.
        // Deliver this bounded OCR job now so admission can request confirmation
        // before the next job is selected. Faster tiers keep asynchronous delivery.
        const deliverCurrentOcr = context.mode !== 'settlement' && this.samplingIntervalMs >= 2000 && !diagnosticMetric;
        if (deliverCurrentOcr) {
            scheduleOcr();
            await this.waitForIdle();
        }
        const exp = this.expReading(barValues.get('exp'), context.capturedAt, context.profile.recognition);
        this.syncExpDiagnostic(exp, context.capturedAt);
        const rawLevel = this.numericReading('level', context.capturedAt);
        const level = this.levelResolver.resolve(rawLevel, exp);
        if (rawLevel.availability === 'available'
            && (level.availability === 'unavailable' || level.value !== rawLevel.value)) {
            this.queueRecognitionRetry('level', context.capturedAt);
            this.syncPendingLevelDiagnostic(rawLevel, level, context.mode === 'settlement');
        }
        else if (!this.levelResolver.isConfirmationPending) {
            const progress = this.levelResolver.progress;
            const diagnostic = this.ocrDiagnostics.get('level'), completion = this.ocrCompletions.get('level');
            if (level.value !== null && rawLevel.value === level.value && progress) {
                if (diagnostic)
                    this.ocrDiagnostics.set('level', { ...diagnostic, status: 'ready',
                        confirmedSamples: progress.target, targetSamples: progress.target, acceptedValue: level.value });
                if (completion)
                    this.ocrCompletions.set('level', { ...completion, status: 'ready',
                        ...(completion.reviewMinimumConfidence !== undefined ? { levelConfirmationMode: progress.mode } : {}) });
            }
            this.clearRecognitionRetry('level');
            this.pendingLevelDiagnostic = null;
            this.levelConfirmationEnhancementIndex = null;
        }
        this.latestResolvedLevel = level;
        const expExactCandidate = this.takeExpExactCandidate(level, context.capturedAt);
        const expExactEvidence = this.takeExpExactEvidence(level, context.capturedAt);
        const mesos = mesosVisible
            ? this.numericReading('mesos', context.capturedAt)
            : unavailable(context.capturedAt);
        if (!deliverCurrentOcr)
            scheduleOcr();
        const gcwPercent = this.preset.id === 'gcw' && !diagnosticMetric
            && this.ocrCache.get('exp')?.value?.percentageOnly;
        const canQueueGcwPercent = gcwPercent && this.ocrTask?.metric !== 'exp'
            && context.capturedAt - (this.lastMetricScheduledAt.get('exp') ?? -Infinity)
                >= Math.max(this.samplingIntervalMs, effectiveMetricRecognitionIntervalMs(context.profile.recognition, 'exp'));
        const defaultExpWork = this.samplingIntervalMs >= 1000 && this.samplingIntervalMs < 2000
            && (this.ocrTask?.metric === 'exp' || this.expRecoveryAfter !== null || this.classicExpDeadlineNear(Date.now(), diagnosticMetric));
        if (context.mode !== 'settlement' && this.samplingIntervalMs < 2000 && this.ocrTask && !context.signal?.aborted
            && context.capturedAt > (this.pendingOcrCapture?.capturedAt ?? -Infinity)
            && (canQueueGcwPercent && this.selectNextOcrMetric(context.capturedAt, context.profile.recognition, inventory.state, diagnosticMetric, context.navigationMapSampling) === 'exp'
                || defaultExpWork && context.capturedAt > this.ocrTask.capturedAt
                || (this.mapUrgentRemaining > 0 || this.mapNameConsensus.needsRetry(context.capturedAt))
                    && this.activeRecognitionMetrics.has('mapName') && !this.unlocatedMetrics.has('mapName')
                    && this.preset.ocr.some(definition => definition.metric === 'mapName')
                    && (this.ocrTask.metric === 'exp'
                        || this.selectNextOcrMetric(context.capturedAt, context.profile.recognition, inventory.state, diagnosticMetric, context.navigationMapSampling) === 'mapName'))) {
            // Own only the latest already-sampled frame while inference is busy.
            // EXP recovery requires a newer frame; retain the existing same-frame map
            // opportunity after EXP. Normal fairness decides whether it is used.
            const pixels = context.retainFrame ? frame : drawSourceToImageData(frame, dimensions.width, dimensions.height, undefined, 'ocr-retain');
            this.pendingOcrCapture?.release?.();
            const recognition = context.profile.recognition, continuityId = this.mesosContinuityId;
            this.pendingOcrCapture = { release: context.retainFrame?.(), runId: this.ocrTask.id, capturedAt: context.capturedAt,
                queuedAt: Date.now(), maximumAgeMs: Math.max(5000, 3 * (context.samplingIntervalMs ?? 0)),
                start: () => {
                    if (context.signal?.aborted)
                        return false;
                    const now = Date.now();
                    const metric = this.selectNextOcrMetric(context.capturedAt, recognition, inventory.state, diagnosticMetric, context.navigationMapSampling, now);
                    const expRecovery = defaultExpWork && this.expRecoveryAfter !== null && context.capturedAt > this.expRecoveryAfter;
                    const fairnessTurn = metric !== null && metric !== 'exp' && this.lowCadenceExpTurns >= 2
                        && this.classicExpDeadlineNear(now, diagnosticMetric, metric);
                    if (metric !== 'mapName' && !fairnessTurn && !(metric === 'exp' && (expRecovery
                        || (this.preset.id === 'mxdc' || this.preset.id === 'artale' || canQueueGcwPercent) && context.capturedAt > (this.lastMetricScheduledAt.get('exp') ?? -Infinity)
                            && this.metricReachedRegularInterval('exp', context.capturedAt, recognition))))
                        return false;
                    if (metric === 'exp')
                        this.lastExpPriorityAt = context.capturedAt;
                    this.startScheduledOcr(pixels, dimensions, metricRois, context.capturedAt, recognition.ocrChangeThreshold, recognition, inventory.state, continuityId, diagnosticMetric, metric, context.onOcrIdle ? () => context.onOcrIdle(this.ocrEngine) : undefined, onExpCompleted, onResourceCompleted, onMesosCompleted, onNavigationMapReading, context.retainFrame);
                    return true;
                } };
        }
        return {
            capturedAt: context.capturedAt,
            ...(!this.manualMesos ? { mesosContinuityId: this.mesosContinuityId,
                sourceObservation: {
                    samplingIntervalMs: context.samplingIntervalMs ?? 0,
                    mesosVisibility: inventory.state,
                },
            } : {}),
            ...(this.manualConfigured || this.preset.id === 'gcw' ? { metricSourceIds: {
                    ...Object.fromEntries(attributeMetrics.map(metric => [metric, `${this.manualActive.has(metric) ? 'manual' : 'hud'}:${this.manualSourceVersions[metric] ?? 0}`])),
                    ...(this.preset.id === 'gcw' ? { mesos: `mesos:${this.regionEpoch}` } : {}),
                } } : {}),
            level,
            exp,
            expPercentCandidate: this.takeExpPercentCandidate(level, context.capturedAt),
            ...(expExactCandidate ? { expExactCandidate } : {}),
            ...(expExactEvidence ? { expExactEvidence } : {}),
            hp: this.resourceReading('hp', barValues.get('hp'), context.capturedAt, context.profile.recognition),
            mp: this.resourceReading('mp', barValues.get('mp'), context.capturedAt, context.profile.recognition),
            mesos,
            mapName: this.textReading('mapName', context.capturedAt),
            jobName: this.textReading('jobName', context.capturedAt),
            diagnostics: {
                hudConfidence: ['hp', 'mp', 'exp'].some(metric => this.unlocatedMetrics.has(metric)) ? 0 : 1,
                processingMs: performance.now() - startedAt,
                metrics: this.metricDiagnostics(level, inventory.state, context.capturedAt),
                ...(this.lastOcrError ? { rejectedReason: this.lastOcrError } : {}),
            },
        };
    }
    dispose() {
        const hadActiveOcrTask = this.ocrTask !== null || this.priorityOcrTasks > 0;
        this.disposed = true;
        this.ocrRunId += 1;
        this.ocrTask = null;
        this.clearContinuityState();
        if (hadActiveOcrTask)
            void this.ocrEngine.recover();
    }
    clearContinuityState(adaptiveMetricToReset) {
        this.latestResolvedLevel = null;
        this.classicLevelStarts = [];
        this.classicLevelYieldPending = false;
        this.classicExpVerifier.reset();
        this.classicExpVerification = null;
        this.sessionMapRefreshPending = false;
        this.manualPending.clear();
        this.manualActive.clear();
        this.manualSourceIds = {};
        this.manualSourceVersions = {};
        this.manualConfigured = false;
        this.regionEpoch++;
        this.ocrCache.clear();
        this.ocrSchedule.clear();
        this.barCache.clear();
        this.barHistory.clear();
        this.unverifiedBars.clear();
        this.mapNameConsensus.reset();
        this.pendingOcrCapture?.release?.();
        this.pendingOcrCapture = null;
        this.mapWatchImage = null;
        this.mapWatchAt = -Infinity;
        this.mapFrameChanged = false;
        this.mapUrgentRemaining = 2;
        this.consecutiveMapTasks = 0;
        this.lastNonMapScheduledMetric = null;
        this.expFallbackYieldedToMap = false;
        this.jobNameResolver.reset();
        this.levelResolver.reset();
        this.pendingLevelDiagnostic = null;
        this.levelConfirmationEnhancementIndex = null;
        this.ocrCompletions.clear();
        this.ocrDiagnostics.clear();
        this.adaptiveRois.reset(adaptiveMetricToReset);
        this.latestMetricRois = null;
        this.enhancementCursors.clear();
        this.ocrCursor = 0;
        this.expOcrRequestVersion = 0;
        this.expOcrCompletedVersion = 0;
        this.lastExpPriorityAt = -Infinity;
        this.expRecoveryAfter = null;
        this.lastCompleteExpAt = -Infinity;
        this.lastAdmittedExpAt = -Infinity;
        this.resetClassicTimings();
        this.expAdmissionRecoveryAfter = null;
        this.lowCadenceMapTurns = 0;
        this.lowCadenceLevelTurns = 0;
        this.lowCadenceExpTurns = 0;
        this.lastScheduledMetric = null;
        this.lastMetricScheduledAt.clear();
        this.lastStart.clear();
        this.delayedUntil = 0;
        this.priorityMetrics.length = 0;
        this.confirmationMetrics.length = 0;
        this.recognitionRetryBursts.clear();
        this.pendingExpConflict = null;
        this.latestExpExactCandidate = null;
        this.expBarQuarantined = false;
        this.expBarRecoveryCount = 0;
        this.sessionStartPriorityPrepared = false;
        this.minimumSessionSourceAt = 0;
        this.mesosVisibility = 'hidden';
        this.mesosContinuity.reset();
        this.mesosContinuityId = 0;
        this.resetMesosPriority();
        this.lastOcrError = undefined;
    }
    clearMesosRecognitionState() {
        this.ocrCache.delete('mesos');
        this.ocrSchedule.delete('mesos');
        this.ocrCompletions.delete('mesos');
        this.ocrDiagnostics.delete('mesos');
        this.enhancementCursors.delete('mesos');
        this.lastMetricScheduledAt.delete('mesos');
        this.removeQueuedMetric(this.priorityMetrics, 'mesos');
        this.removeQueuedMetric(this.confirmationMetrics, 'mesos');
    }
    clearMetricRuntimeState(metric) {
        if (metric === 'exp') {
            this.classicExpVerifier.reset();
            this.classicExpVerification = null;
            this.resetClassicTimings();
        }
        if (isAttributeMetric(metric))
            this.manualPending.delete(metric);
        this.ocrCache.delete(metric);
        this.ocrSchedule.delete(metric);
        this.ocrCompletions.delete(metric);
        this.ocrDiagnostics.delete(metric);
        this.enhancementCursors.delete(metric);
        this.lastMetricScheduledAt.delete(metric);
        this.recognitionRetryBursts.delete(metric);
        this.removeQueuedMetric(this.priorityMetrics, metric);
        this.removeQueuedMetric(this.confirmationMetrics, metric);
        this.adaptiveRois.reset(metric);
        if (metric === 'hp' || metric === 'mp' || metric === 'exp') {
            this.barCache.delete(metric);
            this.barHistory.delete(metric);
            this.unverifiedBars.delete(metric);
            if (metric === 'exp')
                this.expFallbackYieldedToMap = false;
        }
        if (metric === 'mapName') {
            this.pendingOcrCapture?.release?.();
            this.pendingOcrCapture = null;
            this.mapNameConsensus.reset();
            this.mapWatchImage = null;
            this.mapWatchAt = -Infinity;
            this.mapFrameChanged = false;
            this.mapUrgentRemaining = 2;
            this.consecutiveMapTasks = 0;
        }
        if (metric === 'jobName')
            this.jobNameResolver.reset();
        if (metric === 'level') {
            this.levelResolver.reset();
            this.latestResolvedLevel = null;
            this.classicLevelStarts = [];
            this.classicLevelYieldPending = false;
            this.pendingLevelDiagnostic = null;
            this.levelConfirmationEnhancementIndex = null;
        }
        if (metric === 'mesos') {
            this.mesosVisibility = 'hidden';
            this.resetMesosPriority();
            this.mesosContinuity.relocate();
            this.mesosContinuityId += 1;
        }
    }
    removeQueuedMetric(queue, metric) {
        let index = queue.indexOf(metric);
        while (index >= 0) {
            queue.splice(index, 1);
            index = queue.indexOf(metric);
        }
    }
    smoothBar(metric, reading, capturedAt) {
        if (reading.ratio === null)
            return { ...reading, capturedAt };
        const history = [...(this.barHistory.get(metric) ?? []), reading.ratio].slice(-3);
        this.barHistory.set(metric, history);
        const sorted = [...history].sort((a, b) => a - b);
        return { ratio: sorted[Math.floor(sorted.length / 2)] ?? reading.ratio, confidence: reading.confidence, capturedAt };
    }
    metricRois(hud, overrides) {
        const resolved = Object.fromEntries(Object.entries(this.preset.roi).map(([metric, rect]) => {
            const key = metric;
            const definition = this.preset.ocr.find((entry) => entry.metric === key);
            const presetRect = definition?.space === 'frame' ? rect : composeRect(hud, rect);
            const saved = this.fixedLayoutProfile?.autoRois?.[key];
            const source = overrides[key] ? 'manual' : 'preset';
            if (this.fixedLayoutProfile) {
                const searchRect = overrides[key]
                    ?? saved?.textRect
                    ?? (saved ? this.ui.compactTextRect(key, saved.rect, saved.barRect) : presetRect);
                const barRect = saved?.barRect;
                return [key, {
                        searchRect, textRect: searchRect, ...(barRect ? { barRect } : {}), effectiveRect: searchRect,
                        status: saved || overrides[key] ? 'adapted' : 'searching', mode: 'legacy', textMode: 'legacy', barMode: 'legacy',
                        source, confidence: saved?.confidence ?? (overrides[key] ? 1 : 0), updatedAt: null,
                    }];
            }
            const searchRect = overrides[key] ?? saved?.rect ?? presetRect;
            return [key, this.resolveMetricRoi(key, searchRect, source)];
        }));
        this.latestMetricRois = resolved;
        return resolved;
    }
    resolveMetricRoi(metric, searchRect, source) {
        const bar = this.preset.bars.find((entry) => entry.metric === metric);
        const fallbackBarRect = bar ? composeRect(searchRect, bar.barWithinRoi) : undefined;
        return this.adaptiveRois.resolve(metric, searchRect, source, fallbackBarRect);
    }
    observeAdaptiveBar(frame, dimensions, metric, value, roi, capturedAt, targets, deferredSource) {
        if (this.fixedLayoutProfile)
            return;
        const bar = this.preset.bars.find((entry) => entry.metric === metric);
        if (!bar)
            return;
        const ratio = adaptiveValueRatio(value);
        const fallbackRect = composeRect(roi.searchRect, bar.barWithinRoi);
        const localCandidate = deferredSource
            ? detectRatioBarRect(deferredSource.image, { x: 0, y: 0, width: 1, height: 1 }, relativeRect(fallbackRect, deferredSource.bounds), targets, bar.tolerance, ratio, capturedAt)
            : null;
        const candidate = localCandidate
            ? { ...localCandidate, rect: composeRect(deferredSource.bounds, localCandidate.rect) }
            : deferredSource
                ? null
                : detectRatioBarRectFromSource(frame, dimensions.width, dimensions.height, roi.searchRect, fallbackRect, targets, bar.tolerance, ratio, capturedAt);
        if (candidate)
            this.adaptiveRois.observeBar(metric, roi.searchRect, roi.source, candidate);
    }
    resourceBarForOcr(metric, frame, dimensions, roi, capturedAt) {
        if (metric !== 'hp' && metric !== 'mp')
            return undefined;
        if (this.fixedLayoutProfile) {
            const region = this.fixedLayoutProfile.autoRois?.[metric];
            if (!region?.barRect || !this.ui.validBar(frame, dimensions.width, dimensions.height, metric, region))
                return undefined;
        }
        const cached = this.barCache.get(metric);
        if (cached?.capturedAt === capturedAt)
            return { ...cached };
        const definition = this.preset.bars.find(bar => bar.metric === metric);
        if (!definition)
            return undefined;
        const fallback = composeRect(roi.searchRect, definition.barWithinRoi);
        let result = analyzeColorBarFromSource(frame, dimensions.width, dimensions.height, roi.barRect ?? fallback, this.barTargets(metric), definition.tolerance);
        if (result.ratio === null && roi.barMode === 'adaptive') {
            result = analyzeColorBarFromSource(frame, dimensions.width, dimensions.height, fallback, this.barTargets(metric), definition.tolerance);
        }
        return { ...result, capturedAt };
    }
    adaptiveTextHasMetricEvidence(metric, value, capturedAt, bar) {
        if (metric !== 'hp' && metric !== 'mp')
            return true;
        const valueRatio = adaptiveValueRatio(value);
        return valueRatio !== null
            && bar?.ratio !== null
            && bar?.ratio !== undefined
            && capturedAt === bar.capturedAt
            && Math.abs(valueRatio - bar.ratio) <= RESOURCE_RATIO_TOLERANCE;
    }
    resetClassicTimings() {
        this.recentClassicExpTaskMs.length = this.recentClassicExpQueueMs.length = 0;
        this.classicTaskCostMs.clear();
    }
    classicExpDeadlineNear(now, diagnosticMetric, next) {
        if (this.preset.id !== 'mxdc' || diagnosticMetric || this.samplingIntervalMs < 1000 || this.samplingIntervalMs >= 2000
            || !Number.isFinite(this.lastAdmittedExpAt) || !this.recentClassicExpTaskMs.length
            || !this.activeRecognitionMetrics.has('exp') || this.unlocatedMetrics.has('exp'))
            return false;
        const queue = Math.max(this.samplingIntervalMs, ...this.recentClassicExpQueueMs);
        const otherMs = next ? this.classicTaskCostMs.get(next) ?? 0 : 0;
        const budgetMs = Math.max(...this.recentClassicExpTaskMs) + queue + otherMs;
        return now + budgetMs >= this.lastAdmittedExpAt + CLASSIC_EXP_FRESHNESS_MS;
    }
    selectNextOcrMetric(capturedAt, recognition, mesosVisibility, diagnosticMetric, navigationMapSampling = false, now = capturedAt) {
        const definitions = this.preset.ocr.filter((definition) => (this.activeRecognitionMetrics.has(definition.metric)
            && !this.unlocatedMetrics.has(definition.metric)
            && (definition.metric !== 'mesos'
                || mesosVisibility === 'visible'
                || (mesosVisibility === 'uncertain' && diagnosticMetric === 'mesos'))));
        const runnable = new Set(definitions.map((definition) => definition.metric));
        const urgentNavigation = navigationMapSampling && this.mapFrameChanged && this.consecutiveMapTasks < 2 && runnable.has('mapName')
            && this.metricReachedRegularInterval('mapName', capturedAt, recognition);
        const classicDefault = this.preset.id === 'mxdc' && !diagnosticMetric
            && this.samplingIntervalMs >= 1000 && this.samplingIntervalMs < 2000;
        const oldestOther = classicDefault
            ? definitions.filter(d => d.metric !== 'exp' && this.metricReachedRegularInterval(d.metric, capturedAt, recognition))
                .sort((a, b) => (this.lastMetricScheduledAt.get(a.metric) ?? -Infinity) - (this.lastMetricScheduledAt.get(b.metric) ?? -Infinity))[0]
            : undefined;
        const expDeadlineNear = runnable.has('exp') && this.classicExpDeadlineNear(now, diagnosticMetric, urgentNavigation ? 'mapName' : oldestOther?.metric);
        if (urgentNavigation && !expDeadlineNear)
            return 'mapName';
        // Reserve two actual level starts per evidence window; failed reads must yield.
        const classicLevelDue = this.preset.id === 'mxdc' && !diagnosticMetric
            && runnable.has('level') && runnable.has('exp')
            && (this.latestResolvedLevel?.value == null || this.levelResolver.isConfirmationPending)
            && capturedAt - (this.lastMetricScheduledAt.get('level') ?? -Infinity)
                >= effectiveMetricRecognitionIntervalMs(recognition, 'level')
            && this.classicLevelStarts.filter(at => capturedAt - at < 15_000).length < 2
            && this.lastScheduledMetric !== 'level';
        if (classicLevelDue) {
            const other = this.classicLevelYieldPending && definitions
                .filter(d => d.metric !== 'exp' && d.metric !== 'level' && this.metricReachedRegularInterval(d.metric, capturedAt, recognition))
                .sort((a, b) => (this.lastMetricScheduledAt.get(a.metric) ?? -Infinity) - (this.lastMetricScheduledAt.get(b.metric) ?? -Infinity))[0];
            return other ? other.metric : 'level';
        }
        if (expDeadlineNear && this.metricReachedRegularInterval('exp', capturedAt, recognition)) {
            if (this.lowCadenceExpTurns >= 2 && oldestOther)
                return oldestOther.metric;
            return 'exp';
        }
        if (urgentNavigation)
            return 'mapName';
        const gcwReview = this.preset.id === 'gcw' && this.levelResolver.isConfirmationPending
            && (this.levelResolver.progress?.mode === 'gcw-review'
                || this.latestExpExactCandidate && this.latestResolvedLevel?.value == null && this.lastScheduledMetric !== 'level');
        // A level used for exact EXP or low-confidence review must finish its vote window.
        if (gcwReview && runnable.has('level') && (!diagnosticMetric || diagnosticMetric === 'level')
            && this.metricReachedRegularInterval('level', capturedAt, recognition))
            return 'level';
        const cachedExp = this.ocrCache.get('exp')?.value;
        const gcwPercent = this.preset.id === 'gcw' && cachedExp && typeof cachedExp === 'object'
            && 'percentageOnly' in cachedExp && cachedExp.percentageOnly;
        const gcwPercentLevelPending = gcwPercent && this.priorityMetrics.includes('level') && this.expAdmissionRecoveryAfter !== null
            && (this.ocrCache.get('level')?.capturedAt ?? -Infinity) < this.expAdmissionRecoveryAfter;
        const lastExpStart = this.lastMetricScheduledAt.get('exp');
        // A conflicting exact reading needs a second independent source before its vote expires.
        const pendingExact = this.preset.id === 'gcw' && this.pendingExpConflict?.entry;
        if (pendingExact && !diagnosticMetric && this.samplingIntervalMs < 2000 && runnable.has('exp')
            && this.lowCadenceExpTurns < 2 && capturedAt > pendingExact.capturedAt
            && capturedAt - pendingExact.capturedAt <= EXP_CONFLICT_CONFIRMATION_MS
            && this.metricReachedRegularInterval('exp', capturedAt, recognition))
            return 'exp';
        // A valid percentage needs fresh level evidence. A normal unchanged-level
        // refresh can be 20s apart, beyond the validator's 15s evidence window.
        if (gcwPercent && !diagnosticMetric && this.samplingIntervalMs < 2000 && runnable.has('level')
            && this.lastScheduledMetric !== 'level' && this.metricReachedRegularInterval('level', capturedAt, recognition)
            && (this.latestResolvedLevel?.value == null || capturedAt - this.latestResolvedLevel.capturedAt >= 10_000))
            return 'level';
        if (gcwPercent && !diagnosticMetric && this.samplingIntervalMs < 2000 && runnable.has('exp')
            && lastExpStart !== undefined && capturedAt - lastExpStart >= Math.max(this.expAdmissionRecoveryAfter === null ? 3000 : 2000, effectiveMetricRecognitionIntervalMs(recognition, 'exp'))
            && this.metricReachedRegularInterval('exp', capturedAt, recognition)) {
            return gcwPercentLevelPending && runnable.has('level') && this.lastScheduledMetric !== 'level' ? 'level' : 'exp';
        }
        const expOverdue = classicDefault && runnable.has('exp') && lastExpStart !== undefined
            && this.metricReachedRegularInterval('exp', capturedAt, recognition)
            && capturedAt - lastExpStart >= Math.max(3 * this.samplingIntervalMs, effectiveMetricRecognitionIntervalMs(recognition, 'exp'));
        const mapVote = this.mapNameConsensus.snapshot(capturedAt);
        const finishingMap = runnable.has('mapName') && this.lowCadenceMapTurns < 2
            && mapVote.state === 'confirming' && mapVote.confirmedSamples > 0
            && this.metricReachedRegularInterval('mapName', capturedAt, recognition);
        // Preserve bounded map confirmation, but slow EXP jobs must yield a turn.
        if (classicDefault && this.lastScheduledMetric === 'exp' && !finishingMap && oldestOther)
            return oldestOther.metric;
        if (expOverdue && !finishingMap)
            return 'exp';
        if (this.sessionMapRefreshPending && runnable.has('mapName'))
            return 'mapName';
        const mesosPriority = !diagnosticMetric && this.mesosConfirmationPending && runnable.has('mesos')
            && (capturedAt - this.mesosPriorityWindowAt >= 10_000 || this.mesosPriorityAttempts < 3)
            && this.metricReachedRegularInterval('mesos', capturedAt, recognition);
        if (!diagnosticMetric && this.mesosConfirmationPending && this.lastScheduledMetric === 'mesos') {
            const other = definitions
                .filter(d => d.metric !== 'mesos' && this.metricReachedRegularInterval(d.metric, capturedAt, recognition))
                .sort((a, b) => (this.lastMetricScheduledAt.get(a.metric) ?? -Infinity) - (this.lastMetricScheduledAt.get(b.metric) ?? -Infinity))[0];
            if (other)
                return other.metric;
        }
        if (mesosPriority)
            return 'mesos';
        // At a 2–4 second processing cadence, the usual two map turns plus
        // EXP/non-EXP alternation can exceed the 15 second evidence window.
        // Count map turns across EXP jobs and reserve alternate opportunities for
        // EXP. Only actual scheduled work moves these clocks; queued work cannot.
        if (this.samplingIntervalMs >= 2000 && !diagnosticMetric) {
            const due = definitions.map(d => d.metric).filter(metric => this.metricReachedRegularInterval(metric, capturedAt, recognition));
            const lastAt = (metric) => this.lastMetricScheduledAt.get(metric) ?? -Infinity;
            const others = due.filter(metric => metric !== 'exp').sort((a, b) => lastAt(a) - lastAt(b) || OCR_DEADLINE_TIE_ORDER[a] - OCR_DEADLINE_TIE_ORDER[b]);
            const expDue = due.includes('exp');
            const overdueNonMap = others.some(metric => metric !== 'mapName'
                && capturedAt >= this.metricDeadline(definitions.find(definition => definition.metric === metric), recognition));
            const pendingMap = this.mapNameConsensus.snapshot(capturedAt);
            const continueMap = others.includes('mapName') && this.lowCadenceMapTurns < 2
                && pendingMap.state === 'confirming' && pendingMap.confirmedSamples > 0;
            // Reserve a non-EXP turn if another two-second poll would put
            // the following percentage outside its 15s level evidence window.
            const refreshPercentLevel = gcwPercent && this.samplingIntervalMs === 2000
                && this.latestResolvedLevel?.value != null && capturedAt - this.latestResolvedLevel.capturedAt >= 12_000
                && !continueMap;
            const levelNeedsConfirmation = others.includes('level') && this.lowCadenceLevelTurns < 2
                && (this.confirmationMetrics.includes('level') || !this.ocrCache.has('level') || gcwPercentLevelPending || refreshPercentLevel);
            let selected = null;
            let reason = 'oldest-due';
            const expRetry = !levelNeedsConfirmation && this.lowCadenceExpTurns < 2 && (this.priorityMetrics.includes('exp')
                || this.confirmationMetrics.includes('exp') || this.expOcrRequestVersion > this.expOcrCompletedVersion
                || (this.latestExpExactCandidate?.capturedAt ?? -Infinity) < lastAt('exp'));
            if (this.lastScheduledMetric === null && others.includes('level')) {
                selected = 'level';
                reason = 'level-confirmation';
            }
            else if (continueMap && !levelNeedsConfirmation && (this.lastScheduledMetric === 'exp' || !expDue)) {
                // Another EXP retry or overdue field would expire the map's first valid vote.
                selected = 'mapName';
                reason = 'map-confirmation';
            }
            else if (expDue && (this.lastScheduledMetric !== 'exp' || expRetry || !others.length || capturedAt - lastAt('exp') >= 2 * this.samplingIntervalMs)) {
                selected = 'exp';
                reason = 'exp-opportunity';
            }
            else if (levelNeedsConfirmation) {
                selected = 'level';
                reason = 'level-confirmation';
            }
            else if (others.includes('mapName') && this.lowCadenceMapTurns < 2
                && !overdueNonMap
                && (this.mapUrgentRemaining > 0 || this.mapNameConsensus.isConfirmationPending(capturedAt))) {
                selected = 'mapName';
                reason = 'map-confirmation';
            }
            else {
                selected = others.find(metric => metric !== 'mapName' || this.lowCadenceMapTurns < 2) ?? (expDue ? 'exp' : others[0] ?? null);
            }
            for (const metric of due)
                if (metric !== selected)
                    this.markMetricQueued(metric, capturedAt);
            if (selected) {
                const previous = this.ocrDiagnostics.get(selected);
                this.ocrDiagnostics.set(selected, { ...previous, status: previous?.status ?? 'queued', capturedAt,
                    scheduling: { reason, cadenceMs: this.samplingIntervalMs, waitMs: Number.isFinite(lastAt(selected)) ? capturedAt - lastAt(selected) : 0 } });
            }
            return selected;
        }
        const urgentMap = runnable.has('mapName')
            && (this.mapUrgentRemaining > 0 || this.mapNameConsensus.isConfirmationPending(capturedAt))
            && this.metricReachedRegularInterval('mapName', capturedAt, recognition);
        const ordered = [];
        const append = (metric) => {
            if (metric && runnable.has(metric) && !ordered.includes(metric))
                ordered.push(metric);
        };
        if (urgentMap)
            append('mapName');
        for (const metric of this.priorityMetrics) {
            if (this.metricReachedRegularInterval(metric, capturedAt, recognition))
                append(metric);
        }
        if (diagnosticMetric && this.metricReachedRegularInterval(diagnosticMetric, capturedAt, recognition)) {
            append(diagnosticMetric);
        }
        for (const metric of [...this.confirmationMetrics]) {
            if (metric === 'mapName' && !this.mapNameConsensus.needsRetry(capturedAt)) {
                this.clearRecognitionRetry(metric);
                continue;
            }
            if (this.metricReachedRegularInterval(metric, capturedAt, recognition))
                append(metric);
        }
        const overdue = definitions
            .map((definition) => ({
            metric: definition.metric,
            dueAt: this.metricDeadline(definition, recognition),
        }))
            .filter((entry) => capturedAt >= entry.dueAt)
            .sort((left, right) => left.dueAt === right.dueAt
            ? OCR_DEADLINE_TIE_ORDER[left.metric] - OCR_DEADLINE_TIE_ORDER[right.metric]
            : left.dueAt - right.dueAt);
        for (const entry of overdue)
            append(entry.metric);
        const expPriorityIntervalMs = effectiveMetricRecognitionIntervalMs(recognition, 'exp');
        const expRefreshEligible = this.expOcrRequestVersion > this.expOcrCompletedVersion
            && capturedAt - this.lastExpPriorityAt >= expPriorityIntervalMs;
        if (expRefreshEligible)
            append('exp');
        // A confirmation must fit in its source-time window. Do not let the EXP
        // alternation replace it with an older, unrelated metric. Yield after two
        // map tasks so fades/noisy names cannot monopolize the shared OCR worker.
        const overdueDefaultExp = this.samplingIntervalMs >= 1000 && this.samplingIntervalMs < 2000
            && Number.isFinite(this.lastCompleteExpAt) && capturedAt - this.lastCompleteExpAt >= 8000;
        const recoveringDefaultExp = this.samplingIntervalMs >= 1000 && this.samplingIntervalMs < 2000
            && (this.expRecoveryAfter !== null && capturedAt > this.expRecoveryAfter || overdueDefaultExp);
        const mapHasHadRecoveryTurns = !diagnosticMetric && recoveringDefaultExp && this.lowCadenceMapTurns >= 2
            && capturedAt - this.lastCompleteExpAt >= 8000;
        if (this.consecutiveMapTasks >= 2 || mapHasHadRecoveryTurns) {
            for (const definition of definitions) {
                if (definition.metric !== 'mapName'
                    && this.metricReachedRegularInterval(definition.metric, capturedAt, recognition))
                    append(definition.metric);
            }
        }
        const yieldMap = (this.consecutiveMapTasks >= 2 || mapHasHadRecoveryTurns)
            && ordered.some(metric => metric !== 'mapName');
        // A visible GCW inventory needs a bounded opportunity even while EXP is
        // recovering. Oldest-non-EXP alternation otherwise puts the balance behind
        // every attribute and can delay it for 13 seconds at the default cadence.
        // Use actual OCR start times; queued/cached results cannot reset the wait.
        const boundedMesos = this.preset.id === 'gcw' && (!diagnosticMetric || diagnosticMetric === 'mesos')
            && this.samplingIntervalMs <= 1000 && mesosVisibility === 'visible'
            && effectiveMetricRecognitionIntervalMs(recognition, 'mesos') <= 1000
            && runnable.has('mesos');
        const mesosOpportunity = boundedMesos && this.metricReachedRegularInterval('mesos', capturedAt, recognition)
            && capturedAt - (this.lastMetricScheduledAt.get('mesos') ?? -Infinity) >= 3000;
        if (urgentMap && !yieldMap && !mesosOpportunity)
            return 'mapName';
        const eligible = yieldMap ? ordered.filter(metric => metric !== 'mapName') : ordered;
        const preferred = eligible[0] ?? null;
        if (!preferred)
            return null;
        const expPending = eligible.includes('exp');
        const waitingNonExp = eligible
            .filter((metric) => metric !== 'exp')
            .reduce((oldest, metric) => {
            if (oldest === null)
                return metric;
            const metricAt = this.lastMetricScheduledAt.get(metric) ?? -Infinity;
            const oldestAt = this.lastMetricScheduledAt.get(oldest) ?? -Infinity;
            return metricAt < oldestAt ? metric : oldest;
        }, null);
        let selected = preferred;
        const lastFairMetric = this.lastScheduledMetric === 'mapName'
            ? this.lastNonMapScheduledMetric ?? this.lastScheduledMetric : this.lastScheduledMetric;
        if (expPending && waitingNonExp) {
            if (lastFairMetric === 'exp')
                selected = waitingNonExp;
            else if (lastFairMetric !== null)
                selected = 'exp';
        }
        // Retry a failed default-tier read on a new sampling opportunity. Two
        // consecutive EXP jobs are the limit; urgent map confirmation above and
        // the oldest overdue non-EXP metric retain their turns.
        if (recoveringDefaultExp && !diagnosticMetric
            && expPending && (!waitingNonExp || this.lowCadenceExpTurns < 2)
            // With a reserved currency turn, retain the normal EXP/other alternation
            // instead of spending every remaining opportunity on failed EXP retries.
            && !(boundedMesos && waitingNonExp && lastFairMetric === 'exp')
            && (this.lastScheduledMetric === 'exp' || capturedAt - this.lastCompleteExpAt >= 8000))
            selected = 'exp';
        // GCW/Artale OCR EXP cannot be admitted until its level is confirmed.
        // Reserve the next eligible non-EXP turn for its second independent level
        // frame; oldest-first fairness otherwise defers this behind every resource.
        if ((this.preset.id === 'gcw' || this.preset.id === 'artale') && !diagnosticMetric && lastFairMetric === 'exp'
            && eligible.includes('level') && (this.levelResolver.isConfirmationPending || gcwPercentLevelPending))
            selected = 'level';
        if (mesosOpportunity)
            selected = 'mesos';
        for (const metric of ordered) {
            if (metric !== selected)
                this.markMetricQueued(metric, capturedAt);
        }
        return selected;
    }
    metricReachedRegularInterval(metric, capturedAt, recognition) {
        const definition = this.preset.ocr.find((entry) => entry.metric === metric);
        if (!definition)
            return false;
        const previous = this.ocrSchedule.get(metric);
        if (metric === 'level' && this.preset.id === 'mxdc') {
            return !previous || capturedAt - previous.checkedAt >= effectiveMetricRecognitionIntervalMs(recognition, metric);
        }
        if (metric === 'level' && this.samplingIntervalMs >= 2000 && this.confirmationMetrics.includes('level')) {
            return !previous || capturedAt > previous.checkedAt;
        }
        if (metric === 'exp' && this.samplingIntervalMs >= 2000 && this.expRecoveryAfter !== null) {
            return !previous || capturedAt > previous.checkedAt;
        }
        // An urgent follow-up needs a new source, not another full wall-clock
        // second. Capture jitter (e.g. 998 ms) must not skip the next independent
        // frame and add an entire sampling interval to confirmation.
        if (metric === 'mapName' && (this.mapFrameChanged || this.mapUrgentRemaining > 0
            || this.mapNameConsensus.isConfirmationPending(capturedAt))) {
            return !previous || capturedAt > previous.checkedAt;
        }
        if (isAttributeMetric(metric) && this.manualActive.has(metric) && this.ocrDiagnostics.get(metric)?.status === 'confirming')
            return !previous || capturedAt > previous.checkedAt;
        const configuredInterval = effectiveMetricRecognitionIntervalMs(recognition, metric);
        return !previous || capturedAt - previous.checkedAt >= configuredInterval;
    }
    metricDeadline(definition, recognition) {
        const previous = this.ocrSchedule.get(definition.metric);
        if (!previous)
            return -Infinity;
        const maxIntervalMs = metricRecognitionRefreshIntervalMs(recognition, definition.metric, definition.intervalMs, definition.maxIntervalMs ?? Math.max(definition.intervalMs * 4, 5_000));
        return previous.inferredAt + maxIntervalMs;
    }
    queueRecognitionRetry(metric, capturedAt) {
        if (!this.activeRecognitionMetrics.has(metric))
            return;
        const definition = this.preset.ocr.find((entry) => entry.metric === metric);
        if (!definition)
            return;
        if (metric === 'mapName') {
            if (this.mapNameConsensus.needsRetry(capturedAt)) {
                if (!this.confirmationMetrics.includes(metric))
                    this.confirmationMetrics.push(metric);
            }
            else
                this.clearRecognitionRetry(metric);
            return;
        }
        const previous = this.recognitionRetryBursts.get(metric);
        const windowMs = LEVEL_UP_EVIDENCE_MAX_AGE_MS;
        const burst = !previous || capturedAt - previous.startedAt > windowMs
            ? { attempts: 0, startedAt: capturedAt }
            : previous;
        const retryLimit = 1;
        if (burst.attempts >= retryLimit)
            return;
        this.recognitionRetryBursts.set(metric, { attempts: burst.attempts + 1, startedAt: burst.startedAt });
        if (!this.confirmationMetrics.includes(metric))
            this.confirmationMetrics.push(metric);
        this.markMetricQueued(metric, capturedAt);
    }
    clearRecognitionRetry(metric) {
        this.recognitionRetryBursts.delete(metric);
        const index = this.confirmationMetrics.indexOf(metric);
        if (index >= 0)
            this.confirmationMetrics.splice(index, 1);
    }
    consumeRecognitionRetry(metric) {
        const index = this.confirmationMetrics.indexOf(metric);
        if (index >= 0)
            this.confirmationMetrics.splice(index, 1);
    }
    markMetricQueued(metric, capturedAt) {
        if (!this.activeRecognitionMetrics.has(metric))
            return;
        const current = this.ocrDiagnostics.get(metric);
        if (current?.status === 'running')
            return;
        this.ocrDiagnostics.set(metric, {
            ...current,
            status: 'queued',
            capturedAt,
        });
    }
    startScheduledOcr(frame, dimensions, rois, capturedAt, changeThreshold, recognition, mesosVisibility, mesosContinuityId, diagnosticMetric, forcedMetric, onIdle, onExpCompleted, onResourceCompleted, onMesosCompleted, onNavigationMapReading, retainFrame) {
        const scheduledAt = performance.now();
        const sourceEpoch = this.regionEpoch;
        let completed = false;
        let idleOffered = false;
        const offerIdle = () => {
            if (idleOffered)
                return;
            idleOffered = true;
            try {
                onIdle?.();
            }
            catch { /* Optional inspection must not fail core OCR. */ }
        };
        const id = ++this.ocrRunId;
        const task = {
            id,
            startedAt: Date.now(),
            capturedAt,
            metric: forcedMetric,
            promise: Promise.resolve({ metric: null, status: 'skipped', exactExp: false }),
            expRequestVersion: this.expOcrRequestVersion,
        };
        this.ocrTask = task;
        const releaseFrame = retainFrame?.();
        const runCore = () => this.runOneOcr(frame, dimensions, rois, capturedAt, changeThreshold, recognition, mesosVisibility, mesosContinuityId, diagnosticMetric, forcedMetric, undefined, id, (metric) => {
            task.metric = metric;
            const previous = this.lastMetricScheduledAt.get(metric);
            const dueAt = previous === undefined ? capturedAt : Math.min(capturedAt, previous + effectiveMetricRecognitionIntervalMs(recognition, metric));
            this.lastStart.set(metric, { dueAt, startedAt: task.startedAt, sourceAt: capturedAt });
            if (metric === 'exp' && capturedAt - dueAt > Math.max(2000, 3 * this.samplingIntervalMs)) {
                this.delayedUntil = task.startedAt + Math.max(2000, 2 * this.samplingIntervalMs);
            }
            if (this.preset.id === 'mxdc' && metric === 'level') {
                this.classicLevelStarts = this.classicLevelStarts.filter(at => capturedAt - at < 15_000);
                this.classicLevelStarts.push(capturedAt);
                if (this.classicLevelStarts.length >= 2)
                    this.classicLevelYieldPending = true;
            }
            if (metric !== 'level' && metric !== 'exp')
                this.classicLevelYieldPending = false;
            this.lowCadenceExpTurns = metric === 'exp' ? this.lowCadenceExpTurns + 1 : 0;
            if (metric === 'level')
                this.lowCadenceLevelTurns += 1;
            else if (metric !== 'exp')
                this.lowCadenceLevelTurns = 0;
            if (metric === 'mapName') {
                this.sessionMapRefreshPending = false;
                this.mapUrgentRemaining = Math.max(0, this.mapUrgentRemaining - 1);
                this.consecutiveMapTasks += 1;
                this.lowCadenceMapTurns += 1;
            }
            else {
                if (metric !== 'exp')
                    this.lowCadenceMapTurns = 0;
                this.consecutiveMapTasks = 0;
                this.lastNonMapScheduledMetric = metric;
            }
            this.lastScheduledMetric = metric;
            this.lastMetricScheduledAt.set(metric, capturedAt);
            this.consumeRecognitionRetry(metric);
            if (metric === 'mesos' && this.mesosConfirmationPending) {
                if (capturedAt - this.mesosPriorityWindowAt >= 10_000) {
                    this.mesosPriorityWindowAt = capturedAt;
                    this.mesosPriorityAttempts = 0;
                }
                this.mesosPriorityAttempts = Math.min(3, this.mesosPriorityAttempts + 1);
            }
        }, offerIdle);
        const work = runCore().finally(releaseFrame);
        const guarded = this.withOcrTaskTimeout(work, task.startedAt);
        task.promise = guarded;
        const lifecycle = guarded
            .then(async (result) => {
            if (!this.ocrRunIsCurrent(id))
                return;
            this.checkOcrTaskDeadline(id);
            this.recoveryBackoff.success();
            this.lastOcrError = undefined;
            this.completePriorityMetric(result.metric);
            completed = true;
            if (this.preset.id === 'mxdc' && !diagnosticMetric && result.metric && result.status !== 'skipped'
                && sourceEpoch === this.regionEpoch && capturedAt >= this.minimumSessionSourceAt) {
                const duration = Math.max(0, Date.now() - task.startedAt);
                if (result.metric !== 'exp')
                    this.classicTaskCostMs.set(result.metric, duration);
                else if (result.exactExp || this.classicExpVerification?.capturedAt === capturedAt
                    && (this.classicExpVerification.result.attempts.length >= 2
                        || this.classicExpVerification.result.glyph === 'matched' || this.classicExpVerification.result.glyph === 'conflict')) {
                    this.recentClassicExpTaskMs.push(duration);
                    this.recentClassicExpQueueMs.push(Math.max(0, task.startedAt - capturedAt));
                    if (this.recentClassicExpTaskMs.length > 3)
                        this.recentClassicExpTaskMs.shift();
                    if (this.recentClassicExpQueueMs.length > 3)
                        this.recentClassicExpQueueMs.shift();
                }
            }
            if (onNavigationMapReading && result.metric === 'mapName' && result.status !== 'skipped' && sourceEpoch === this.regionEpoch
                && (!this.mapFrameChanged || this.mapWatchAt <= capturedAt)) {
                onNavigationMapReading({ name: result.navigationMapName ?? null, capturedAt });
            }
            if (onResourceCompleted && (result.metric === 'hp' || result.metric === 'mp')
                && result.status !== 'skipped' && sourceEpoch === this.regionEpoch) {
                const metric = result.metric, level = this.latestResolvedLevel ?? unavailable(capturedAt);
                await onResourceCompleted({ metric, capturedAt,
                    reading: this.resourceReading(metric, this.barCache.get(metric), Date.now(), recognition),
                    diagnostic: this.metricDiagnostics(level, this.mesosVisibility, capturedAt)[metric],
                    ...(this.manualConfigured ? { sourceId: `${this.manualActive.has(metric) ? 'manual' : 'hud'}:${this.manualSourceVersions[metric] ?? 0}` } : {}),
                });
            }
            if (onMesosCompleted && result.metric === 'mesos' && result.status !== 'skipped'
                && sourceEpoch === this.regionEpoch && mesosContinuityId === this.mesosContinuityId && this.mesosVisibility === 'visible') {
                const diagnostic = this.metricDiagnostics(this.latestResolvedLevel ?? unavailable(capturedAt), this.mesosVisibility, capturedAt).mesos;
                const reading = this.numericReading('mesos', capturedAt);
                await onMesosCompleted({ metric: 'mesos', capturedAt,
                    reading: reading.capturedAt === capturedAt ? reading : unavailable(capturedAt), diagnostic,
                    ...(!this.manualMesos ? { mesosContinuityId } : {}),
                    ...(this.preset.id === 'gcw' ? { sourceId: `mesos:${sourceEpoch}` } : {}), });
            }
            if (result.metric !== 'exp')
                return;
            if (result.status !== 'skipped')
                this.expFallbackYieldedToMap = false;
            if (result.status === 'ready' && (result.exactExp || result.percentageExp)) {
                this.expOcrCompletedVersion = Math.max(this.expOcrCompletedVersion, task.expRequestVersion);
            }
            else {
                this.ensureExpOcrRequestedAfter(task.expRequestVersion);
            }
            if (onExpCompleted && result.status !== 'skipped' && sourceEpoch === this.regionEpoch) {
                const level = this.latestResolvedLevel ?? unavailable(capturedAt);
                const deliveredAt = Date.now();
                const candidate = this.takeExpExactCandidate(level, deliveredAt);
                const evidence = this.ocrCache.get('exp')?.capturedAt === capturedAt
                    ? this.takeExpExactEvidence(level, deliveredAt) : null;
                const diagnostic = this.metricDiagnostics(level, this.mesosVisibility, capturedAt).exp;
                await onExpCompleted({ capturedAt,
                    exp: this.expReading(undefined, capturedAt, recognition), diagnostic,
                    expPercentCandidate: this.ocrCache.get('exp')?.capturedAt === capturedAt ? this.takeExpPercentCandidate(level, deliveredAt) : undefined,
                    ...(this.manualConfigured ? { sourceId: `${this.manualActive.has('exp') ? 'manual' : 'hud'}:${this.manualSourceVersions.exp ?? 0}` } : {}),
                    ...(candidate?.sourceAt === capturedAt ? { expExactCandidate: candidate } : {}),
                    ...(evidence?.sourceAt === capturedAt ? { expExactEvidence: evidence } : {}),
                });
            }
        })
            .catch((error) => {
            if (this.ocrTask?.id !== id || !this.ocrRunIsCurrent(id))
                return;
            if (classifyOcrError(error).code === 'cancelled')
                return;
            this.failOcrTask(task, capturedAt, error);
            this.lastOcrError = error instanceof Error ? `ocr: ${error.message}` : 'ocr: unavailable';
        })
            .finally(() => {
            if (this.ocrTask?.id !== id)
                return;
            const completedAt = Date.now();
            if (completedAt - task.startedAt > Math.max(2000, 2 * this.samplingIntervalMs)) {
                this.delayedUntil = Math.max(this.delayedUntil, completedAt + Math.max(2000, 2 * this.samplingIntervalMs));
            }
            this.ocrTask = null;
            const pending = this.pendingOcrCapture;
            this.pendingOcrCapture = null;
            if (completed && pending?.runId === id && this.ocrRunIsCurrent(id)
                && !this.ocrEngine.busy && this.priorityOcrTasks === 0
                && Date.now() - pending.queuedAt < pending.maximumAgeMs) {
                try {
                    if (pending.start())
                        return;
                }
                finally {
                    pending.release?.();
                }
            }
            else
                pending?.release?.();
            if (onIdle && !idleOffered && completed && this.ocrRunIsCurrent(id)
                && !this.ocrEngine.busy && this.priorityOcrTasks === 0) {
                const nextMetric = this.selectNextOcrMetric(capturedAt + performance.now() - scheduledAt, recognition, mesosVisibility, diagnosticMetric);
                if (!nextMetric)
                    offerIdle();
            }
        });
        // Idle includes publishing diagnostics and releasing the scheduled task.
        // Otherwise a caller awaiting the inference can lose the very next frame.
        task.promise = lifecycle.then(async () => {
            try {
                return await guarded;
            }
            catch {
                return { metric: task.metric, status: 'no-result', exactExp: false };
            }
        });
    }
    withOcrTaskTimeout(task, startedAt) {
        const finish = performanceDiagnostics.beginOperation('ocr-task', startedAt);
        let timeoutId;
        const timeout = new Promise((_, reject) => {
            timeoutId = setTimeout(() => {
                performanceDiagnostics.recognitionTimeout('ocr-task', startedAt, MXDC_OCR_TASK_TIMEOUT_MS, 'timer');
                reject(new MxdcOcrTaskTimeoutError());
            }, Math.max(0, MXDC_OCR_TASK_TIMEOUT_MS - (Date.now() - startedAt)));
        });
        return Promise.race([task, timeout]).then(result => {
            if (Date.now() - startedAt >= MXDC_OCR_TASK_TIMEOUT_MS) {
                performanceDiagnostics.recognitionTimeout('ocr-task', startedAt, MXDC_OCR_TASK_TIMEOUT_MS, 'completion');
                throw new MxdcOcrTaskTimeoutError();
            }
            finish();
            return result;
        }).catch(error => {
            finish(error instanceof MxdcOcrTaskTimeoutError ? 'timeout' : 'error');
            throw error;
        }).finally(() => {
            if (timeoutId !== undefined)
                clearTimeout(timeoutId);
        });
    }
    checkOcrTaskDeadline(id) {
        if (id !== undefined && this.ocrTask?.id === id && Date.now() - this.ocrTask.startedAt >= MXDC_OCR_TASK_TIMEOUT_MS) {
            performanceDiagnostics.recognitionTimeout('ocr-task', this.ocrTask.startedAt, MXDC_OCR_TASK_TIMEOUT_MS, 'completion');
            throw new MxdcOcrTaskTimeoutError();
        }
    }
    failOcrTask(task, capturedAt, error) {
        if (this.ocrTask?.id !== task.id || !this.ocrRunIsCurrent(task.id))
            return;
        if (this.ocrRunId === task.id)
            this.ocrRunId += 1;
        if (task.metric) {
            const roi = this.latestMetricRois?.[task.metric];
            if (roi?.textMode === 'adaptive') {
                if (this.adaptiveRois.markAdaptiveFailure(task.metric, capturedAt, 'text'))
                    this.ocrSchedule.delete(task.metric);
            }
            else {
                this.adaptiveRois.markLegacyFailure(task.metric, capturedAt, 'text');
            }
            if (task.metric === 'mapName') {
                this.mapNameConsensus.observe({ value: null, confidence: 0, capturedAt,
                    variantIndex: this.ocrDiagnostics.get('mapName')?.enhancementIndex ?? 0 }, 1);
                this.queueRecognitionRetry('mapName', capturedAt);
            }
            this.clearOcrMetric(task.metric, capturedAt);
            if (classifyOcrError(error).code === 'ocr-timeout') {
                const diagnostic = this.ocrDiagnostics.get(task.metric);
                this.ocrDiagnostics.set(task.metric, { ...diagnostic, failureReason: 'ocr-timeout' });
                const completion = this.ocrCompletions.get(task.metric);
                this.ocrCompletions.set(task.metric, { ...completion, failureReason: 'ocr-timeout' });
            }
        }
        this.completePriorityMetric(task.metric);
        if (task.metric === 'exp')
            this.ensureExpOcrRequestedAfter(task.expRequestVersion);
        this.handleOcrFailure(error);
    }
    handleOcrFailure(error) {
        const { code, resetEngine } = classifyOcrError(error);
        if (code === 'cancelled')
            return;
        const delay = this.recoveryBackoff.fail();
        performanceDiagnostics.error(code, delay);
        performanceDiagnostics.increment('recoveryBackoffs');
        if (resetEngine)
            void this.ocrEngine.recover().catch(() => undefined);
    }
    requestExpOcr() {
        this.expOcrRequestVersion += 1;
    }
    completePriorityMetric(metric) {
        if (metric === null)
            return;
        const index = this.priorityMetrics.indexOf(metric);
        if (index >= 0)
            this.priorityMetrics.splice(index, 1);
    }
    ensureExpOcrRequestedAfter(version) {
        if (this.expOcrRequestVersion <= version)
            this.expOcrRequestVersion = version + 1;
    }
    ocrRunIsCurrent(id, signal) {
        return !signal?.aborted && !this.disposed && (id === undefined || id === this.ocrRunId);
    }
    ocrRunCanComplete(id, signal) {
        if (!this.ocrRunIsCurrent(id, signal))
            return false;
        this.checkOcrTaskDeadline(id);
        return true;
    }
    async runOneOcr(frame, dimensions, rois, capturedAt, changeThreshold, recognition, mesosVisibility, mesosContinuityId, diagnosticMetric, forcedMetric = null, signal, runId, onMetric, onIdle) {
        const sourceEpoch = this.regionEpoch;
        const scheduledAt = Date.now();
        let attempt;
        const startedAt = performance.now(), attempts = [];
        const expInputs = [];
        const release = () => { if (attempt !== undefined)
            this.mapNameConsensus.endAttempt(attempt); };
        signal?.addEventListener('abort', release, { once: true });
        try {
            const result = await this.runOneOcrAttempt(frame, dimensions, rois, capturedAt, changeThreshold, recognition, mesosVisibility, mesosContinuityId, diagnosticMetric, forcedMetric, signal, runId, metric => {
                if (metric === 'mapName')
                    attempt = this.mapNameConsensus.beginAttempt(capturedAt, MXDC_OCR_TASK_TIMEOUT_MS);
                onMetric?.(metric);
            }, onIdle, () => attempt === undefined || this.mapNameConsensus.isAttemptCurrent(attempt), this.preset.id === 'gcw' ? value => { if (attempts.length < 4)
                attempts.push(value); } : undefined, (prepared, reading, method, recipe) => {
                if (this.preset.id === 'gcw') {
                    // Keep the complete primary input; split retries have their own text attempts.
                    if (!expInputs.length)
                        expInputs.push({ prepared, reading, method });
                    return;
                }
                if (this.preset.id !== 'artale' && (this.preset.id !== 'mxdc' || this.preset.remoteResources.ocrModels.recognition.name === OCR_TINY_RECOGNITION_MODEL.name) || expInputs.length >= 4)
                    return;
                expInputs.push({ prepared, reading, method });
                const value = reading ? parseExpText(reading.text).value : null;
                const failure = this.ocrFailureStatus(reading, value, recognition.minConfidence)
                    ?? (assessExpOcrQuality(value, reading?.text ?? '') !== 'exact' ? 'parse-failed' : undefined);
                attempts.push({ enhancementIndex: expInputs.length - 1,
                    ...(this.preset.id === 'artale' ? { selectionReason: `${recipe ?? 'artale-fallback'}:${method}` } : {}),
                    ...(expInputs.length === 1 ? { stage: 'primary' } : {}),
                    rawText: reading?.fullText ?? reading?.text ?? '', confidence: reading?.confidence,
                    durationMs: reading?.durationMs, status: failure ?? 'ready', failureReason: failure,
                    sourceRegion: prepared.sourceRect, detectedItems: reading?.detectedItems, acceptedItems: reading?.acceptedItems,
                    sourceWidth: prepared.source.width, sourceHeight: prepared.source.height,
                    processedWidth: prepared.processed.width, processedHeight: prepared.processed.height,
                    scale: prepared.transform.contentHeight / prepared.source.height });
            });
            if (this.preset.id === 'gcw' && (result.metric === 'exp'
                || result.metric === 'mesos' && this.recognitionDiagnosticMetric === 'mesos') && this.ocrRunCanComplete(runId, signal)
                && sourceEpoch === this.regionEpoch && capturedAt >= this.minimumSessionSourceAt && expInputs.length) {
                const completion = this.ocrCompletions.get(result.metric), primary = expInputs[0];
                if (completion?.capturedAt === capturedAt)
                    this.ocrCompletions.set(result.metric, { ...completion,
                        confidence: primary.reading?.confidence, minimumConfidence: recognition.minConfidence,
                        input: { roi: primary.prepared.source, source: primary.prepared.source, processed: primary.prepared.processed,
                            sourceRect: primary.prepared.sourceRect, method: primary.method,
                            ...(result.metric === 'mesos' ? { sourceId: `mesos:${sourceEpoch}`, calibrationRevision: sourceEpoch } : {}) } });
            }
            if ((this.preset.id === 'mxdc' || this.preset.id === 'artale') && result.metric === 'exp' && this.ocrRunCanComplete(runId, signal) && sourceEpoch === this.regionEpoch && capturedAt >= this.minimumSessionSourceAt && expInputs.length) {
                const completion = this.ocrCompletions.get('exp');
                const completed = completion?.capturedAt === capturedAt ? completion : undefined;
                const completedExact = completed && ['ready', 'confirming'].includes(completed.status)
                    && assessExpOcrQuality(parseExpText(completed.rawText).value, completed.rawText) === 'exact';
                const selected = completedExact
                    ? [...expInputs].reverse().find(input => (input.reading?.fullText ?? input.reading?.text ?? '') === completed.rawText) ?? expInputs.at(-1)
                    : expInputs.at(-1);
                const selectedIndex = expInputs.indexOf(selected);
                // The production selector can accept a unique complete row beside a
                // separate noise item. Its accepted text is more precise than fullText.
                if (result.exactExp)
                    attempts[selectedIndex] = { ...attempts[selectedIndex],
                        status: 'ready', failureReason: undefined, selectionReason: this.preset.id === 'artale'
                            ? `${attempts[selectedIndex].selectionReason}:complete-exp-row` : 'complete-exp-row' };
                const selectedAttempt = attempts[selectedIndex];
                const snapshot = { ...(completed ?? { rawText: selectedAttempt.rawText, capturedAt,
                        completedAt: Date.now(), status: selectedAttempt.status }),
                    ...(!completedExact ? { rawText: selectedAttempt.rawText } : {}),
                    ...(completed?.status === 'ready' && selectedAttempt.status !== 'ready' ? { status: selectedAttempt.status } : {}),
                    confidence: selected.reading?.confidence, minimumConfidence: recognition.minConfidence,
                    ...(selectedAttempt.status !== 'ready' ? { failureReason: selectedAttempt.status } : {}),
                    input: { roi: expInputs[0].prepared.source, source: selected.prepared.source,
                        processed: selected.prepared.processed, sourceRect: selected.prepared.sourceRect,
                        method: selected.method } };
                this.ocrCompletions.set('exp', snapshot);
                if (!completed) {
                    this.ocrDiagnostics.set('exp', { ...this.ocrDiagnostics.get('exp'), status: 'queued', capturedAt,
                        lastAttemptAt: capturedAt, rawText: snapshot.rawText, confidence: snapshot.confidence,
                        failureReason: selectedAttempt.status !== 'ready' ? selectedAttempt.status : undefined });
                }
            }
            if ((result.metric === 'exp' || result.metric === 'mesos') && this.ocrRunCanComplete(runId, signal) && sourceEpoch === this.regionEpoch) {
                const completion = this.ocrCompletions.get(result.metric);
                if (completion?.capturedAt === capturedAt) {
                    this.ocrCompletions.set(result.metric, { ...completion, scheduledAt, ...(attempts.length ? { attempts } : {}), totalDurationMs: performance.now() - startedAt });
                }
            }
            if (result.metric === 'exp' && this.preset.id === 'artale' && this.ocrRunCanComplete(runId, signal) && sourceEpoch === this.regionEpoch) {
                const completion = this.ocrCompletions.get('exp');
                if (completion?.capturedAt === capturedAt)
                    performanceDiagnostics.observeExpVerification(completion.attempts?.length ?? 0, completion.failureReason === 'ambiguous-exp' ? 'conflict' : result.status, performance.now() - startedAt);
            }
            if (result.metric === 'exp' && this.preset.id === 'mxdc' && this.ocrRunCanComplete(runId, signal)
                && sourceEpoch === this.regionEpoch && this.classicExpVerification?.capturedAt === capturedAt) {
                const verified = this.classicExpVerification.result;
                const completion = this.ocrCompletions.get('exp');
                if (completion?.capturedAt === capturedAt)
                    this.ocrCompletions.set('exp', { ...completion,
                        verification: { status: verified.status, inferenceCount: verified.attempts.length, recipes: verified.recipes,
                            source: this.manualActive.has('exp') ? 'manual' : 'auto', glyph: verified.glyph,
                            method: verified.glyph === 'matched' || verified.glyph === 'conflict' || verified.glyph === 'ocr-unreadable'
                                ? 'ocr-glyph' : 'dual-ocr' },
                        attempts: verified.attempts, scheduledAt, totalDurationMs: performance.now() - startedAt,
                        input: { roi: verified.roi, source: verified.input.source, processed: verified.input.processed,
                            sourceRect: verified.input.sourceRect, method: verified.method,
                            sourceId: this.manualActive.has('exp') ? `manual:${this.manualSourceVersions.exp ?? 0}` : `hud:${this.manualSourceVersions.exp ?? 0}`,
                            calibrationRevision: sourceEpoch } });
                performanceDiagnostics.observeExpVerification(verified.attempts.length, verified.status, performance.now() - startedAt);
            }
            if (result.metric === 'exp' && this.ocrRunCanComplete(runId, signal) && sourceEpoch === this.regionEpoch) {
                const complete = result.status === 'ready' && (result.exactExp || result.percentageExp);
                // Complete OCR does not finish an accounting review. Only feedback
                // from the unchanged admission filter can finish that recovery.
                this.expRecoveryAfter = complete && this.expAdmissionRecoveryAfter === null ? null : capturedAt;
                if (complete && this.expAdmissionRecoveryAfter === null)
                    this.lastCompleteExpAt = capturedAt;
            }
            return result;
        }
        finally {
            signal?.removeEventListener('abort', release);
            release();
        }
    }
    async runOneOcrAttempt(frame, dimensions, rois, capturedAt, changeThreshold, recognition, mesosVisibility, mesosContinuityId, diagnosticMetric, forcedMetric = null, signal, runId, onMetric, onIdle, mapAttemptIsCurrent = () => true, reportAttempt, reportExpInput) {
        const sourceEpoch = this.regionEpoch;
        const current = () => this.ocrRunCanComplete(runId, signal) && mapAttemptIsCurrent() && sourceEpoch === this.regionEpoch;
        if (!current())
            return { metric: null, status: 'skipped', exactExp: false };
        const definitions = this.preset.ocr.filter((definition) => this.activeRecognitionMetrics.has(definition.metric) && !this.unlocatedMetrics.has(definition.metric));
        const regularOrder = definitions.map((_, offset) => (this.ocrCursor + offset) % definitions.length);
        const diagnosticIndex = diagnosticMetric === null
            ? -1
            : definitions.findIndex((definition) => definition.metric === diagnosticMetric);
        const forcedIndex = forcedMetric === null
            ? -1
            : definitions.findIndex((definition) => definition.metric === forcedMetric);
        const order = forcedIndex >= 0
            ? [forcedIndex]
            : diagnosticIndex >= 0
                ? [diagnosticIndex, ...regularOrder.filter((index) => index !== diagnosticIndex)]
                : regularOrder;
        for (const index of order) {
            if (!current())
                return { metric: null, status: 'skipped', exactExp: false };
            const definition = definitions[index];
            if (!definition)
                continue;
            const isMesosDiagnostic = definition.metric === 'mesos' && diagnosticMetric === 'mesos';
            if (definition.metric === 'mesos'
                && mesosVisibility !== 'visible'
                && !(mesosVisibility === 'uncertain' && isMesosDiagnostic)) {
                continue;
            }
            const previous = this.ocrSchedule.get(definition.metric);
            const configuredInterval = effectiveMetricRecognitionIntervalMs(recognition, definition.metric);
            const intervalMs = definition.metric === 'mapName' && this.mapNameConsensus.needsRetry(capturedAt)
                ? Math.min(configuredInterval, 1_000) : configuredInterval;
            if (forcedMetric === null && previous && capturedAt - previous.checkedAt < intervalMs)
                continue;
            const preferredLevelEnhancement = definition.metric === 'level'
                ? this.levelConfirmationEnhancementIndex
                : null;
            const enhancementCursor = preferredLevelEnhancement
                ?? this.enhancementCursors.get(definition.metric)
                ?? 0;
            let selectedEnhancement = selectOcrEnhancement(definition, definition.metric === 'mapName'
                ? this.mapNameConsensus.nextVariantIndex(capturedAt, enhancementCursor) : enhancementCursor);
            const artaleExp = this.preset.id === 'artale' && definition.metric === 'exp';
            const normalClassicExp = this.preset.id === 'mxdc' && definition.metric === 'exp'
                && this.preset.remoteResources.ocrModels.recognition.name !== OCR_TINY_RECOGNITION_MODEL.name;
            const previousExp = normalClassicExp ? this.ocrCompletions.get('exp') : undefined;
            const previousExpValue = previousExp ? parseExpText(previousExp.rawText).value : null;
            // Retry damaged percent glyphs before the coarse scale can change a digit.
            // Reuse successful polarity on fresh frames; region invalidation clears the completion.
            const preferInverseExp = normalClassicExp && previousExp !== undefined
                && (['ready', 'confirming'].includes(previousExp.status) && previousExp.input?.method === 'luminance-inverted'
                    || previousExp.status === 'parse-failed' && previousExpValue?.absolute != null && previousExpValue.ratio === null);
            const coarseClassicExp = normalClassicExp && this.samplingIntervalMs >= 2000;
            const recoveringClassicExp = this.preset.id === 'mxdc' && definition.metric === 'exp'
                && this.samplingIntervalMs >= 1000
                && this.expRecoveryAfter !== null && capturedAt > this.expRecoveryAfter;
            const standardModelRecovery = (recoveringClassicExp || coarseClassicExp)
                && this.preset.remoteResources.ocrModels.recognition.name !== OCR_TINY_RECOGNITION_MODEL.name;
            const compactClassicExp = coarseClassicExp || recoveringClassicExp;
            const coarseExpEnhancement = compactClassicExp && definition.imageEnhancement ? { ...definition.imageEnhancement,
                scale: 2, targetContentHeight: 40, sharpen: 0, grayscale: true,
                ...(standardModelRecovery && recoveringClassicExp ? { contrast: 1.4 } : {}) } : undefined;
            if (coarseExpEnhancement) {
                // Tiny keeps its normal input at every cadence; compact scaling is a
                // recovery only, since it can merge 8/0 strokes on compressed captures.
                selectedEnhancement = { ...selectedEnhancement, enhancement: coarseExpEnhancement };
            }
            const maxIntervalMs = metricRecognitionRefreshIntervalMs(recognition, definition.metric, definition.intervalMs, definition.maxIntervalMs ?? Math.max(definition.intervalMs * 4, 5_000));
            let metricRoi = rois[definition.metric];
            if (!(isAttributeMetric(definition.metric) && this.manualActive.has(definition.metric)) && this.adaptiveRois.expire(definition.metric, capturedAt, maxIntervalMs)) {
                metricRoi = this.resolveMetricRoi(definition.metric, metricRoi.searchRect, metricRoi.source);
                rois[definition.metric] = metricRoi;
                this.latestMetricRois = rois;
            }
            let source = prepareOcrImage(frame, dimensions.width, dimensions.height, definition.metric === 'mapName' || definition.metric === 'level' && definition.prepareImage ? metricRoi.searchRect : metricRoi.textRect, this.fixedLayoutProfile || isAttributeMetric(definition.metric) && this.manualActive.has(definition.metric) ? undefined : definition.sourcePadding);
            if (isAttributeMetric(definition.metric) && this.manualActive.has(definition.metric)) {
                this.ocrCursor = (index + 1) % definitions.length;
                this.ocrSchedule.set(definition.metric, { checkedAt: capturedAt, inferredAt: capturedAt, image: source.source });
                onMetric?.(definition.metric);
                return this.runManualOcr(definition, source, capturedAt, recognition.minConfidence, current);
            }
            if (definition.metric === 'jobName' && this.fixedLayoutProfile) {
                const support = this.fixedLayoutProfile.autoRois;
                const hasSavedBars = ['hp', 'mp', 'exp'].some(metric => support?.[metric]?.barRect);
                const anchorMetric = ['hp', 'mp', 'exp'].find(metric => support?.[metric]?.barRect
                    && this.ui.validBar(frame, dimensions.width, dimensions.height, metric, support[metric]));
                const hasAnchors = (!hasSavedBars && Boolean(support?.jobName)) || anchorMetric !== undefined;
                const expected = this.ui.locatedJobRect(this.fixedLayoutProfile, dimensions.width, dimensions.height, anchorMetric);
                if (!expected || !hasAnchors) {
                    this.ocrCache.delete('jobName');
                    this.jobNameResolver.reset();
                    this.ocrSchedule.set('jobName', { checkedAt: capturedAt, inferredAt: capturedAt, image: source.source });
                    this.ocrCompletions.delete('jobName');
                    onMetric?.('jobName');
                    this.ocrDiagnostics.set('jobName', { status: 'no-result', failureReason: 'layout-unavailable', capturedAt, lastAttemptAt: capturedAt });
                    return { metric: 'jobName', status: 'no-result', exactExp: false };
                }
                const line = expected ? prepareJobLine(source, expected) : null;
                if (!line) {
                    this.ocrSchedule.set('jobName', { checkedAt: capturedAt, inferredAt: capturedAt, image: source.source });
                    onMetric?.('jobName');
                    this.clearOcrMetric('jobName', capturedAt, undefined, undefined, 'no-text');
                    return { metric: 'jobName', status: 'no-result', exactExp: false };
                }
                source = line;
            }
            const image = source.source;
            const mapConfirmationPending = definition.metric === 'mapName'
                && this.mapNameConsensus.isConfirmationPending(capturedAt);
            const inferenceRequired = forcedMetric !== null
                || mapConfirmationPending
                || imageInferenceRequired(previous?.image ?? null, image, previous?.inferredAt ?? null, capturedAt, maxIntervalMs, changeThreshold);
            if (previous && !inferenceRequired) {
                performanceDiagnostics.increment('unchangedSkips');
                this.ocrSchedule.set(definition.metric, { ...previous, checkedAt: capturedAt });
                continue;
            }
            if (definition.metric === 'level' && definition.prepareImage) {
                // Keep the complete authorized ROI as the change detector and future digit search area.
                // No generic/adaptive/wide fallback may bypass the badge preparation or strict parser.
                this.ocrCursor = (index + 1) % definitions.length;
                this.ocrSchedule.set('level', { checkedAt: capturedAt, inferredAt: capturedAt, image });
                onMetric?.('level');
                return this.runLevelOcr(definition, source, capturedAt, recognition.minConfidence, runId ?? this.ocrRunId, signal);
            }
            // Retain only the ROI pixels needed by asynchronous fallbacks. The caller
            // closes its ImageBitmap as soon as scheduled recognition returns.
            const legacySource = metricRoi.textMode === 'adaptive'
                ? prepareOcrImage(frame, dimensions.width, dimensions.height, metricRoi.searchRect, definition.sourcePadding)
                : null;
            const wideRect = this.fixedLayoutProfile && metricRoi.source !== 'manual'
                ? this.fixedLayoutProfile.autoRois?.[definition.metric]?.rect
                : undefined;
            // A scheduled caller releases its bitmap before inference completes.
            // Own only the fallback ROI pixels; enhancement/inference remain lazy.
            const savedWideSource = wideRect && rectsDiffer(wideRect, metricRoi.textRect)
                ? prepareOcrImage(frame, dimensions.width, dimensions.height, wideRect)
                : null;
            const rowRecoveryRect = wideRect ?? metricRoi.searchRect;
            // Allow for rounding and the wider left edge of high-DPI EXP labels.
            const rowWidth = rowRecoveryRect.width * dimensions.width;
            const rowRecoverySource = this.preset.id === 'mxdc' && definition.metric === 'exp'
                ? prepareOcrImage(frame, dimensions.width, dimensions.height, rowRecoveryRect, metricRoi.source === 'manual' ? undefined : {
                    left: (rowWidth >= CLASSIC_EXP_WIDE_ROW_PX ? 3 : 1) / rowWidth,
                    right: 1 / rowWidth,
                    top: 1 / (rowRecoveryRect.height * dimensions.height),
                    bottom: 1 / (rowRecoveryRect.height * dimensions.height),
                })
                : null;
            const deferredAdaptiveBarSource = !isImageDataSource(frame)
                && this.preset.bars.some((entry) => entry.metric === definition.metric)
                ? {
                    image: drawSourceToImageData(frame, dimensions.width, dimensions.height, metricRoi.searchRect),
                    bounds: metricRoi.searchRect,
                }
                : undefined;
            // Validate the label before narrowing; the fallback retains all owned slot pixels.
            const artaleNumbers = artaleExp ? prepareArtaleExpNumbers(savedWideSource ?? source) : null;
            const primaryEnhancement = artaleNumbers ? ARTALE_EXP_NUMBER_ENHANCEMENT
                : artaleExp ? definition.fallbackImageEnhancement : selectedEnhancement.enhancement;
            const prepared = artaleNumbers ?? (artaleExp ? enhancePreparedOcrImage(savedWideSource ?? source, primaryEnhancement)
                : this.preset.id === 'mxdc' && definition.metric === 'exp' ? source
                    : preferInverseExp ? prepareClassicExpInverseRecovery(source) : definition.metric === 'mapName'
                        ? prepareDefinitionOcrImage(source, definition, selectedEnhancement.variantIndex)
                        : enhancePreparedOcrImage(source, selectedEnhancement.enhancement));
            let expCalls = 0;
            const expCallLimit = artaleExp ? runId === undefined ? Infinity : 2 : normalClassicExp ? 4 : Infinity;
            let inverseExpAttempted = preferInverseExp;
            let expConflict = false;
            let completeExp = null;
            const hasExpBudget = () => expCalls < expCallLimit;
            const reconcileExp = (primary, fallback) => {
                if ((normalClassicExp || artaleExp) && assessExpOcrQuality(primary.value, primary.rawText) === 'exact'
                    && assessExpOcrQuality(fallback.value, fallback.rawText) === 'exact'
                    && (primary.value.absolute !== fallback.value.absolute || primary.value.ratio !== fallback.value.ratio))
                    expConflict = true;
                return reconcileExpOcrResults(primary, fallback);
            };
            const recognizePrepared = async (input, options = definition.inferenceOptions, enhancement = selectedEnhancement.enhancement, inverted = false, recipe) => {
                if (!hasExpBudget())
                    return null;
                expCalls += 1;
                const result = await this.recognizeOcr(definition, input.processed, options);
                if ((normalClassicExp || artaleExp) && result && result.confidence >= recognition.minConfidence) {
                    const candidate = definition.parser(result.text);
                    if (assessExpOcrQuality(candidate, result.text) === 'exact') {
                        if (completeExp && (candidate.absolute !== completeExp.absolute || candidate.ratio !== completeExp.ratio))
                            expConflict = true;
                        completeExp ??= candidate;
                    }
                }
                if (definition.metric === 'exp' || this.preset.id === 'gcw' && definition.metric === 'mesos' && this.recognitionDiagnosticMetric === 'mesos')
                    reportExpInput?.(input, result, inverted ? 'luminance-inverted' : enhancement?.grayscale
                        ? enhancement.interpolation === 'pixelated' ? 'luminance-pixelated' : 'luminance-smooth'
                        : enhancement?.interpolation === 'pixelated' ? 'color-pixelated' : 'color-smooth', recipe);
                return result;
            };
            let fallbackSource = source;
            onMetric?.(definition.metric);
            this.enhancementCursors.set(definition.metric, selectedEnhancement.nextCursor);
            if (preferredLevelEnhancement !== null)
                this.levelConfirmationEnhancementIndex = null;
            this.ocrDiagnostics.set(definition.metric, definition.metric === 'level' && this.pendingLevelDiagnostic
                ? {
                    ...this.pendingLevelDiagnostic,
                    status: 'confirming',
                    enhancementIndex: selectedEnhancement.variantIndex,
                    lastAttemptAt: capturedAt,
                    capturedAt,
                }
                : {
                    ...this.ocrDiagnostics.get(definition.metric),
                    status: 'running',
                    ...(definition.metric === 'mesos' ? { scheduledAt: Date.now() } : {}),
                    enhancementIndex: selectedEnhancement.variantIndex,
                    lastAttemptAt: capturedAt,
                    capturedAt,
                });
            const cachedExpBar = definition.metric === 'exp' ? this.barCache.get('exp') : undefined;
            // Capture before awaiting OCR: later frames must not replace this job's evidence.
            const resourceBarAtCapture = this.resourceBarForOcr(definition.metric, frame, dimensions, metricRoi, capturedAt);
            const expBarAtCapture = cachedExpBar?.capturedAt === capturedAt ? cachedExpBar : undefined;
            const expBarRatioAtCapture = expBarAtCapture?.ratio;
            if (definition.metric === 'mapName') {
                this.ocrSchedule.set('mapName', { checkedAt: capturedAt, inferredAt: capturedAt, image });
                this.mapFrameChanged = false;
            }
            const classicVerification = this.preset.id === 'mxdc' && definition.metric === 'exp'
                ? await this.verifyClassicExp(definition, rowRecoverySource ?? savedWideSource ?? legacySource ?? source, capturedAt, recognition.minConfidence, current, false, metricRoi.searchRect, this.samplingIntervalMs >= 1000 && this.samplingIntervalMs < 2000 && !recoveringClassicExp
                    && runId !== undefined && this.ocrTask?.id === runId)
                : null;
            let reading = classicVerification ? classicVerification.reading : await recognizePrepared(prepared, definition.inferenceOptions, preferInverseExp ? CLASSIC_EXP_INVERSE_ENHANCEMENT : primaryEnhancement, preferInverseExp, artaleExp ? artaleNumbers ? 'artale-numbers' : 'artale-full-slot' : undefined);
            if (!current())
                return { metric: definition.metric, status: 'skipped', exactExp: false };
            if (capturedAt < this.minimumSessionSourceAt) {
                return { metric: definition.metric, status: 'skipped', exactExp: false };
            }
            if (definition.metric === 'mesos'
                && (mesosContinuityId !== this.mesosContinuityId || this.mesosVisibility !== mesosVisibility)) {
                return { metric: null, status: 'skipped', exactExp: false };
            }
            // A complete-amount parser must see every fragment; adaptive selection
            // must not turn a rejected balance into a successful numeric substring.
            let selectedText = reading && !classicVerification && !(definition.metric === 'mesos' && definition.parseReading)
                ? selectAdaptiveText(definition.metric, reading, prepared, definition.parser, definition.metric === 'jobName' && this.fixedLayoutProfile ? source.sourceRect : metricRoi.searchRect)
                : null;
            let parsedFullValue = classicVerification ? classicVerification.value : reading
                ? definition.parseReading ? definition.parseReading(reading)
                    : definition.metric === 'mapName' && definition.parser === parseMapName ? mapNameFromReading(reading)
                        : definition.metric === 'jobName' && reading.items?.length
                            ? selectedText?.value ?? null
                            : definition.parser(reading.text)
                : null;
            if (definition.metric === 'jobName' && reading && selectedText) {
                reading = narrowedReading(reading, selectedText);
            }
            if (compactClassicExp && reading && selectedText
                && assessExpOcrQuality(parsedFullValue, reading.text) !== 'exact'
                && assessExpOcrQuality(selectedText.value, selectedText.text) === 'exact') {
                // The existing selector rejects competing fields. A separate trailing
                // noise item must not discard the unique complete EXP line beside it.
                reading = narrowedReading(reading, selectedText);
                parsedFullValue = selectedText.value;
            }
            let recognitionPath = metricRoi.textMode === 'adaptive' ? 'adaptive' : 'legacy';
            let value = recognitionPath === 'adaptive' && definition.metric !== 'mapName' && !definition.parseReading
                ? selectedText?.value ?? parsedFullValue
                : parsedFullValue;
            if (this.preset.id === 'gcw' && definition.metric === 'exp' && reading) {
                value = gcwPercentageValue(source.source, reading.text) ?? value;
            }
            if (reading && this.preset.id === 'mxdc' && (definition.metric === 'hp' || definition.metric === 'mp')) {
                if (recognitionPath === 'adaptive' && selectedText)
                    reading = { ...reading,
                        fullText: reading.fullText ?? reading.text, text: selectedText.text };
                reading = this.normalizeResourceReading(definition.metric, reading);
                value = definition.parser(reading.text);
            }
            let expNeedsConfirmation = false;
            if (classicVerification?.status === 'deferred') {
                this.expFallbackYieldedToMap = true;
                this.ocrSchedule.set('exp', { checkedAt: capturedAt, inferredAt: capturedAt, image });
                return this.deferClassicExp(classicVerification, capturedAt);
            }
            if (!classicVerification) {
                if ((definition.metric === 'exp' || definition.metric === 'mesos') && reportAttempt) {
                    const failure = this.ocrFailureStatus(reading, value, recognition.minConfidence)
                        ?? (definition.metric === 'exp' && this.shouldRetryExp(reading?.text ?? '', value) ? 'parse-failed' : undefined);
                    reportAttempt({ stage: 'primary', enhancementIndex: selectedEnhancement.variantIndex,
                        ...(definition.metric === 'mesos' ? { candidates: reading?.items, sourceRegion: source.sourceRect,
                            ...(!this.manualMesos ? { sourceVisibility: mesosVisibility } : {}),
                            selectionReason: value === null ? 'ambiguous-or-incomplete-amount' : 'complete-amount-row' } : {}),
                        sourceWidth: source.source.width, sourceHeight: source.source.height,
                        processedWidth: prepared.processed.width, processedHeight: prepared.processed.height,
                        scale: prepared.transform.contentHeight / source.source.height,
                        rawText: reading?.fullText ?? reading?.text ?? '', confidence: reading?.confidence,
                        durationMs: reading?.durationMs, status: failure ?? 'ready', failureReason: failure });
                }
                if (this.fixedLayoutProfile || definition.metric === 'mapName') {
                    // Saved positions are immutable during reading. Image processing may only narrow inside them.
                }
                else if (recognitionPath === 'legacy') {
                    const legacyFailure = this.ocrFailureStatus(reading, parsedFullValue, recognition.minConfidence);
                    if (!legacyFailure) {
                        this.adaptiveRois.markLegacySuccess(definition.metric, capturedAt, 'text');
                        selectedText = null;
                    }
                    else {
                        this.adaptiveRois.markLegacyFailure(definition.metric, capturedAt, 'text');
                        const candidateCanAdapt = selectedText !== null
                            && selectedText.confidence >= recognition.minConfidence
                            && this.adaptiveTextHasMetricEvidence(definition.metric, selectedText.value, capturedAt, resourceBarAtCapture);
                        const activated = candidateCanAdapt
                            ? this.adaptiveRois.observeText(definition.metric, metricRoi.searchRect, metricRoi.source, {
                                rect: selectedText.rect,
                                key: adaptiveValueKey(selectedText.value),
                                confidence: selectedText.confidence,
                                capturedAt,
                            })
                            : false;
                        if (activated && reading && selectedText) {
                            recognitionPath = 'adaptive';
                            value = selectedText.value;
                            reading = narrowedReading(reading, selectedText);
                        }
                        else {
                            value = null;
                        }
                    }
                }
                else {
                    if (reading && selectedText)
                        reading = narrowedReading(reading, selectedText);
                    const adaptiveFailure = this.ocrFailureStatus(reading, value, recognition.minConfidence);
                    if (adaptiveFailure) {
                        const legacyPrepared = enhancePreparedOcrImage(legacySource, selectedEnhancement.enhancement);
                        let legacyReading = await recognizePrepared(legacyPrepared);
                        if (!current())
                            return { metric: definition.metric, status: 'skipped', exactExp: false };
                        const legacySelectedText = legacyReading
                            ? selectAdaptiveText(definition.metric, legacyReading, legacyPrepared, definition.parser, metricRoi.searchRect)
                            : null;
                        const legacyValue = legacyReading
                            ? definition.metric === 'jobName' && legacyReading.items?.length
                                ? legacySelectedText?.value ?? null
                                : definition.parseReading ? definition.parseReading(legacyReading) : definition.parser(legacyReading.text)
                            : null;
                        if (definition.metric === 'jobName' && legacyReading && legacySelectedText) {
                            legacyReading = narrowedReading(legacyReading, legacySelectedText);
                        }
                        const legacyFailure = this.ocrFailureStatus(legacyReading, legacyValue, recognition.minConfidence);
                        if (!legacyFailure && legacyReading && legacyValue !== null) {
                            reading = legacyReading;
                            value = legacyValue;
                            selectedText = null;
                            recognitionPath = 'legacy';
                            fallbackSource = legacySource;
                            this.adaptiveRois.markLegacySuccess(definition.metric, capturedAt, 'text');
                        }
                        else {
                            this.adaptiveRois.markAdaptiveFailure(definition.metric, capturedAt, 'text');
                        }
                    }
                    else {
                        this.adaptiveRois.markAdaptiveSuccess(definition.metric, capturedAt, 'text');
                    }
                }
                // A default-tier scheduled failure must reach a new source frame before
                // spending the remaining recovery budget. Repeating enhancements on the
                // first failed image can occupy the worker for most of EXP's freshness
                // window. Settlement/startup and all recovery fallbacks remain unchanged.
                if (this.preset.id === 'mxdc' && definition.metric === 'exp'
                    && this.samplingIntervalMs >= 1000 && this.samplingIntervalMs < 2000
                    && !recoveringClassicExp && runId !== undefined && this.ocrTask?.id === runId
                    && (this.ocrFailureStatus(reading, value, recognition.minConfidence)
                        || this.shouldRetryExp(reading?.text ?? '', value))) {
                    this.requestExpOcr();
                    // This attempt already yielded its fallback budget. The next fresh
                    // recovery must not yield a second time to a pending map confirmation.
                    this.expFallbackYieldedToMap = true;
                    this.ocrSchedule.set('exp', { checkedAt: capturedAt, inferredAt: capturedAt, image });
                    this.ocrDiagnostics.set('exp', { ...this.ocrDiagnostics.get('exp'), status: 'queued', capturedAt });
                    return { metric: 'exp', status: 'skipped', exactExp: false };
                }
                let reusedWideReading;
                let splitRecoveryCalls = 0;
                const yieldExpFallbackToMap = () => {
                    // After yielding once, default standard-model recovery must finish its bounded fallback.
                    if (standardModelRecovery && this.samplingIntervalMs < 2000 && this.expFallbackYieldedToMap)
                        return null;
                    // Do not spend the freshness window enhancing an old failed capture
                    // while a newer independent capture is already waiting. This releases
                    // the same serial task; normal metric fairness selects what runs next.
                    if (recoveringClassicExp && runId !== undefined && this.ocrTask?.id === runId
                        && this.pendingOcrCapture?.runId === runId && this.pendingOcrCapture.capturedAt > capturedAt
                        && Date.now() - this.ocrTask.startedAt >= 2000) {
                        this.requestExpOcr();
                        this.expFallbackYieldedToMap = true;
                        this.ocrSchedule.set('exp', { checkedAt: capturedAt, inferredAt: capturedAt, image });
                        this.ocrDiagnostics.set('exp', { ...this.ocrDiagnostics.get('exp'), status: 'queued', capturedAt });
                        return { metric: 'exp', status: 'skipped', exactExp: false };
                    }
                    // The next opportunity can be eight seconds away. Finish the existing
                    // bounded fallback now rather than discard the only timely EXP read.
                    if (this.samplingIntervalMs >= 2000)
                        return null;
                    if (definition.metric !== 'exp' || this.expFallbackYieldedToMap
                        || runId === undefined || this.ocrTask?.id !== runId
                        || !this.activeRecognitionMetrics.has('mapName') || this.unlocatedMetrics.has('mapName')
                        || !this.preset.ocr.some(entry => entry.metric === 'mapName')
                        || !(this.mapUrgentRemaining > 0 || this.mapNameConsensus.needsRetry(this.mapWatchAt)))
                        return null;
                    // The first inference has run, so EXP still gets a turn. Defer only its
                    // additional enhancements; never publish an unverified partial result.
                    // The next EXP job must finish, even if the map keeps changing forever.
                    this.expFallbackYieldedToMap = true;
                    this.ocrSchedule.set('exp', { checkedAt: capturedAt, inferredAt: capturedAt, image });
                    this.ocrDiagnostics.set('exp', { ...this.ocrDiagnostics.get('exp'), status: 'queued', capturedAt });
                    return { metric: 'exp', status: 'skipped', exactExp: false };
                };
                if (normalClassicExp && !inverseExpAttempted && hasExpBudget()
                    && !/[%％]/.test(reading?.text ?? '')
                    && (this.ocrFailureStatus(reading, value, recognition.minConfidence)
                        || this.shouldRetryExp(reading?.text ?? '', value))) {
                    const deferred = yieldExpFallbackToMap();
                    if (deferred)
                        return deferred;
                    inverseExpAttempted = true;
                    const inversePrepared = prepareClassicExpInverseRecovery(source);
                    const recovered = await recognizePrepared(inversePrepared, definition.inferenceOptions, CLASSIC_EXP_INVERSE_ENHANCEMENT, true);
                    if (!current())
                        return { metric: 'exp', status: 'skipped', exactExp: false };
                    const recoveredValue = recovered ? definition.parser(recovered.text) : null;
                    if (recovered && !this.ocrFailureStatus(recovered, recoveredValue, recognition.minConfidence)
                        && assessExpOcrQuality(recoveredValue, recovered.text) === 'exact') {
                        const reconciled = reconcileExp({ value: value, rawText: reading?.text ?? '' }, { value: recoveredValue, rawText: recovered.text });
                        if (reconciled.selected === 'fallback') {
                            reading = recovered;
                            selectedText = null;
                            fallbackSource = inversePrepared;
                        }
                        value = reconciled.value;
                    }
                }
                if (rowRecoverySource && hasExpBudget() && (this.ocrFailureStatus(reading, value, recognition.minConfidence)
                    || this.shouldRetryExp(reading?.text ?? '', value))) {
                    const deferred = yieldExpFallbackToMap();
                    if (deferred)
                        return deferred;
                    for (const candidate of prepareClassicExpRowRecovery(rowRecoverySource, rowRecoveryRect)) {
                        if (!hasExpBudget())
                            break;
                        const recovered = await recognizePrepared(candidate, definition.inferenceOptions, CLASSIC_EXP_ROW_ENHANCEMENT);
                        if (!current())
                            return { metric: 'exp', status: 'skipped', exactExp: false };
                        const recoveredValue = recovered ? definition.parser(recovered.text) : null;
                        // Read the complete label and real percent glyph. Never repair OCR punctuation.
                        if (!recovered || !/^EXP\s*/i.test(recovered.text.trim())
                            || this.ocrFailureStatus(recovered, recoveredValue, recognition.minConfidence)
                            || assessExpOcrQuality(recoveredValue, recovered.text) !== 'exact')
                            continue;
                        const reconciled = reconcileExp({ value: value, rawText: reading?.text ?? '' }, { value: recoveredValue, rawText: recovered.text });
                        if (reconciled.selected === 'fallback') {
                            reading = recovered;
                            selectedText = null;
                            fallbackSource = candidate;
                        }
                        value = reconciled.value;
                        break;
                    }
                }
                const splitRecovery = recoveringClassicExp && !standardModelRecovery && savedWideSource
                    ? recognizeClassicExpRecovery : undefined;
                const recognizeFallback = definition.recognizeFallback ?? splitRecovery;
                if (recognizeFallback && hasExpBudget() && (this.ocrFailureStatus(reading, value, recognition.minConfidence)
                    || definition.metric === 'exp' && this.shouldRetryExp(reading?.text ?? '', value))) {
                    // A slow primary must not permanently starve the bounded split read.
                    // Its pixels must contain both brackets and it still uses at most two
                    // inferences. Later wide fallbacks keep the fresh-frame yield rule.
                    // The GCW percentage split also owns the current pixels and is capped at two
                    // inferences. A pending map retry must not discard a briefly visible percentage.
                    const gcwPercentSplit = definition.metric === 'exp' && this.preset.id === 'gcw'
                        && this.ocrCache.get('exp')?.value?.percentageOnly;
                    const deferred = splitRecovery === recognizeFallback || gcwPercentSplit ? null : yieldExpFallbackToMap();
                    if (deferred)
                        return deferred;
                    let calls = 0;
                    const recovered = await recognizeFallback({ source: splitRecovery === recognizeFallback ? savedWideSource : fallbackSource, reading,
                        ...(definition.metric === 'exp' && reportAttempt ? { reportAttempt } : {}),
                        minimumConfidence: recognition.minConfidence, isCurrent: current,
                        recognize: async (image) => {
                            if (!current() || calls++ >= 2 || !hasExpBudget())
                                return null;
                            expCalls += 1;
                            if (splitRecovery === recognizeFallback)
                                splitRecoveryCalls += 1;
                            return this.ocrEngine.recognize(image, definition.fallbackInferenceOptions ?? definition.inferenceOptions);
                        } });
                    if (!current())
                        return { metric: definition.metric, status: 'skipped', exactExp: false };
                    const recoveredValue = recovered ? definition.parser(recovered.text) : null;
                    if (recovered && !this.ocrFailureStatus(recovered, recoveredValue, recognition.minConfidence)) {
                        reading = recovered;
                        value = recoveredValue;
                        selectedText = null;
                        if (this.preset.id === 'gcw' && definition.metric === 'exp') {
                            value = gcwPercentageValue(fallbackSource.source, recovered.text) ?? value;
                        }
                    }
                }
                if (definition.metric === 'exp'
                    && hasExpBudget() && !expConflict
                    && definition.fallbackImageEnhancement
                    && (artaleNumbers && this.ocrFailureStatus(reading, value, recognition.minConfidence)
                        || this.shouldRetryExp(reading?.text ?? '', value)
                        || value !== null && this.expAbsoluteConflictsWithBar(value, expBarAtCapture))) {
                    const deferred = yieldExpFallbackToMap();
                    if (deferred)
                        return deferred;
                    // The compact ROI may lose punctuation even when its digits survive.
                    // At low cadence, spend the existing retry on the saved wider source
                    // before enlarging those same clipped strokes. No extra inference job.
                    const fallbackInput = artaleNumbers ? savedWideSource ?? source : compactClassicExp && savedWideSource ? savedWideSource : fallbackSource;
                    const fallbackEnhancement = artaleNumbers ? definition.fallbackImageEnhancement : artaleExp ? selectedEnhancement.enhancement
                        : standardModelRecovery && coarseClassicExp && savedWideSource
                            ? { ...coarseExpEnhancement, contrast: 1.4 }
                            : splitRecoveryCalls > 0 || standardModelRecovery ? definition.fallbackImageEnhancement : compactClassicExp && savedWideSource
                                ? coarseExpEnhancement
                                : definition.fallbackImageEnhancement;
                    const fallbackPrepared = enhancePreparedOcrImage(fallbackInput, fallbackEnhancement);
                    let fallbackReading = await recognizePrepared(fallbackPrepared, definition.fallbackInferenceOptions ?? definition.inferenceOptions, fallbackEnhancement, false, artaleExp ? artaleNumbers ? 'artale-full-slot' : 'artale-compact' : undefined);
                    if (!current())
                        return { metric: definition.metric, status: 'skipped', exactExp: false };
                    // This exact wide image is revisited below. Reuse only within this job
                    // and with identical inference options; its source time never changes.
                    if (compactClassicExp && savedWideSource && !definition.fallbackInferenceOptions) {
                        reusedWideReading = { reading: fallbackReading, prepared: fallbackPrepared };
                    }
                    const fallbackSelectedText = fallbackReading
                        ? selectAdaptiveText(definition.metric, fallbackReading, fallbackPrepared, definition.parser, compactClassicExp && savedWideSource ? fallbackInput.sourceRect : metricRoi.searchRect)
                        : null;
                    const fallbackValue = fallbackSelectedText?.value ?? (fallbackReading ? definition.parser(fallbackReading.text) : null);
                    if (fallbackReading && fallbackSelectedText)
                        fallbackReading = narrowedReading(fallbackReading, fallbackSelectedText);
                    const reconciled = reconcileExp({ value: value, rawText: reading?.text ?? '' }, { value: fallbackValue, rawText: fallbackReading?.text ?? '' });
                    if (reconciled.selected === 'fallback' && fallbackReading) {
                        reading = fallbackReading;
                        selectedText = fallbackSelectedText;
                    }
                    value = reconciled.value;
                    if (value && typeof value === 'object' && 'ratio' in value
                        && this.expAbsoluteConflictsWithBar(value, expBarAtCapture)
                        && reconciled.quality !== 'exact') {
                        value = { ...value, absolute: null };
                    }
                }
                const compactFailure = this.ocrFailureStatus(reading, value, recognition.minConfidence);
                const expIncomplete = definition.metric === 'exp' && this.shouldRetryExp(reading?.text ?? '', value);
                if (savedWideSource && hasExpBudget() && !expConflict && (compactFailure || expIncomplete)) {
                    const deferred = yieldExpFallbackToMap();
                    if (deferred)
                        return deferred;
                    let wideSource = savedWideSource;
                    if (definition.metric === 'jobName') {
                        const line = prepareJobLine(wideSource, this.fixedLayoutProfile?.autoRois?.jobName?.rect ?? metricRoi.textRect);
                        if (line)
                            wideSource = line;
                    }
                    const widePrepared = reusedWideReading?.prepared ?? enhancePreparedOcrImage(wideSource, selectedEnhancement.enhancement);
                    let wideReading = reusedWideReading
                        ? reusedWideReading.reading
                        : await recognizePrepared(widePrepared, definition.inferenceOptions);
                    if (!current())
                        return { metric: definition.metric, status: 'skipped', exactExp: false };
                    let wideSelected = wideReading
                        ? selectAdaptiveText(definition.metric, wideReading, widePrepared, definition.parser, wideSource.sourceRect)
                        : null;
                    let wideValue = wideReading
                        ? definition.metric === 'jobName' && wideReading.items?.length
                            ? wideSelected?.value ?? null
                            : definition.parseReading ? definition.parseReading(wideReading) : definition.parser(wideReading.text)
                        : null;
                    if (wideReading && wideSelected && definition.metric === 'jobName')
                        wideReading = narrowedReading(wideReading, wideSelected);
                    if (hasExpBudget() && !inverseExpAttempted && standardModelRecovery && reusedWideReading && coarseExpEnhancement
                        && this.shouldRetryExp(wideReading?.text ?? '', wideValue)) {
                        const deferred = yieldExpFallbackToMap();
                        if (deferred)
                            return deferred;
                        // Use the slot formerly spent repeating the identical wide inference
                        // for the opposite text polarity. Keep the original final fallback,
                        // source timestamp, conflict checks, and four-inference upper bound.
                        inverseExpAttempted = true;
                        const inversePrepared = prepareClassicExpInverseRecovery(source, { ...coarseExpEnhancement, contrast: 1.8 });
                        const inverseReading = await recognizePrepared(inversePrepared, definition.inferenceOptions, coarseExpEnhancement, true);
                        if (!current())
                            return { metric: definition.metric, status: 'skipped', exactExp: false };
                        const inverseSelected = inverseReading
                            ? selectAdaptiveText('exp', inverseReading, inversePrepared, definition.parser, source.sourceRect) : null;
                        const inverseValue = inverseSelected?.value ?? (inverseReading ? definition.parser(inverseReading.text) : null);
                        const reconciledInverse = reconcileExp({ value: wideValue, rawText: wideReading?.text ?? '' }, { value: inverseValue, rawText: inverseReading?.text ?? '' });
                        if (reconciledInverse.selected === 'fallback' && inverseReading) {
                            wideReading = inverseReading;
                            wideSelected = inverseSelected;
                        }
                        wideValue = reconciledInverse.value;
                    }
                    if (definition.metric === 'exp' && hasExpBudget() && !expConflict && splitRecoveryCalls === 0 && definition.fallbackImageEnhancement && this.shouldRetryExp(wideReading?.text ?? '', wideValue)) {
                        const deferred = yieldExpFallbackToMap();
                        if (deferred)
                            return deferred;
                        const wideFallbackEnhancement = standardModelRecovery && reusedWideReading && !coarseClassicExp
                            ? { ...coarseExpEnhancement, contrast: 1.8 } : definition.fallbackImageEnhancement;
                        const wideFallbackPrepared = enhancePreparedOcrImage(wideSource, wideFallbackEnhancement);
                        let wideFallbackReading = await recognizePrepared(wideFallbackPrepared, definition.fallbackInferenceOptions ?? definition.inferenceOptions, wideFallbackEnhancement);
                        if (!current())
                            return { metric: definition.metric, status: 'skipped', exactExp: false };
                        const wideFallbackSelected = wideFallbackReading
                            ? selectAdaptiveText(definition.metric, wideFallbackReading, wideFallbackPrepared, definition.parser, wideSource.sourceRect)
                            : null;
                        const wideFallbackValue = wideFallbackSelected?.value ?? (wideFallbackReading ? definition.parser(wideFallbackReading.text) : null);
                        if (wideFallbackReading && wideFallbackSelected)
                            wideFallbackReading = narrowedReading(wideFallbackReading, wideFallbackSelected);
                        const reconciledWide = reconcileExp({ value: wideValue, rawText: wideReading?.text ?? '' }, { value: wideFallbackValue, rawText: wideFallbackReading?.text ?? '' });
                        if (reconciledWide.selected === 'fallback' && wideFallbackReading) {
                            wideReading = wideFallbackReading;
                            wideSelected = wideFallbackSelected;
                        }
                        wideValue = reconciledWide.value;
                    }
                    const wideFailure = this.ocrFailureStatus(wideReading, wideValue, recognition.minConfidence);
                    const takeWide = definition.metric === 'exp'
                        ? reconcileExp({ value: value, rawText: reading?.text ?? '' }, { value: wideValue, rawText: wideReading?.text ?? '' })
                        : null;
                    if (definition.metric === 'exp' && takeWide?.selected === 'fallback' && wideReading) {
                        reading = wideReading;
                        selectedText = wideSelected;
                        value = takeWide.value;
                        fallbackSource = wideSource;
                    }
                    else if (compactFailure && !wideFailure && wideReading && wideValue !== null) {
                        reading = wideReading;
                        selectedText = wideSelected;
                        value = wideValue;
                        fallbackSource = wideSource;
                    }
                }
                if (expConflict)
                    value = null;
            }
            if (definition.metric === 'exp'
                && value
                && typeof value === 'object'
                && 'absolute' in value
                && this.expNeedsIndependentConfirmation(value, reading?.text ?? '', expBarAtCapture)) {
                expNeedsConfirmation = true;
                this.requestExpOcr();
            }
            this.ocrCursor = (index + 1) % definitions.length;
            this.ocrSchedule.set(definition.metric, { checkedAt: capturedAt, inferredAt: capturedAt, image });
            const failureStatus = this.ocrFailureStatus(reading, value, recognition.minConfidence);
            if (definition.metric === 'mapName') {
                return await this.confirmMapNameOnFrame({
                    definition,
                    source,
                    prepared,
                    metricRoi,
                    rois,
                    capturedAt,
                    recognition,
                    enhancement: selectedEnhancement,
                    reading,
                    value: typeof value === 'string' ? value : null,
                    recognitionPath,
                    selectedText: selectedText,
                    isAttemptCurrent: mapAttemptIsCurrent,
                    runId,
                    signal,
                });
            }
            if (failureStatus) {
                this.clearOcrMetric(definition.metric, capturedAt, selectedEnhancement.variantIndex, reading ?? undefined, classicVerification?.status === 'conflict' || expConflict ? 'ambiguous-exp' : failureStatus, recognitionPath);
                if (definition.metric === 'level')
                    this.queueRecognitionRetry(definition.metric, capturedAt);
                return { metric: definition.metric, status: 'no-result', exactExp: false };
            }
            if (!reading)
                return { metric: definition.metric, status: 'no-result', exactExp: false };
            if (value !== null) {
                if (this.preset.id === 'gcw' && definition.metric === 'exp' && typeof value === 'object' && 'absolute' in value) {
                    // A partial OCR result must not masquerade as the verified compact percentage layout.
                    if (value.absolute === null && !value.percentageOnly) {
                        this.clearOcrMetric('exp', capturedAt, selectedEnhancement.variantIndex, reading, 'parse-failed', recognitionPath);
                        return { metric: 'exp', status: 'no-result', exactExp: false };
                    }
                    const previous = this.ocrCache.get('exp')?.value;
                    if (value.percentageOnly && previous?.ratio != null && value.ratio < previous.ratio)
                        this.requestMetrics(['level']);
                }
                if (recognitionPath === 'adaptive')
                    this.adaptiveRois.markAdaptiveSuccess(definition.metric, capturedAt, 'text');
                else
                    this.adaptiveRois.markLegacySuccess(definition.metric, capturedAt, 'text');
                let entry = {
                    value,
                    reading,
                    capturedAt,
                    ...(definition.metric === 'exp' ? { expBarRatioAtCapture, expPublished: false } : {}),
                    ...(resourceBarAtCapture ? { resourceBarAtCapture } : {}),
                };
                if (definition.metric === 'exp'
                    && assessExpOcrQuality(value, reading.text) === 'exact'
                    && typeof value === 'object'
                    && 'absolute' in value
                    && value.absolute !== null
                    && value.ratio !== null) {
                    const exactValue = value;
                    if (this.latestExpExactCandidate && exactValue.absolute < this.latestExpExactCandidate.value.absolute) {
                        this.requestMetrics(['level']);
                    }
                    const barConsistency = expBarAtCapture?.ratio === null
                        || expBarAtCapture?.ratio === undefined
                        ? 'unavailable'
                        : Math.abs(expBarAtCapture.ratio - exactValue.ratio) <= EXP_BAR_MATCH_TOLERANCE
                            ? 'match'
                            : 'conflict';
                    this.latestExpExactCandidate = {
                        value: { ...exactValue, absolute: exactValue.absolute, ratio: exactValue.ratio, ...(this.manualConfigured ? { sourceId: `hud:${this.manualSourceVersions.exp ?? 0}` } : {}) },
                        confidence: reading.confidence,
                        percentagePrecision: exactValue.percentagePrecision ?? expPercentagePrecision(reading.text),
                        capturedAt,
                        barConsistency,
                        recognitionPath,
                        ...(reading.text ? { rawText: reading.text } : {}),
                    };
                    if (metricRoi.barMode === 'adaptive') {
                        if (barConsistency === 'conflict')
                            this.adaptiveRois.markAdaptiveFailure('exp', capturedAt, 'bar');
                        else if (barConsistency === 'match')
                            this.adaptiveRois.markAdaptiveSuccess('exp', capturedAt, 'bar');
                    }
                    else if (barConsistency === 'conflict') {
                        this.adaptiveRois.markLegacyFailure('exp', capturedAt, 'bar');
                    }
                    else if (barConsistency === 'match') {
                        this.adaptiveRois.markLegacySuccess('exp', capturedAt, 'bar');
                    }
                }
                this.observeAdaptiveBar(frame, dimensions, definition.metric, value, metricRoi, capturedAt, this.barTargets(definition.metric), deferredAdaptiveBarSource);
                if (definition.metric === 'exp' && expNeedsConfirmation) {
                    const confirmation = this.confirmConflictingExp(entry);
                    if (!confirmation.confirmed) {
                        this.setOcrDiagnostic(definition.metric, 'confirming', value, reading, selectedEnhancement.variantIndex, capturedAt, recognitionPath, confirmation.failureReason);
                        return { metric: definition.metric, status: 'confirming', exactExp: false };
                    }
                    entry.expConfirmation = 'consensus';
                    expNeedsConfirmation = false;
                }
                else if (definition.metric === 'exp'
                    && typeof value === 'object'
                    && 'absolute' in value
                    && value.absolute !== null) {
                    this.pendingExpConflict = null;
                    entry.expConfirmation = this.expSourcesAgree(value, expBarAtCapture)
                        ? 'source-frame'
                        : undefined;
                }
                if (definition.metric === 'jobName' && typeof value === 'string'
                    && !this.jobNameResolver.observe(value, capturedAt)) {
                    this.setOcrDiagnostic(definition.metric, 'confirming', value, reading, selectedEnhancement.variantIndex, capturedAt, recognitionPath);
                    return { metric: definition.metric, status: 'confirming', exactExp: false };
                }
                if (definition.metric === 'level') {
                    this.clearRecognitionRetry('level');
                }
                if (definition.metric === 'mesos' && typeof value === 'number') {
                    if (mesosVisibility !== 'visible') {
                        this.setOcrDiagnostic(definition.metric, 'source-hidden', value, reading, selectedEnhancement.variantIndex, capturedAt, recognitionPath);
                        return { metric: definition.metric, status: 'no-result', exactExp: false };
                    }
                }
                if (!this.fixedLayoutProfile && selectedText && this.adaptiveTextHasMetricEvidence(definition.metric, value, capturedAt, resourceBarAtCapture)) {
                    this.adaptiveRois.observeText(definition.metric, metricRoi.searchRect, metricRoi.source, {
                        rect: selectedText.rect,
                        key: adaptiveValueKey(value),
                        confidence: selectedText.confidence,
                        capturedAt,
                    });
                }
                rois[definition.metric] = this.fixedLayoutProfile ? metricRoi : this.resolveMetricRoi(definition.metric, metricRoi.searchRect, metricRoi.source);
                this.latestMetricRois = rois;
                this.ocrCache.set(definition.metric, entry);
                if (definition.metric === 'exp' && this.latestExpExactCandidate?.capturedAt === capturedAt
                    && this.latestExpExactCandidate.barConsistency === 'match') {
                    // Keep the successful scale. Failure leaves the cursor advanced,
                    // so the next independent frame tries another scale without extra jobs.
                    this.enhancementCursors.set('exp', selectedEnhancement.variantIndex);
                }
                this.setOcrDiagnostic(definition.metric, 'ready', value, reading, selectedEnhancement.variantIndex, capturedAt, recognitionPath);
                const exactExp = definition.metric === 'exp'
                    && !expNeedsConfirmation
                    && typeof value === 'object'
                    && 'absolute' in value
                    && assessExpOcrQuality(value, reading.text) === 'exact';
                return { metric: definition.metric, status: 'ready', exactExp, percentageExp: definition.metric === 'exp' && value.percentageOnly === true };
            }
            this.clearOcrMetric(definition.metric, capturedAt, selectedEnhancement.variantIndex, reading, 'parse-failed', recognitionPath);
            if (definition.metric === 'level')
                this.queueRecognitionRetry(definition.metric, capturedAt);
            return { metric: definition.metric, status: 'no-result', exactExp: false };
        }
        // Only the scheduled path supplies this hook. It runs before its frame can be released.
        // selectNextOcrMetric already prioritizes runnable, due requests. Queued
        // requests without a region, with hidden sources or awaiting their interval
        // must not prevent optional work when this pass has no core work to run.
        if (!forcedMetric)
            onIdle?.();
        return { metric: null, status: 'skipped', exactExp: false };
    }
    async runLevelOcr(definition, source, capturedAt, userMinimumConfidence, runId, signal) {
        const minimumConfidence = Math.max(userMinimumConfidence, definition.minimumConfidence ?? 0);
        const review = this.preset.id === 'gcw' ? definition.levelConsensusReview : undefined;
        const reviewMinimum = review ? Math.max(userMinimumConfidence, review.minimumConfidence) : minimumConfidence;
        const current = () => this.ocrRunCanComplete(runId, signal) && capturedAt >= this.minimumSessionSourceAt;
        if (!current())
            return { metric: 'level', status: 'skipped', exactExp: false };
        let enhancementIndex = 0, candidate = null;
        let reading = null, value = null;
        let prepared = null;
        let conflicting = false, reviewed = false;
        let best = null;
        const attempts = [];
        const snapshot = () => {
            const completion = this.ocrCompletions.get('level');
            if (completion)
                this.ocrCompletions.set('level', { ...completion,
                    ...(reading ? { confidence: reading.confidence } : {}), minimumConfidence, attempts,
                    ...(review ? { levelConfirmationMode: reviewed ? 'gcw-review' : 'standard',
                        reviewMinimumConfidence: reviewMinimum } : {}),
                    input: {
                        sourceId: `hud:${this.manualSourceVersions.level ?? 0}`, calibrationRevision: this.regionEpoch,
                        roi: source.source, source: prepared?.source ?? source.source,
                        processed: prepared?.processed ?? null, sourceRect: source.sourceRect,
                        method: definition.imageEnhancements?.[enhancementIndex]?.interpolation === 'pixelated'
                            ? 'luminance-pixelated' : 'luminance-smooth',
                    } });
        };
        const variants = Math.max(1, definition.imageEnhancements?.length ?? 0);
        for (; enhancementIndex < variants; enhancementIndex++) {
            this.ocrDiagnostics.set('level', { status: 'running', capturedAt, lastAttemptAt: capturedAt, enhancementIndex });
            prepared = prepareDefinitionOcrImage(source, definition, enhancementIndex);
            if (!prepared) {
                attempts.push({ enhancementIndex, rawText: '', status: 'no-text' });
                break;
            }
            reading = await this.recognizeOcr(definition, prepared.processed, enhancementIndex > 0 ? definition.fallbackInferenceOptions ?? definition.inferenceOptions : definition.inferenceOptions);
            if (!current())
                return { metric: 'level', status: 'skipped', exactExp: false };
            value = reading ? definition.parser(reading.text, prepared) : null;
            // A confident retry must not overrule a different, parseable digit sequence from this frame.
            const conflict = candidate !== null && value !== null && candidate !== value;
            if (conflict) {
                value = null;
                conflicting = true;
            }
            attempts.push({ enhancementIndex, rawText: reading?.text ?? '',
                ...(reading ? { confidence: reading.confidence, durationMs: reading.durationMs } : {}),
                status: this.ocrFailureStatus(reading, value, minimumConfidence) ?? 'ready' });
            if (conflict)
                break;
            if (value !== null)
                candidate = value;
            if (reading && typeof value === 'number' && !this.ocrFailureStatus(reading, value, reviewMinimum)
                && (!best || reading.confidence > best.reading.confidence))
                best = { reading, value, prepared, enhancementIndex };
            if (!this.ocrFailureStatus(reading, value, minimumConfidence))
                break;
        }
        enhancementIndex = Math.min(enhancementIndex, variants - 1);
        if (review && prepared && !conflicting && best && best.reading.confidence < minimumConfidence) {
            ;
            ({ reading, value, prepared, enhancementIndex } = best);
            reviewed = true;
        }
        const failure = this.ocrFailureStatus(reading, value, reviewed ? reviewMinimum : minimumConfidence);
        if (failure || !reading || typeof value !== 'number') {
            if (review) {
                this.levelResolver.rejectFrame(capturedAt);
                if (!this.levelResolver.progress)
                    this.pendingLevelDiagnostic = null;
            }
            this.clearOcrMetric('level', capturedAt, enhancementIndex, reading ?? undefined, failure ?? 'parse-failed', 'legacy');
            if (!prepared) {
                const diagnostic = this.ocrDiagnostics.get('level');
                const completion = this.ocrCompletions.get('level');
                if (diagnostic)
                    this.ocrDiagnostics.set('level', { ...diagnostic, failureReason: 'preprocess-rejected' });
                if (completion)
                    this.ocrCompletions.set('level', { ...completion, failureReason: 'preprocess-rejected' });
            }
            snapshot();
            this.queueRecognitionRetry('level', capturedAt);
            return { metric: 'level', status: 'no-result', exactExp: false };
        }
        this.ocrCache.set('level', { value, reading, capturedAt });
        this.clearRecognitionRetry('level');
        this.setOcrDiagnostic('level', 'ready', value, reading, enhancementIndex, capturedAt, 'legacy');
        snapshot();
        // Enhancements share one source timestamp and therefore count as one confirmation.
        return { metric: 'level', status: 'ready', exactExp: false };
    }
    async confirmMapNameOnFrame(input) {
        const current = () => input.isAttemptCurrent() && this.ocrRunCanComplete(input.runId, input.signal);
        if (!current())
            return { metric: 'mapName', status: 'skipped', exactExp: false };
        const minimumConfidence = Math.max(MAP_NAME_MINIMUM_CONFIDENCE, input.recognition.minConfidence);
        const enhancement = input.enhancement;
        let reading = input.reading;
        let value = input.value;
        const recognitionPath = input.recognitionPath;
        const selectedText = input.selectedText;
        const prepared = input.prepared;
        let bodyConfidence;
        const originalOcrConfidence = reading?.confidence;
        const clipped = this.ui.mapInkTouchesRight?.(input.source.source)
            ? { value: null, diagnostic: { state: 'clipped', reason: 'edge', evidence: 'pixels' } } : undefined;
        // A misread narrow suffix can lower a line's mean OCR score even though its
        // Han name is clear. Verify that name separately; never lower the threshold.
        const suffixEvidence = clipped ?? (value !== null ? this.ui.verifyMapSuffix(input.source.source, value) : null);
        if (reading && value && reading.confidence < minimumConfidence
            && suffixEvidence?.value && suffixEvidence.diagnostic.evidence === 'pixels' && suffixEvidence.diagnostic.rect) {
            const width = suffixEvidence.diagnostic.rect.x;
            const bodySource = { ...input.source,
                source: cropMapPixels(input.source.source, { x: 0, y: 0, width, height: input.source.source.height }),
                sourceRect: { ...input.source.sourceRect, width: input.source.sourceRect.width * width / input.source.source.width } };
            const bodyPrepared = prepareDefinitionOcrImage(bodySource, input.definition, enhancement.variantIndex);
            const bodyReading = await this.recognizeOcr(input.definition, bodyPrepared.processed, input.definition.inferenceOptions);
            if (!current())
                return { metric: 'mapName', status: 'skipped', exactExp: false };
            if (bodyReading && mapNameFromReading(bodyReading) === splitMapName(suffixEvidence.value).body
                && bodyReading.confidence >= minimumConfidence) {
                bodyConfidence = bodyReading.confidence;
                reading = { ...reading, confidence: bodyConfidence };
            }
        }
        const snapshot = (evidence = prepared, variantIndex = enhancement.variantIndex) => {
            const completion = this.ocrCompletions.get('mapName');
            if (completion)
                this.ocrCompletions.set('mapName', { ...completion, input: {
                        roi: input.source.source, source: evidence.source, processed: evidence.processed,
                        sourceRect: evidence.sourceRect,
                        method: input.definition.imageEnhancements?.[variantIndex]?.interpolation === 'pixelated' ? 'luminance-pixelated' : 'luminance-smooth',
                    }, ...(this.preset.id === 'gcw' ? { attempts: [{
                                enhancementIndex: enhancement.variantIndex, stage: 'primary',
                                scale: input.definition.imageEnhancements?.[enhancement.variantIndex]?.scale,
                                sourceWidth: input.source.source.width, sourceHeight: input.source.source.height,
                                processedWidth: prepared.processed.width, processedHeight: prepared.processed.height,
                                rawText: input.reading?.fullText ?? input.reading?.text ?? '', confidence: input.reading?.confidence,
                                candidates: input.reading?.items?.map(item => ({ text: item.text, polygon: item.polygon })),
                                status: this.ocrFailureStatus(input.reading, input.value, minimumConfidence) ?? 'ready',
                            }] } : {}) });
        };
        const observe = (parsed, ocrReading, variantIndex, path) => {
            const failed = this.ocrFailureStatus(ocrReading, parsed, minimumConfidence);
            const checked = clipped ?? (parsed !== null ? this.ui.verifyMapSuffix(input.source.source, parsed) : null);
            const verified = checked?.value ?? (checked ? null : parsed);
            value = verified;
            return this.mapNameConsensus.observe({
                value: failed ? null : verified,
                suffix: checked ? { ...checked.diagnostic, ...(bodyConfidence === undefined ? {} : { bodyConfidence, ocrConfidence: originalOcrConfidence }) } : undefined,
                confidence: ocrReading?.confidence ?? 0,
                variantIndex,
                capturedAt: input.capturedAt,
                data: failed || verified === null || !ocrReading ? undefined : {
                    entry: { value: verified, reading: ocrReading, capturedAt: input.capturedAt },
                    recognitionPath: path,
                    prepared,
                },
            }, input.recognition.minConfidence);
        };
        const resolution = observe(value, reading, enhancement.variantIndex, recognitionPath);
        // A clear first reading can guide navigation while the shared map state still waits for its second frame.
        const navigationMapName = resolution.accepted?.value
            ?? (resolution.needsIndependentFrame && resolution.diagnostic.reason === 'collecting' && (reading?.confidence ?? 0) >= .95
                ? resolution.diagnostic.candidateValue : undefined);
        // Keep the scheduling opportunity separate from the batch's votes: a
        // deadline discards old evidence, not the ability to recover on new frames.
        if (resolution.needsIndependentFrame)
            this.mapUrgentRemaining = Math.max(1, this.mapUrgentRemaining);
        else if (resolution.accepted && !this.mapFrameChanged)
            this.mapUrgentRemaining = 0;
        this.queueRecognitionRetry('mapName', input.capturedAt);
        const winnerData = resolution.accepted?.data;
        if (winnerData && resolution.accepted) {
            const winner = resolution.accepted;
            this.ocrCache.set('mapName', winnerData.entry);
            if (selectedText && (!winner.suffix || winner.suffix.state === 'not-applicable') && winner.capturedAt === input.capturedAt) {
                this.adaptiveRois.observeText('mapName', input.metricRoi.searchRect, input.metricRoi.source, {
                    rect: selectedText.rect, key: winner.value,
                    confidence: selectedText.confidence, capturedAt: input.capturedAt,
                });
                input.rois.mapName = this.resolveMetricRoi('mapName', input.metricRoi.searchRect, input.metricRoi.source);
                this.latestMetricRois = input.rois;
            }
            this.setOcrDiagnostic('mapName', 'ready', winner.value, winnerData.entry.reading, winner.variantIndex, input.capturedAt, winnerData.recognitionPath);
            if (reading && winner.value !== value) {
                this.ocrCompletions.set('mapName', {
                    rawText: reading.fullText ?? reading.text, value: value ?? winner.value,
                    capturedAt: input.capturedAt, status: 'confirming',
                });
            }
            if (reading && winner.value !== value)
                snapshot();
            else
                snapshot(winnerData.prepared, winner.variantIndex);
            return { metric: 'mapName', status: 'ready', exactExp: false, navigationMapName };
        }
        const failure = this.ocrFailureStatus(reading, value, minimumConfidence);
        if (failure === 'low-confidence' || failure === 'no-text') {
            this.clearOcrMetric('mapName', input.capturedAt, enhancement.variantIndex, reading ?? undefined, failure, recognitionPath);
            const completion = this.ocrCompletions.get('mapName');
            if (completion)
                this.ocrCompletions.set('mapName', { ...completion, confidence: reading?.confidence, minimumConfidence });
            snapshot();
            return { metric: 'mapName', status: 'no-result', exactExp: false };
        }
        if (reading && (value || resolution.diagnostic.suffix)) {
            this.setOcrDiagnostic('mapName', 'confirming', value ?? undefined, reading, enhancement.variantIndex, input.capturedAt, recognitionPath);
            snapshot();
            return { metric: 'mapName', status: 'confirming', exactExp: false, navigationMapName };
        }
        this.clearOcrMetric('mapName', input.capturedAt, enhancement.variantIndex, reading ?? undefined, this.ocrFailureStatus(reading, value, minimumConfidence) ?? 'no-text', recognitionPath);
        snapshot();
        return { metric: 'mapName', status: 'no-result', exactExp: false };
    }
    ocrFailureStatus(reading, value, minimumConfidence) {
        if (!reading || reading.detectedItems === 0)
            return 'no-text';
        if (!reading.text.trim())
            return reading.detectedItems > 0 ? 'low-confidence' : 'no-text';
        if (!Number.isFinite(reading.confidence) || reading.confidence < 0 || reading.confidence > 1
            || reading.confidence < minimumConfidence)
            return 'low-confidence';
        if (value === null)
            return 'parse-failed';
        return null;
    }
    shouldRetryExp(rawText, value) {
        if (this.preset.id === 'gcw' && value?.percentageOnly)
            return false;
        const quality = assessExpOcrQuality(value, rawText);
        return quality !== 'exact';
    }
    expAbsoluteConflictsWithBar(value, bar) {
        return value.absolute !== null
            && value.ratio !== null
            && bar?.ratio !== null
            && bar?.ratio !== undefined
            && Math.abs(bar.ratio - value.ratio) > EXP_BAR_MATCH_TOLERANCE;
    }
    expSourcesAgree(value, bar) {
        return value.absolute !== null
            && value.ratio !== null
            && bar?.ratio !== null
            && bar?.ratio !== undefined
            && Math.abs(bar.ratio - value.ratio) <= EXP_BAR_MATCH_TOLERANCE;
    }
    expNeedsIndependentConfirmation(value, rawText, bar) {
        const quality = assessExpOcrQuality(value, rawText);
        if (quality !== 'exact')
            return false;
        if (this.expBarQuarantined)
            return true;
        return bar?.ratio === null
            || bar?.ratio === undefined
            || value.ratio === null
            || Math.abs(bar.ratio - value.ratio) > EXP_BAR_MATCH_TOLERANCE;
    }
    barTargets(metric) {
        const calibrated = metric === 'exp' || metric === 'hp' || metric === 'mp'
            ? this.colorCalibration[metric]
            : undefined;
        if (calibrated)
            return [calibrated];
        return this.preset.bars.find((entry) => entry.metric === metric)?.colors ?? [];
    }
    confirmConflictingExp(entry) {
        const value = entry.value;
        if (typeof value !== 'object' || !('absolute' in value)
            || value.absolute === null || value.ratio === null) {
            this.pendingExpConflict = null;
            return { confirmed: false, failureReason: 'invalid-exp-range' };
        }
        if (expRequirementRange(value, expPercentagePrecision(entry.reading.text)) === undefined) {
            this.pendingExpConflict = null;
            return { confirmed: false, failureReason: 'invalid-exp-range' };
        }
        const previous = this.pendingExpConflict;
        const elapsed = previous ? entry.capturedAt - previous.entry.capturedAt : Infinity;
        const previousValue = previous?.entry.value;
        const compatible = previous !== null
            && typeof previousValue === 'object'
            && 'absolute' in previousValue
            && expConflictSamplesAreCompatible({
                value: previousValue,
                capturedAt: previous.entry.capturedAt,
                percentagePrecision: expPercentagePrecision(previous.entry.reading.text),
            }, {
                value: value,
                capturedAt: entry.capturedAt,
                percentagePrecision: expPercentagePrecision(entry.reading.text),
            });
        if (compatible) {
            this.pendingExpConflict = null;
            this.expBarQuarantined = true;
            this.expBarRecoveryCount = 0;
            return { confirmed: true };
        }
        const startsNewSequence = previous === null || elapsed > EXP_CONFLICT_CONFIRMATION_MS;
        this.pendingExpConflict = { entry };
        if (startsNewSequence)
            this.requestMetrics(['level']);
        if (startsNewSequence)
            this.requestExpOcr();
        return {
            confirmed: false,
            ...(previous ? { failureReason: 'incompatible-exp-samples' } : {}),
        };
    }
    observeExpBarRecovery(bar, capturedAt) {
        if (!this.expBarQuarantined)
            return;
        const cached = this.ocrCache.get('exp');
        const value = cached?.value;
        const freshExact = cached
            && capturedAt >= cached.capturedAt
            && capturedAt - cached.capturedAt <= EXP_CONFLICT_CONFIRMATION_MS
            && typeof value === 'object'
            && 'absolute' in value
            && value.absolute !== null
            && value.ratio !== null;
        if (!freshExact || bar.ratio === null) {
            this.expBarRecoveryCount = 0;
            return;
        }
        if (Math.abs(bar.ratio - value.ratio) <= EXP_BAR_MATCH_TOLERANCE) {
            this.expBarRecoveryCount += 1;
            if (this.expBarRecoveryCount >= EXP_BAR_RECOVERY_SAMPLES) {
                this.expBarQuarantined = false;
                this.expBarRecoveryCount = 0;
            }
            return;
        }
        this.expBarRecoveryCount = 0;
    }
    async runSettlementOcr(frame, dimensions, rois, capturedAt, changeThreshold, recognition, mesosVisibility, mesosContinuityId, requestedMetrics, signal) {
        const manualMesosEpoch = this.manualMesos ? this.regionEpoch : undefined;
        try {
            await this.ocrTask?.promise;
        }
        catch {
            // The final sample can still retry its requested metrics.
        }
        for (const metric of new Set(requestedMetrics)) {
            if (signal?.aborted)
                return;
            if (!this.recoveryBackoff.ready())
                return;
            if (!this.activeRecognitionMetrics.has(metric))
                continue;
            try {
                await this.runOneOcr(frame, dimensions, rois, capturedAt, changeThreshold, recognition, mesosVisibility, mesosContinuityId, null, metric, signal);
                this.lastOcrError = undefined;
                this.recoveryBackoff.success();
            }
            catch (error) {
                if (metric === 'mesos' && manualMesosEpoch === this.regionEpoch && this.ocrRunIsCurrent(undefined, signal)) {
                    this.clearOcrMetric(metric, capturedAt);
                }
                this.handleOcrFailure(error);
                this.lastOcrError = error instanceof Error ? `ocr: ${error.message}` : 'ocr: unavailable';
            }
        }
    }
    numericReading(metric, capturedAt) {
        const cached = this.ocrCache.get(metric);
        if (!cached || typeof cached.value !== 'number')
            return unavailable(capturedAt);
        return {
            ...available(cached.value, cached.reading.confidence, 'ocr', cached.capturedAt, cached.reading.text),
            ocrValue: cached.value,
        };
    }
    takeExpExactEvidence(level, deliveredAt) {
        const cached = this.ocrCache.get('exp');
        const value = cached?.value;
        if (!cached
            || cached.expPublished !== false
            || !cached.expConfirmation
            || cached.capturedAt < this.minimumSessionSourceAt
            || typeof value !== 'object'
            || !('absolute' in value)
            || value.absolute === null
            || value.ratio === null) {
            return null;
        }
        const resolvedLevel = level.confirmation === 'consensus' && typeof level.value === 'number'
            ? level.value
            : null;
        if (resolvedLevel === null)
            return null;
        cached.expPublished = true;
        return {
            value: { ...value, absolute: value.absolute, ratio: value.ratio },
            level: resolvedLevel,
            levelSourceAt: level.capturedAt,
            confidence: cached.reading.confidence,
            percentagePrecision: value.percentagePrecision ?? expPercentagePrecision(cached.reading.text),
            sourceAt: cached.capturedAt,
            deliveredAt,
            confirmation: cached.expConfirmation,
        };
    }
    takeExpExactCandidate(level, deliveredAt) {
        if (this.ocrCache.get('exp')?.value?.percentageOnly)
            return null;
        const candidate = this.latestExpExactCandidate;
        if (!candidate || candidate.capturedAt < this.minimumSessionSourceAt || candidate.capturedAt > deliveredAt)
            return null;
        const resolvedLevel = level.confirmation === 'consensus' && typeof level.value === 'number'
            ? level.value
            : null;
        return {
            value: candidate.value,
            level: resolvedLevel,
            levelSourceAt: resolvedLevel === null ? null : level.capturedAt,
            confidence: candidate.confidence,
            percentagePrecision: candidate.percentagePrecision,
            sourceAt: candidate.capturedAt,
            deliveredAt,
            barConsistency: candidate.barConsistency,
            recognitionPath: candidate.recognitionPath,
            ...(candidate.rawText ? { rawText: candidate.rawText } : {}),
        };
    }
    setOcrDiagnostic(metric, status, value, reading, enhancementIndex, capturedAt, recognitionPath, confirmationFailureReason) {
        const failureReason = metric === 'exp' && parseExpText(reading.text).ambiguous ? 'ambiguous-exp' : undefined;
        this.ocrCompletions.set(metric, { rawText: reading.fullText ?? reading.text, value, capturedAt, completedAt: Date.now(), status, failureReason,
            ...(reading.formatRecoveries?.length ? { attempts: [{ enhancementIndex, rawText: reading.fullText ?? reading.text,
                        normalizedText: reading.text, formatRecoveries: reading.formatRecoveries, confidence: reading.confidence,
                        durationMs: reading.durationMs, status: 'ready' }] } : {}) });
        const cachedAccepted = this.ocrCache.get(metric)?.value;
        const expCandidate = metric === 'exp' ? this.latestExpExactCandidate?.value : undefined;
        const candidateValue = status === 'confirming' ? expCandidate ?? value : value;
        const acceptedValue = status === 'ready' ? value : cachedAccepted;
        this.ocrDiagnostics.set(metric, {
            status,
            scheduling: this.ocrDiagnostics.get(metric)?.scheduling,
            ...(failureReason ? { failureReason } : {}),
            ...(value !== undefined ? { value } : {}),
            ...(candidateValue !== undefined && candidateValue !== null ? { candidateValue } : {}),
            ...(acceptedValue !== undefined && acceptedValue !== null ? { acceptedValue } : {}),
            ...(status === 'confirming' ? {
                confirmedSamples: confirmationFailureReason === 'invalid-exp-range' ? 0 : 1,
                targetSamples: 2,
                pendingSince: capturedAt,
            } : {}),
            ...(confirmationFailureReason ? { confirmationFailureReason } : {}),
            rawText: reading.fullText ?? reading.text,
            ...(reading.fullText && reading.fullText !== reading.text ? { selectedText: reading.text } : {}),
            confidence: reading.confidence,
            enhancementIndex,
            lastAttemptAt: capturedAt,
            durationMs: reading.durationMs,
            ...(recognitionPath ? { recognitionPath } : {}),
            capturedAt,
        });
    }
    syncPendingLevelDiagnostic(rawLevel, resolvedLevel, prioritizeSuccessfulEnhancement) {
        const current = this.ocrDiagnostics.get('level');
        if (!current || rawLevel.availability !== 'available' || typeof rawLevel.value !== 'number')
            return;
        const previous = this.pendingLevelDiagnostic;
        const candidateChanged = previous?.candidateValue !== rawLevel.value;
        const { acceptedValue: _acceptedValue, failureReason: _failureReason, reviewFailureReason: _reviewFailureReason, ...base } = current;
        const acceptedValue = resolvedLevel.availability === 'available'
            && typeof resolvedLevel.value === 'number'
            ? resolvedLevel.value
            : null;
        const diagnostic = {
            ...base,
            status: 'confirming',
            value: rawLevel.value,
            candidateValue: rawLevel.value,
            ...(acceptedValue === null ? {} : { acceptedValue }),
            confirmedSamples: this.levelResolver.progress?.samples ?? 0,
            targetSamples: this.levelResolver.progress?.target ?? (this.ocrCompletions.get('level')?.levelConfirmationMode === 'gcw-review' ? 3 : 2),
            pendingSince: candidateChanged
                ? rawLevel.capturedAt
                : previous?.pendingSince ?? rawLevel.capturedAt,
            capturedAt: rawLevel.capturedAt,
        };
        const completion = this.ocrCompletions.get('level');
        if (completion)
            this.ocrCompletions.set('level', { ...completion, status: 'confirming',
                ...(completion.reviewMinimumConfidence !== undefined ? { levelConfirmationMode: this.levelResolver.progress?.mode } : {}) });
        this.pendingLevelDiagnostic = diagnostic;
        this.ocrDiagnostics.set('level', diagnostic);
        if (prioritizeSuccessfulEnhancement && typeof current.enhancementIndex === 'number') {
            this.levelConfirmationEnhancementIndex = current.enhancementIndex;
        }
    }
    clearOcrMetric(metric, capturedAt, enhancementIndex, reading, failureStatus = 'no-result', recognitionPath) {
        const failureReason = failureStatus === 'ambiguous-exp' || metric === 'exp' && reading && parseExpText(reading.text).ambiguous
            ? 'ambiguous-exp' : failureStatus === 'no-result' ? undefined : failureStatus;
        if (failureStatus === 'ambiguous-exp')
            failureStatus = 'parse-failed';
        this.ocrCompletions.set(metric, { rawText: reading?.fullText ?? reading?.text ?? '', capturedAt, completedAt: Date.now(), status: failureStatus, failureReason,
            ...(reading?.formatRecoveries?.length ? { attempts: [{ enhancementIndex: enhancementIndex ?? 0,
                        rawText: reading.fullText ?? reading.text, normalizedText: reading.text, formatRecoveries: reading.formatRecoveries,
                        confidence: reading.confidence, durationMs: reading.durationMs,
                        status: failureStatus === 'low-confidence' ? 'low-confidence' : 'parse-failed' }] } : {}) });
        const keepCachedValue = metric === 'mesos' && !this.manualMesos
            || metric === 'jobName'
            || (metric === 'mapName' && this.mapNameConsensus.value !== null);
        if (!keepCachedValue)
            this.ocrCache.delete(metric);
        if (metric === 'exp')
            this.requestExpOcr();
        if (metric === 'level' && this.pendingLevelDiagnostic) {
            const reviewFailureReason = failureStatus === 'no-text'
                || failureStatus === 'parse-failed'
                || failureStatus === 'low-confidence'
                ? failureStatus
                : undefined;
            const diagnostic = {
                ...this.pendingLevelDiagnostic,
                status: 'confirming',
                ...(enhancementIndex === undefined ? {} : { enhancementIndex }),
                lastAttemptAt: capturedAt,
                ...(reading?.durationMs === undefined ? {} : { durationMs: reading.durationMs }),
                ...(reviewFailureReason ? { reviewFailureReason } : {}),
                capturedAt,
            };
            this.pendingLevelDiagnostic = diagnostic;
            this.ocrDiagnostics.set(metric, diagnostic);
            return;
        }
        if (reading) {
            this.ocrDiagnostics.set(metric, {
                status: failureStatus,
                rawText: reading.fullText ?? reading.text,
                ...(reading.fullText && reading.fullText !== reading.text ? { selectedText: reading.text } : {}),
                confidence: reading.confidence || reading.bestConfidence,
                enhancementIndex: enhancementIndex ?? 0,
                lastAttemptAt: capturedAt,
                durationMs: reading.durationMs,
                ...(recognitionPath ? { recognitionPath } : {}),
                ...(failureStatus === 'no-text' || failureStatus === 'parse-failed' || failureStatus === 'low-confidence'
                    ? { failureReason }
                    : {}),
                capturedAt,
            });
            return;
        }
        this.ocrDiagnostics.set(metric, {
            status: failureStatus,
            ...(enhancementIndex === undefined ? {} : { enhancementIndex }),
            ...(recognitionPath ? { recognitionPath } : {}),
            lastAttemptAt: capturedAt,
            ...(failureStatus === 'no-text' || failureStatus === 'parse-failed' || failureStatus === 'low-confidence'
                ? { failureReason }
                : {}),
            capturedAt,
        });
    }
    syncExpDiagnostic(exp, capturedAt) {
        if (exp.availability !== 'available' || exp.source !== 'bar')
            return;
        const current = this.ocrDiagnostics.get('exp');
        if (current && current.status !== 'ready')
            return;
        this.ocrDiagnostics.set('exp', { status: 'confirming', capturedAt });
    }
    metricDiagnostics(_level, mesosVisibility, capturedAt) {
        const metrics = Object.fromEntries(this.ocrDiagnostics);
        const mapConfirmation = this.mapNameConsensus.snapshot(capturedAt);
        performanceDiagnostics.setMapConfirmation({ state: mapConfirmation.state, reason: mapConfirmation.reason,
            expirationReason: mapConfirmation.expirationReason, sampleGapMs: mapConfirmation.sampleGapMs,
            windowMs: mapConfirmation.windowMs, expiresAt: mapConfirmation.expiresAt });
        if (metrics.mapName) {
            metrics.mapName = {
                ...metrics.mapName, mapConfirmation,
                ...(mapConfirmation.state === 'confirming' ? {
                    candidateValue: mapConfirmation.candidateValue,
                    confirmedSamples: mapConfirmation.confirmedSamples,
                    targetSamples: mapConfirmation.targetSamples,
                    pendingSince: mapConfirmation.pendingSince,
                } : {}),
                ...(this.ocrCache.get('mapName') ? { acceptedValue: this.ocrCache.get('mapName').value } : {}),
            };
        }
        if (this.latestMetricRois) {
            for (const metric of Object.keys(this.latestMetricRois)) {
                const roi = this.latestMetricRois[metric];
                metrics[metric] = metrics[metric]
                    ? { ...metrics[metric], roi }
                    : { status: roi.status === 'searching' ? 'queued' : 'no-result', roi, capturedAt };
            }
        }
        for (const metric of this.configuredDisabledMetrics) {
            if (metric === this.recognitionDiagnosticMetric)
                continue;
            metrics[metric] = {
                ...(metrics[metric]?.roi ? { roi: metrics[metric].roi } : {}),
                status: 'disabled',
                capturedAt,
            };
        }
        if (!this.configuredDisabledMetrics.has('mesos') && mesosVisibility === 'hidden') {
            metrics.mesos = { ...metrics.mesos, status: 'source-hidden', capturedAt };
        }
        else if (!this.configuredDisabledMetrics.has('mesos')
            && mesosVisibility === 'uncertain'
            && metrics.mesos?.value === undefined) {
            metrics.mesos = { ...metrics.mesos, status: 'source-hidden', capturedAt };
        }
        for (const [metric, completion] of this.ocrCompletions) {
            if (metrics[metric])
                metrics[metric] = { ...metrics[metric], completion,
                    ...(completion.failureReason && !metrics[metric].failureReason ? { failureReason: completion.failureReason } : {}) };
        }
        for (const metric of this.unlocatedMetrics)
            metrics[metric] = { status: 'no-result', failureReason: 'layout-unavailable', capturedAt };
        for (const metric of ['hp', 'mp']) {
            const cached = this.ocrCache.get(metric), bar = cached?.resourceBarAtCapture;
            const diagnostic = metrics[metric];
            if (!diagnostic || this.configuredDisabledMetrics.has(metric) || this.manualActive.has(metric))
                continue;
            if (this.preset.bars.some(bar => bar.metric === metric) && this.fixedLayoutProfile
                && (!this.fixedLayoutProfile.autoRois?.[metric]?.barRect || this.unverifiedBars.has(metric))) {
                metrics[metric] = { ...diagnostic, failureReason: 'layout-unavailable' };
                // Diagnose the OCR frame itself; a newer bar can legitimately differ while OCR queues.
            }
            else if (diagnostic.status === 'ready' && cached && typeof cached.value === 'object' && 'current' in cached.value
                && bar?.ratio != null && Math.abs((exactResourceRatio(cached.value) ?? bar.ratio) - bar.ratio) > RESOURCE_RATIO_TOLERANCE) {
                metrics[metric] = { ...diagnostic, failureReason: 'resource-bar-conflict', candidateValue: cached.value,
                    acceptedValue: { current: null, max: null, ratio: bar.ratio } };
            }
        }
        for (const [metric, start] of this.lastStart) {
            if (metrics[metric])
                metrics[metric] = { ...metrics[metric], lastStart: start };
        }
        return metrics;
    }
    textReading(metric, capturedAt) {
        const cached = this.ocrCache.get(metric);
        return cached && typeof cached.value === 'string'
            ? available(cached.value, cached.reading.confidence, 'ocr', cached.capturedAt, cached.reading.text)
            : unavailable(capturedAt);
    }
    expReading(bar, capturedAt, recognition) {
        if (this.pendingExpConflict
            && capturedAt - this.pendingExpConflict.entry.capturedAt > EXP_CONFLICT_CONFIRMATION_MS) {
            this.pendingExpConflict = null;
        }
        if (this.manualActive.has('exp'))
            return this.manualReading('exp', capturedAt);
        const pending = this.pendingExpConflict?.entry ?? null;
        const cached = this.ocrCache.get('exp');
        const selected = pending ?? cached;
        const ocr = selected && typeof selected.value === 'object' && 'absolute' in selected.value ? selected : null;
        const definition = this.preset.ocr.find((entry) => entry.metric === 'exp');
        const maxIntervalMs = metricRecognitionRefreshIntervalMs(recognition, 'exp', definition?.intervalMs ?? 1_000, definition?.maxIntervalMs ?? 2_000);
        const candidate = ocr ? {
            value: ocr.value,
            confidence: ocr.reading.confidence,
            capturedAt: ocr.capturedAt,
            rawText: ocr.reading.text,
            barRatioAtCapture: ocr.expBarRatioAtCapture,
        } : null;
        const reading = fuseExpCandidates(candidate, this.expBarQuarantined ? undefined : bar, capturedAt, pending !== null ? EXP_CONFLICT_CONFIRMATION_MS : maxIntervalMs * 1.5);
        if (reading.value && candidate?.value.percentageRounding && reading.capturedAt === candidate.capturedAt) {
            return { ...reading, value: { ...reading.value, percentageRounding: candidate.value.percentageRounding,
                    percentagePrecision: candidate.value.percentagePrecision } };
        }
        return reading.value && candidate?.value.percentageOnly && reading.capturedAt === candidate.capturedAt
            ? { ...reading, value: { ...reading.value, percentageOnly: true, percentagePrecision: 2 } } : reading;
    }
    takeExpPercentCandidate(level, deliveredAt) {
        if (this.preset.id !== 'gcw')
            return undefined;
        const cached = this.ocrCache.get('exp'), value = cached?.value;
        if (!cached || !value?.percentageOnly || value.ratio == null || cached.capturedAt < this.minimumSessionSourceAt || cached.capturedAt > deliveredAt)
            return undefined;
        return { ratio: value.ratio, percentagePrecision: value.percentagePrecision ?? 2,
            level: level.value, levelSourceAt: level.value == null ? null : level.capturedAt,
            sourceAt: cached.capturedAt, deliveredAt, confidence: cached.reading.confidence,
            ...(this.manualConfigured ? { sourceId: `${this.manualActive.has('exp') ? 'manual' : 'hud'}:${this.manualSourceVersions.exp ?? 0}` } : {}) };
    }
    resourceReading(metric, bar, capturedAt, recognition) {
        if (this.manualActive.has(metric))
            return this.manualReading(metric, capturedAt);
        const cached = this.ocrCache.get(metric);
        const ocr = cached && typeof cached.value === 'object' && 'current' in cached.value ? cached : null;
        const definition = this.preset.ocr.find((entry) => entry.metric === metric);
        const maxIntervalMs = metricRecognitionRefreshIntervalMs(recognition, metric, definition?.intervalMs ?? 1_000, definition?.maxIntervalMs ?? 4_000);
        const candidate = ocr ? {
            value: ocr.value,
            confidence: ocr.reading.confidence,
            capturedAt: ocr.capturedAt,
            rawText: ocr.reading.text,
        } : null;
        return fuseResourceCandidates(candidate, bar, capturedAt, maxIntervalMs * 1.5);
    }
    manualReading(metric, capturedAt) {
        const cached = this.ocrCache.get(metric);
        return cached && capturedAt - cached.capturedAt <= 10_000
            ? available(cached.value, cached.reading.confidence, 'ocr', cached.capturedAt, cached.reading.text)
            : unavailable(capturedAt);
    }
    async verifyClassicExp(definition, source, capturedAt, minimumConfidence, current, manual, structure, deferFirstFailure = false) {
        const epoch = this.regionEpoch;
        const isCurrent = () => current() && epoch === this.regionEpoch && capturedAt >= this.minimumSessionSourceAt;
        const result = await this.classicExpVerifier.recognize({ source, structure, definition, minimumConfidence, manual,
            deferFirstFailure, isCurrent, key: JSON.stringify([manual, this.regionEpoch, this.minimumSessionSourceAt,
                this.preset.remoteResources.ocrModels.recognition.name, this.preset.remoteResources.ocrModels.recognition.version,
                source.sourceRect, source.source.width, source.source.height]),
            retryWouldExpire: (cost, calls) => {
                const task = this.ocrTask, pending = this.pendingOcrCapture, now = Date.now();
                if (!task || task.metric !== 'exp' || task.capturedAt !== capturedAt || pending?.runId !== task.id
                    || pending.capturedAt <= capturedAt || now - pending.queuedAt >= pending.maximumAgeMs)
                    return false;
                const inferenceMs = (now - task.startedAt) / calls;
                return now - capturedAt + cost * inferenceMs >= CLASSIC_EXP_FRESHNESS_MS;
            },
            shouldYield: () => {
                if (manual || this.expFallbackYieldedToMap || this.samplingIntervalMs >= 2000 || !this.ocrTask
                    || !this.pendingOcrCapture || this.pendingOcrCapture.capturedAt <= capturedAt
                    || Date.now() - this.ocrTask.startedAt < 2000)
                    return false;
                this.expFallbackYieldedToMap = true;
                return true;
            },
            recognize: (image, fallback) => this.recognizeOcr(definition, image, fallback ? definition.fallbackInferenceOptions ?? definition.inferenceOptions : definition.inferenceOptions) });
        if (isCurrent())
            this.classicExpVerification = { capturedAt, result };
        return result;
    }
    // An unfinished verification is neither a confirmation nor a failed read.
    // Keep the previous frame's pending evidence with its original timestamp.
    deferClassicExp(verification, capturedAt) {
        this.requestExpOcr();
        const attempt = verification.attempts.at(-1);
        this.ocrCompletions.set('exp', { rawText: verification.reading?.text ?? '', capturedAt, completedAt: Date.now(),
            status: attempt?.status === 'ready' ? 'no-result' : attempt?.status ?? 'no-result',
            failureReason: attempt?.status === 'ready' ? undefined : attempt?.status });
        this.ocrDiagnostics.set('exp', { ...this.ocrDiagnostics.get('exp'), status: 'queued', capturedAt });
        return { metric: 'exp', status: 'skipped', exactExp: false };
    }
    async runManualOcr(definition, source, capturedAt, minimumConfidence, current) {
        const epoch = this.regionEpoch;
        const metric = definition.metric;
        const minimum = Math.max(minimumConfidence, metric === 'level' ? .9 : minimumConfidence);
        let prepared = source, enhancementIndex = 0, conflicting = false;
        let reading = null, value = null, candidate = null;
        const resourceAttempts = [];
        const artaleNumbers = this.preset.id === 'artale' && metric === 'exp' ? prepareArtaleExpNumbers(source, true) : null;
        const verification = this.preset.id === 'mxdc' && metric === 'exp'
            ? await this.verifyClassicExp(definition, source, capturedAt, minimum, current, true) : null;
        if (verification) {
            if (verification.status === 'cancelled')
                return { metric, status: 'skipped', exactExp: false };
            if (verification.status === 'deferred')
                return this.deferClassicExp(verification, capturedAt);
            prepared = verification.input;
            reading = verification.reading;
            value = verification.value;
            enhancementIndex = Math.max(0, verification.attempts.length - 1);
        }
        const maximumAttempts = 2;
        // Long lines can disappear at a large scale. Retry the same crop at a smaller size.
        for (; !verification && enhancementIndex < maximumAttempts; enhancementIndex++) {
            prepared = artaleNumbers ? enhancementIndex === 0 ? artaleNumbers : enhancePreparedOcrImage(source, definition.fallbackImageEnhancement)
                : this.preset.id === 'artale' && metric === 'exp' && enhancementIndex === 0
                    ? enhancePreparedOcrImage(source, definition.fallbackImageEnhancement)
                    : prepareManualOcrImage(source, definition, enhancementIndex);
            reading = await this.ocrEngine.recognize(prepared.processed, definition.inferenceOptions);
            if (!current() || epoch !== this.regionEpoch || capturedAt < this.minimumSessionSourceAt)
                return { metric, status: 'skipped', exactExp: false };
            if (reading)
                reading = this.normalizeResourceReading(metric, reading);
            value = reading ? (this.preset.attributes?.parseText ?? parseManualText)(metric, reading.text) : null;
            if (this.preset.id === 'gcw' && metric === 'exp' && reading)
                value = gcwPercentageValue(source.source, reading.text) ?? value;
            if (this.preset.id === 'mxdc' && (metric === 'hp' || metric === 'mp') || this.preset.id === 'artale' && metric === 'exp')
                resourceAttempts.push({
                    enhancementIndex, ...(this.preset.id === 'artale' && metric === 'exp'
                        ? { selectionReason: artaleNumbers ? enhancementIndex === 0 ? 'artale-numbers:manual' : 'artale-full-slot:manual'
                                : enhancementIndex === 0 ? 'manual:luminance-pixelated' : 'manual:manual-smooth',
                            sourceRegion: prepared.sourceRect, sourceWidth: prepared.source.width, sourceHeight: prepared.source.height,
                            processedWidth: prepared.processed.width, processedHeight: prepared.processed.height,
                            detectedItems: reading?.detectedItems, acceptedItems: reading?.acceptedItems } : {}),
                    rawText: reading?.fullText ?? reading?.text ?? '', confidence: reading?.confidence,
                    durationMs: reading?.durationMs, formatRecoveries: reading?.formatRecoveries,
                    ...(reading?.formatRecoveries?.length ? { normalizedText: reading.text } : {}),
                    status: this.ocrFailureStatus(reading, value, minimum) ?? 'ready',
                    failureReason: this.ocrFailureStatus(reading, value, minimum) ?? undefined,
                });
            if (candidate !== null && value !== null && JSON.stringify(candidate) !== JSON.stringify(value)) {
                value = null;
                conflicting = true;
                break;
            }
            if (value !== null)
                candidate = value;
            if (reading && Number.isFinite(reading.confidence) && reading.confidence >= minimum && value !== null)
                break;
        }
        if (!verification)
            enhancementIndex = Math.min(enhancementIndex, maximumAttempts - 1);
        const snapshot = () => {
            const completion = this.ocrCompletions.get(metric);
            if (completion)
                this.ocrCompletions.set(metric, { ...completion,
                    ...(resourceAttempts.length ? { attempts: resourceAttempts } : {}),
                    ...(reading ? { confidence: reading.confidence } : {}), minimumConfidence: minimum,
                    input: { roi: source.source, source: prepared.source, processed: prepared.processed, sourceRect: prepared.sourceRect,
                        method: verification?.method ?? (this.preset.id === 'artale' && metric === 'exp' && (artaleNumbers || enhancementIndex === 0)
                            ? 'luminance-pixelated' : 'manual-smooth'), sourceId: `manual:${this.manualSourceVersions[metric] ?? 0}`, calibrationRevision: epoch } });
        };
        if (!reading || !Number.isFinite(reading.confidence) || reading.confidence < minimum || value === null) {
            this.manualPending.delete(metric);
            if (metric === 'level')
                this.levelResolver.reset();
            this.ocrCache.delete(metric);
            if (metric === 'exp')
                this.latestExpExactCandidate = null;
            this.clearOcrMetric(metric, capturedAt, enhancementIndex, reading ?? undefined, verification?.status === 'conflict' || conflicting && metric === 'exp' ? 'ambiguous-exp'
                : this.ocrFailureStatus(reading, value, minimum) ?? 'parse-failed');
            snapshot();
            return { metric, status: 'no-result', exactExp: false };
        }
        if (metric === 'exp') {
            const exp = value;
            value = { ...exp, sourceId: `manual:${this.manualSourceVersions.exp ?? 0}` };
            this.latestExpExactCandidate = exp.percentageOnly ? null : { value: value, confidence: reading.confidence,
                capturedAt, percentagePrecision: exp.percentagePrecision ?? 0, barConsistency: 'unavailable', recognitionPath: 'legacy', rawText: reading.text };
        }
        const entry = { value, reading, capturedAt, ...(metric === 'exp' ? { expPublished: false, expConfirmation: 'consensus' } : {}) };
        const previous = this.manualPending.get(metric);
        this.manualPending.set(metric, entry);
        const percentageOnly = metric === 'exp' && value.percentageOnly === true;
        let confirmed = metric === 'level' || percentageOnly; // Independent percentage confirmation belongs to the validator.
        if (!percentageOnly && previous && capturedAt > previous.capturedAt && capturedAt - previous.capturedAt <= 15_000) {
            if (metric === 'exp') {
                const before = previous.value, after = value;
                const left = expRequirementRange(before, before.percentagePrecision), right = expRequirementRange(after, after.percentagePrecision);
                confirmed = after.absolute >= before.absolute && left !== undefined && right !== undefined
                    && (!left || !right || !!intersectExpRequirementRanges([left, right]));
            }
            else if (metric === 'hp' || metric === 'mp')
                confirmed = previous.value.max === value.max;
            else
                confirmed = previous.value === value;
        }
        if (confirmed)
            this.ocrCache.set(metric, entry);
        else
            this.requestMetrics([metric]);
        this.setOcrDiagnostic(metric, confirmed ? 'ready' : 'confirming', value, reading, enhancementIndex, capturedAt, 'legacy');
        snapshot();
        return { metric, status: confirmed ? 'ready' : 'confirming', percentageExp: percentageOnly, exactExp: confirmed && metric === 'exp' && !percentageOnly };
    }
    dimensions(frame, fallbackWidth, fallbackHeight) {
        if (isImageDataSource(frame))
            return { width: frame.width, height: frame.height };
        if (typeof ImageBitmap !== 'undefined' && frame instanceof ImageBitmap)
            return { width: frame.width, height: frame.height };
        const video = frame;
        return { width: video.videoWidth || fallbackWidth, height: video.videoHeight || fallbackHeight };
    }
}
