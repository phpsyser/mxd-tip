// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
export class OcrEngineFailure extends Error {
    constructor() { super('OCR engine prediction failed'); this.name = 'OcrEngineFailure'; }
}
export function classifyOcrError(error) {
    const name = error && typeof error === 'object' && 'name' in error && typeof error.name === 'string'
        ? error.name
        : '';
    if (name === 'AbortError' || name === 'OcrEngineResetError')
        return { code: 'cancelled', resetEngine: false };
    // Prediction timeouts already invalidate the engine inside OcrEngine.
    if (name === 'OcrPredictionTimeoutError')
        return { code: 'ocr-timeout', resetEngine: false };
    if (name === 'MxdcOcrTaskTimeoutError')
        return { code: 'ocr-timeout', resetEngine: true };
    if (name === 'OcrEngineFailure')
        return { code: 'ocr-engine-error', resetEngine: true };
    if (name === 'InvalidStateError' || name === 'IndexSizeError' || name === 'SecurityError')
        return { code: 'image-error', resetEngine: false };
    return { code: 'ocr-unknown-error', resetEngine: false };
}
export class OcrRecoveryBackoff {
    failures = 0;
    retryAt = 0;
    ready(now = Date.now()) { return now >= this.retryAt; }
    success() { this.failures = 0; this.retryAt = 0; }
    fail(now = Date.now()) {
        this.failures = Math.min(this.failures + 1, 6);
        const delay = Math.min(30_000, 1_000 * 2 ** (this.failures - 1));
        this.retryAt = now + delay;
        return delay;
    }
}
