// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { prepareOcrImage } from '../../core/image.js';
import { parseExp, parseMesos } from '../mxdc/parsers.js';
import { locateGcwExpLabel } from './layout-locator.js';
/** Colored bracket strokes establish the split, independently of OCR text. */
export function gcwExpBrackets(image) {
    return gcwTextBrackets(image, 'exp') ?? gcwTextBrackets(image, 'exp', true);
}
/** A hidden balance moves the bracket directly beside EXP; a failed integer OCR does not. */
function gcwPercentageLayout(image, opening) {
    if (!opening)
        return false;
    const label = locateGcwExpLabel(image, opening);
    if (!label)
        return false;
    const bracketOffset = (opening.left - label.left) / label.scaleX;
    if (bracketOffset < 25 || bracketOffset > 31)
        return false;
    const isWhite = (x, y) => {
        const i = (y * image.width + x) * 4;
        return image.data[i] > 190 && image.data[i + 1] > 190 && image.data[i + 2] > 190;
    };
    for (let x = Math.floor(label.left); x < label.right; x++)
        if (isWhite(x, 0))
            return false;
    if (label.left < label.scaleX) {
        for (let y = 0; y <= opening.bottom; y++)
            if (isWhite(0, y))
                return false;
    }
    // Allow for antialiasing at the period before checking the gap for digits.
    for (let x = Math.ceil(label.right + label.scaleX); x < opening.left; x++) {
        for (let y = opening.top; y <= opening.bottom; y++)
            if (isWhite(x, y))
                return false;
    }
    return true;
}
export function gcwPercentageValue(image, text) {
    const normalized = text.normalize('NFKC').trim().replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
    if (!/^EXP\s*\.?\s*\[\s*\d{1,3}\.\d{2}\s*%\s*\]$/i.test(normalized))
        return null;
    const value = parseExp(normalized);
    if (value?.absolute !== null || value.ratio === null)
        return null;
    if (!gcwPercentageBrackets(image))
        return null;
    return { ...value, percentageOnly: true, percentagePrecision: 2 };
}
function gcwPercentageBrackets(image, colorPair = gcwExpBrackets(image)) {
    // Screen capture can wash out the bracket color while preserving its shape.
    const pair = colorPair ?? findTextBrackets(image, 'exp', 'luminance');
    return pair && gcwPercentageLayout(image, pair.left) ? pair : null;
}
/** Resource brackets enclose the entire fraction, rather than just a percentage. */
export function gcwTextBrackets(image, kind, compressed = kind === 'resource') {
    return findTextBrackets(image, kind, compressed ? 'compressed' : 'color');
}
function touchesCropEdge(glyph, { width, height }) {
    return glyph.left === 0 || glyph.top === 0 || glyph.right === width - 1 || glyph.bottom === height - 1;
}
function findTextBrackets(image, kind, mode, inspectEdges = false) {
    const { width, height, data } = image;
    const compressed = mode === 'compressed';
    const luminance = (x, y) => {
        const i = (y * width + x) * 4;
        return (data[i] + 2 * data[i + 1] + data[i + 2]) / 4;
    };
    const rowBackground = mode === 'luminance' ? Array.from({ length: height }, (_, y) => {
        const row = Array.from({ length: width }, (_, x) => luminance(x, y)).sort((a, b) => a - b);
        return row[Math.floor(width / 4)];
    }) : undefined;
    const mask = new Set();
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
            if (rowBackground) {
                if (luminance(x, y) - rowBackground[y] >= 40)
                    mask.add(y * width + x);
                continue;
            }
            const i = (y * width + x) * 4;
            // Video chroma subsampling pushes the lime brackets towards yellow.
            // Still require two complete, aligned bracket shapes below.
            if (data[i + 1] > 100 && data[i + 1] - data[i] > (compressed ? 2 : 12)
                && data[i + 1] - data[i + 2] > (compressed ? 12 : 25))
                mask.add(y * width + x);
        }
    const glyphs = [];
    while (mask.size) {
        const first = mask.values().next().value, queue = [first], pixels = new Set();
        let left = width, right = 0, top = height, bottom = 0;
        mask.delete(first);
        for (let i = 0; i < queue.length; i++) {
            const p = queue[i], x = p % width, y = Math.floor(p / width);
            pixels.add(p);
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
            for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++) {
                    const nx = x + dx, ny = y + dy, next = ny * width + nx;
                    if (nx >= 0 && nx < width && ny >= 0 && ny < height && mask.delete(next))
                        queue.push(next);
                }
        }
        const h = bottom - top + 1, w = right - left + 1;
        const glyph = { left, right, top, bottom, pixels };
        if (h >= 4 && w >= 2 && w <= h * .65 && (inspectEdges || !touchesCropEdge(glyph, image)))
            glyphs.push(glyph);
    }
    const bracket = (g, opening) => {
        const h = g.bottom - g.top + 1, w = g.right - g.left + 1;
        const stemX = opening ? g.left : g.right, endX = opening ? g.right : g.left;
        const stemTolerance = compressed ? Math.ceil(w / 3) : Math.floor(w / 3);
        const stem = [...g.pixels].filter(p => Math.abs(p % width - stemX) <= stemTolerance).length;
        const caps = [g.top, g.bottom].every(y => {
            if ([...g.pixels].some(p => Math.abs(Math.floor(p / width) - y) <= Math.floor(h / 5)
                && Math.abs(p % width - endX) <= Math.floor(w / 3)))
                return true;
            if (!compressed)
                return false;
            // Chroma can vanish from a cap while its bright horizontal stroke remains.
            // Require a continuous stroke AND contrast against the empty middle of
            // the bracket; a colored vertical stem alone is not sufficient evidence.
            for (let cy = Math.max(1, y - Math.floor(h / 5)); cy <= Math.min(height - 2, y + Math.floor(h / 5)); cy++) {
                for (let inset = 0; inset <= Math.floor(w / 3); inset++) {
                    const capX = endX + (opening ? -inset : inset);
                    const green = (x, row) => data[(row * width + x) * 4 + 1];
                    if (green(capX, cy) < green(capX, Math.floor((g.top + g.bottom) / 2)) + 35)
                        continue;
                    let continuous = true;
                    for (let x = Math.min(capX, stemX); x <= Math.max(capX, stemX); x++)
                        if (green(x, cy) < 110)
                            continuous = false;
                    if (continuous)
                        return true;
                }
            }
            return false;
        });
        if (stem < h * .65 || !caps)
            return false;
        if (mode !== 'luminance')
            return true;
        // Check the open side so a solid stroke or a closed digit cannot pass as a bracket.
        return [.4, .5, .6].every(fraction => {
            const y = g.top + Math.round((h - 1) * fraction);
            const inner = luminance(endX, y);
            const stemInset = stemX + (opening ? 1 : -1);
            return luminance(stemX, y) - inner >= 20 || w >= 3 && luminance(stemInset, y) - inner >= 20;
        });
    };
    const pairs = glyphs.flatMap(left => glyphs.filter(right => {
        const h = left.bottom - left.top + 1, gap = right.left - left.right;
        return (inspectEdges || left.left > width * (kind === 'exp' ? .15 : .05))
            && gap > h * (kind === 'exp' ? 3 : 1.2) && gap < h * (kind === 'exp' ? 12 : 20)
            && Math.abs(right.top - left.top) <= Math.max(1, h * .2)
            && Math.abs(right.bottom - left.bottom) <= Math.max(1, h * .2)
            && bracket(left, true) && bracket(right, false);
    }).map(right => ({ left, right })));
    return pairs.length === 1 ? pairs[0] : null;
}
function bracketFailure(image, reading) {
    // Edge-touching shapes are diagnostic evidence only.
    const pair = findTextBrackets(image, 'exp', 'compressed', true) ?? findTextBrackets(image, 'exp', 'luminance', true);
    if (pair && (touchesCropEdge(pair.left, image) || touchesCropEdge(pair.right, image)))
        return 'exp-crop-clipped';
    if (pair && /^\[\s*\d{1,3}\.\d{2}\s*%\s*\]$/.test(reading?.text.normalize('NFKC').trim() ?? '')
        && !locateGcwExpLabel(image, pair.left))
        return 'missing-exp-label';
    return 'missing-brackets';
}
export const recognizeGcwExpFallback = async (context) => {
    if (!context.isCurrent())
        return null;
    const image = context.source.source, colorPair = gcwExpBrackets(image);
    const compact = gcwPercentageBrackets(image, colorPair);
    const pair = compact ?? colorPair;
    if (!pair) {
        context.reportAttempt?.({ stage: 'brackets', enhancementIndex: 0, rawText: '', status: 'parse-failed',
            failureReason: bracketFailure(image, context.reading), sourceWidth: image.width, sourceHeight: image.height });
        return null;
    }
    const crop = (x, right) => prepareOcrImage(image, image.width, image.height, { x: x / image.width, y: 0, width: (right - x) / image.width, height: 1 }, undefined, { scale: 4, targetContentHeight: 56, minimumScale: 1, scaleStep: .25,
        padding: 8, contrast: 1, sharpen: 0, interpolation: 'smooth' });
    const report = (stage, prepared, reading, valid) => {
        const failureReason = !reading ? 'no-text'
            : !Number.isFinite(reading.confidence) || reading.confidence < context.minimumConfidence ? 'low-confidence'
                : !valid ? stage === 'split-integer' ? 'invalid-integer' : 'invalid-percentage' : undefined;
        context.reportAttempt?.({ stage, enhancementIndex: 0, rawText: reading?.fullText ?? reading?.text ?? '',
            confidence: reading?.confidence, durationMs: reading?.durationMs,
            sourceWidth: prepared.source.width, sourceHeight: prepared.source.height,
            processedWidth: prepared.processed.width, processedHeight: prepared.processed.height,
            scale: prepared.transform.contentHeight / prepared.source.height, failureReason,
            status: failureReason === 'no-text' || failureReason === 'low-confidence' ? failureReason : failureReason ? 'parse-failed' : 'ready' });
        return !failureReason;
    };
    let integer = null;
    let absolute = null;
    if (!compact) {
        const integerImage = crop(0, pair.left.left);
        integer = await context.recognize(integerImage.processed);
        if (!context.isCurrent())
            return null;
        // Require the label too: a cropped leading digit must not become a smaller balance.
        const integerText = integer?.text.normalize('NFKC').trim() ?? '';
        const match = /^EXP\s*[.．]?\s*([\dOoIl|]+|[\dOoIl|]{1,3}(?:,[\dOoIl|]{3})+|[\dOoIl|]{1,3}(?:\.[\dOoIl|]{3})+)$/i.exec(integerText);
        absolute = match ? parseMesos(match[1]) : null;
        if (!report('split-integer', integerImage, integer, absolute !== null))
            return null;
    }
    const percentageImage = crop(pair.left.right + 1, pair.right.left);
    const percentage = await context.recognize(percentageImage.processed);
    if (!context.isCurrent())
        return null;
    const percent = percentage?.text.normalize('NFKC').trim().replace(/[Oo]/g, '0').replace(/[Il|]/g, '1') ?? '';
    const text = `EXP ${absolute ?? ''}[${percent}]`;
    const value = /^\d{1,3}\.\d{2}%$/.test(percent) ? parseExp(text) : null;
    if (!report('split-percentage', percentageImage, percentage, value?.ratio != null) || !percentage)
        return null;
    const split = integer ? `${integer.text} | ${percentage.text}` : percentage.text;
    return { text, fullText: `${context.reading?.fullText ?? context.reading?.text ?? ''}\nGCW split: ${split}`,
        items: [], confidence: Math.min(integer?.confidence ?? 1, percentage.confidence),
        durationMs: (integer?.durationMs ?? 0) + percentage.durationMs, detectedItems: (integer?.detectedItems ?? 0) + percentage.detectedItems,
        acceptedItems: (integer?.acceptedItems ?? 0) + percentage.acceptedItems, bestConfidence: Math.min(integer?.bestConfidence ?? 1, percentage.bestConfidence) };
};
