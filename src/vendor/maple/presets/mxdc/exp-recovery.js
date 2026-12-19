// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { enhancePreparedOcrImage, prepareOcrImage } from '../../core/image.js';
import { readClassicExpGlyphs } from './exp-glyphs.js';
import { selectAdaptiveText } from '../../core/adaptive-roi.js';
import { gcwExpBrackets, gcwTextBrackets } from '../gcw/exp-image.js';
import { parseExp, parseExpText, parseMesos } from './parsers.js';
import { parseManualText, normalizeClassicNumericField } from './attribute-source.js';
export const CLASSIC_EXP_ROW_ENHANCEMENT = { scale: 2, padding: 8, contrast: 1, sharpen: 0, interpolation: 'smooth' };
export const CLASSIC_EXP_INVERSE_ENHANCEMENT = { scale: 2, padding: 3, contrast: 1.8, sharpen: 0, interpolation: 'smooth', grayscale: true };
/** Preserve the owned source: later retries and the preview still need its original pixels. */
export function prepareClassicExpInverseRecovery(source, enhancement = CLASSIC_EXP_INVERSE_ENHANCEMENT) {
    const prepared = enhancePreparedOcrImage(source, enhancement);
    const pixels = new Uint8ClampedArray(prepared.processed.data);
    for (let pixel = 0; pixel < pixels.length; pixel += 4) {
        pixels[pixel] = 255 - pixels[pixel];
        pixels[pixel + 1] = 255 - pixels[pixel + 1];
        pixels[pixel + 2] = 255 - pixels[pixel + 2];
    }
    return { ...prepared, processed: new ImageData(pixels, prepared.processed.width, prepared.processed.height) };
}
/** Narrow only an unambiguous bright text band. Keep native pixels and suffix room. */
export function prepareClassicExpTextRow(source) {
    const image = source.source;
    const ink = (x, y) => {
        const i = (y * image.width + x) * 4;
        const low = Math.min(image.data[i], image.data[i + 1], image.data[i + 2]);
        return low > 150 && Math.max(image.data[i], image.data[i + 1], image.data[i + 2]) - low < 60;
    };
    const bands = [];
    for (let y = 0; y < image.height; y++) {
        let count = 0;
        for (let x = 0; x < image.width; x++)
            if (ink(x, y))
                count++;
        if (count < 5 || count >= image.width * .65)
            continue;
        const previous = bands.at(-1);
        if (previous && y - previous.bottom <= 2)
            previous.bottom = y;
        else
            bands.push({ top: y, bottom: y });
    }
    const textBands = bands.filter(band => {
        const height = band.bottom - band.top + 1;
        if (height < 6)
            return false;
        let columns = 0;
        for (let x = 0; x < image.width; x++) {
            let count = 0;
            for (let y = band.top; y <= band.bottom; y++)
                if (ink(x, y))
                    count++;
            if (count >= 2)
                columns++;
        }
        // A border or a handful of pixels below the progress bar is not an EXP line.
        return columns >= height * 3;
    });
    if (textBands.length !== 1)
        return null;
    const band = textBands[0], height = band.bottom - band.top + 1;
    let last = -1;
    for (let x = 0; x < image.width; x++) {
        let count = 0;
        for (let y = band.top; y <= band.bottom; y++)
            if (ink(x, y))
                count++;
        if (count >= 2)
            last = x;
    }
    if (last < 0)
        return null;
    const margin = Math.max(1, Math.round(height / 4));
    const top = Math.max(0, band.top - margin), bottom = Math.min(image.height, band.bottom + 1 + margin);
    // Keep the entire left prefix: faint leading digits must never be cropped away.
    const right = Math.min(image.width, last + 1 + height);
    const prepared = prepareOcrImage(image, image.width, image.height, { x: 0, y: top / image.height, width: right / image.width, height: (bottom - top) / image.height });
    return { ...prepared, sourceRect: { x: source.sourceRect.x,
            y: source.sourceRect.y + prepared.sourceRect.y * source.sourceRect.height,
            width: prepared.sourceRect.width * source.sourceRect.width,
            height: prepared.sourceRect.height * source.sourceRect.height } };
}
const EXP_VARIANTS = {
    A: { scale: 2, padding: 3, contrast: 1, sharpen: 0, interpolation: 'smooth' },
    B: { ...CLASSIC_EXP_INVERSE_ENHANCEMENT, scale: 3 },
    C: { scale: 6, padding: 3, contrast: 1, sharpen: 0, interpolation: 'smooth' },
    D: CLASSIC_EXP_INVERSE_ENHANCEMENT,
};
const EXP_PAIRS = [['A', 'B'], ['B', 'C'], ['B', 'D'], ['A', 'C'], ['A', 'D'], ['C', 'D']];
export const CLASSIC_EXP_WIDE_ROW_PX = 320;
// Use consistent margins for the detector regardless of the user's box.
// Never borrow pixels outside it, even when the label is right at its edge.
function glyphTextRow(source, glyph) {
    const { width, height } = source.source, rect = source.sourceRect;
    const x = Math.max(0, glyph.x - 2), y = Math.max(0, glyph.y - 4);
    const w = Math.min(240, width - x), h = Math.min(29, height - y);
    const crop = prepareOcrImage(source.source, width, height, { x: x / width, y: y / height, width: w / width, height: h / height });
    return { ...crop, sourceRect: { x: rect.x + x / width * rect.width, y: rect.y + y / height * rect.height,
            width: w / width * rect.width, height: h / height * rect.height } };
}
/** A wide, high-DPI slot can make the detector split the EXP label twice.
 * Keep the whole prefix and two glyph heights beyond a unique closing bracket. */
export function compactClassicExpRow(source, pair = gcwExpBrackets(source.source)) {
    const image = source.source;
    if (image.width < CLASSIC_EXP_WIDE_ROW_PX || !pair)
        return null;
    const { left, right } = pair;
    const height = right.bottom - right.top + 1;
    const width = right.right + 1 + 2 * height;
    const top = Math.min(left.top, right.top) - Math.round(height / 5);
    const bottom = Math.max(left.bottom, right.bottom) + 1 + Math.round(height / 7);
    if (height < 16 || top < 0 || bottom > image.height || width + height > image.width)
        return null;
    // Do not cut a longer line on a false bracket pair or a second text run.
    for (let y = right.top; y <= right.bottom; y++) {
        for (let x = right.right + 2; x < image.width; x++) {
            const i = (y * image.width + x) * 4;
            if (Math.min(image.data[i], image.data[i + 1], image.data[i + 2]) > 150)
                return null;
        }
    }
    const crop = prepareOcrImage(image, image.width, image.height, {
        x: 0, y: top / image.height, width: width / image.width, height: (bottom - top) / image.height,
    });
    const rect = source.sourceRect;
    return { ...crop, sourceRect: { x: rect.x, y: rect.y + crop.sourceRect.y * rect.height,
            width: crop.sourceRect.width * rect.width, height: crop.sourceRect.height * rect.height } };
}
/** Classic EXP has exactly two decimal places; only the fixed unit may be inferred. */
export function recoverClassicExpPercent(text) {
    const match = /^EXP\s*\.?\s*(\d+|\d{1,3}(?:,\d{3})+)\s*\[\s*(\d{1,3})\s*\.\s*(\d{2})\s*([^\s\[\]]?)\s*\]$/iu.exec(text.normalize('NFKC').trim());
    if (!match)
        return null;
    const absolute = Number(match[1].replaceAll(',', ''));
    const percentage = Number(`${match[2]}.${match[3]}`);
    if (!Number.isSafeInteger(absolute) || percentage > 100)
        return null;
    return `EXP ${match[1]}[${match[2]}.${match[3]}%]`;
}
/** A missing decimal must be handled before the generic parser can accept 041 as 41%. */
export function recoverClassicExpText(text) {
    const normalized = text.normalize('NFKC').trim();
    if (!/^EXP\s*\.?/i.test(normalized) || !/\[/.test(normalized))
        return { kind: 'unchanged' };
    // A cursor can hide only the closing bracket. Require the literal unit
    // and every digit, with no other repairs, before the usual dual check.
    if (/^EXP\s*\.?\s*\d+\s*\[\s*\d{1,3}\.\d{2}%$/i.test(normalized)) {
        const complete = recoverClassicExpPercent(normalized + ']');
        return complete ? { kind: 'recovered', text: complete, reasons: ['classic-exp-bracket'] } : { kind: 'rejected' };
    }
    const row = /^EXP\s*\.?\s*([^\[\]]+?)\s*\[\s*([^\[\]]+?)\s*\]$/i.exec(normalized);
    if (!row)
        return { kind: 'rejected' };
    const absolute = normalizeClassicNumericField(row[1]);
    if (absolute === null)
        return { kind: 'rejected' };
    const dotted = /^([\dSsZzOoIl|]{1,3})\s*\.\s*([\dSsZzOoIl|]{2})\s*([^\s\[\]]?)$/.exec(row[2]);
    const spaced = /^([\dSsZzOoIl|]{1,3})\s+([\dSsZzOoIl|]{2})\s*([×xX*])$/.exec(row[2]);
    const decimal = dotted ?? spaced;
    const undotted = /^([\dSsZzOoIl|]{3,5})\s*%$/.exec(row[2]);
    if (!decimal && !undotted) {
        // Preserve already supported explicit separators/precision, but never accept a bare 41% HUD field.
        const original = parseExpText(normalized);
        const existingSeparator = /[.,。·•:：;；'’/\\_–—-]/.test(row[2])
            || /^[\dOoIl|]{1,3}\s+[\dOoIl|]{2}\s*%$/.test(row[2]);
        return existingSeparator && original.value?.absolute != null
            && original.value.ratio != null && (original.percentage?.precision ?? 0) > 0
            ? { kind: 'unchanged' } : { kind: 'rejected' };
    }
    const integer = decimal?.[1] ?? undotted[1].slice(0, -2);
    const fraction = decimal?.[2] ?? undotted[1].slice(-2);
    const left = normalizeClassicNumericField(integer), right = normalizeClassicNumericField(fraction);
    const canonical = recoverClassicExpPercent(`EXP ${absolute}[${left}.${right}${decimal ? decimal[3] : '%'}]`);
    if (!canonical)
        return { kind: 'rejected' };
    const reasons = [];
    if (absolute !== row[1] || left !== integer || right !== fraction)
        reasons.push('numeric-lookalike');
    if (undotted || spaced)
        reasons.push('classic-exp-decimal');
    if (decimal && decimal[3] !== '%')
        reasons.push('classic-exp-percent');
    return canonical === text ? { kind: 'unchanged' } : { kind: 'recovered', text: canonical, reasons };
}
/** Preferences contain recipe IDs, never pixels, OCR values, or confirmation votes. */
export class ClassicExpVerifier {
    key = '';
    preferred = [];
    pair = 0;
    legacyRecovery = false;
    glyphRecipe = 0;
    reset() { this.key = ''; this.preferred = []; this.pair = this.glyphRecipe = 0; this.legacyRecovery = false; }
    async recognize(context) {
        if (this.key !== context.key) {
            this.reset();
            this.key = context.key;
        }
        const glyph = readClassicExpGlyphs(context.source.source);
        const result = { status: 'incomplete', value: null, reading: null,
            glyph: glyph.status === 'read' ? 'ocr-unreadable' : glyph.status,
            input: context.source, roi: context.source.source, method: 'color-smooth', attempts: [], recipes: [] };
        const row = (glyph.status === 'read' && glyphTextRow(context.source, glyph)) || prepareClassicExpTextRow(context.source);
        const brackets = gcwExpBrackets(context.source.source);
        const bracketRows = prepareClassicExpRowRecovery(context.source, context.structure ?? context.source.sourceRect, brackets);
        const variantSource = row ?? context.source;
        // Compressed bracket detection is only a fallback: it can select JPEG color artifacts.
        const useTextVariants = row !== null && !gcwTextBrackets(context.source.source, 'exp', false);
        // Preserve the detector's input height if a tight selection cuts into the
        // outer margin. Padding repeats edge pixels inside the selected region.
        const enhancements = glyph.status === 'read' && variantSource.source.height < 29
            ? { ...EXP_VARIANTS, A: { ...EXP_VARIANTS.A, padding: 4 } } : EXP_VARIANTS;
        const variants = Object.entries(enhancements).map(([id, enhancement]) => ({ id, cost: 1, enhancement,
            inverted: id === 'B' || id === 'D', prepare: () => id === 'B' || id === 'D'
                ? prepareClassicExpInverseRecovery(variantSource, enhancement)
                : enhancePreparedOcrImage(variantSource, enhancement) }));
        const legacy = bracketRows.flatMap((input, i) => [
            { id: `row-${i}`, cost: 1, prepare: () => input },
            ...(!context.manual ? [{
                    id: `row-${i}-inverse-compact`, cost: 1, inverted: true, verifies: `row-${i}`,
                    prepare: () => prepareClassicExpInverseRecovery(input, { ...EXP_VARIANTS.D, padding: 8 }),
                }] : []),
            { id: `row-${i}-inverse`, cost: 1, inverted: true,
                prepare: () => prepareClassicExpInverseRecovery(input, { ...EXP_VARIANTS.B, padding: 8 }) },
        ]);
        for (const [i, enhancement] of (context.definition.imageEnhancements ?? [context.definition.imageEnhancement]).entries()) {
            legacy.push({ id: `legacy-${i}`, cost: 1, enhancement, prepare: () => enhancePreparedOcrImage(context.source, enhancement) });
        }
        if (context.definition.fallbackImageEnhancement)
            legacy.push({ id: 'fallback', cost: 1, enhancement: context.definition.fallbackImageEnhancement,
                prepare: () => enhancePreparedOcrImage(context.source, context.definition.fallbackImageEnhancement) });
        if (bracketRows.length)
            legacy.push({ id: 'split', cost: 2, split: true, prepare: () => context.source });
        const compact = context.manual ? null : compactClassicExpRow(context.source, brackets);
        const pool = useTextVariants ? [...variants, ...legacy] : bracketRows.length
            ? [...legacy.filter(r => r.id.startsWith('row-')), ...variants, ...legacy.filter(r => !r.id.startsWith('row-'))]
            : [...legacy, ...variants];
        if (compact)
            pool.unshift({ id: 'tight-A', cost: 1, prepare: () => enhancePreparedOcrImage(compact, EXP_VARIANTS.A) }, { id: 'tight', cost: 1, prepare: () => enhancePreparedOcrImage(compact, CLASSIC_EXP_ROW_ENHANCEMENT) }, { id: 'tight-inverse', cost: 1, inverted: true,
                prepare: () => prepareClassicExpInverseRecovery(compact, EXP_VARIANTS.B) });
        const priority = glyph.status === 'read' ? [variants[this.glyphRecipe].id, 'A', 'B']
            : this.preferred.length ? this.preferred : useTextVariants && !compact ? [...EXP_PAIRS[this.pair]] : [];
        const order = [...new Set([...priority, ...pool.map(recipe => recipe.id)])];
        let first = null;
        const parse = (text) => {
            const recovery = recoverClassicExpText(text);
            if (recovery.kind === 'rejected')
                return null;
            if (recovery.kind === 'recovered')
                text = recovery.text;
            // A lost opening bracket can glue percentage digits onto the integer.
            const normalized = text.normalize('NFKC');
            if (/[\])】]/.test(normalized) && !/[[(【]/.test(normalized))
                return null;
            if (context.manual)
                return parseManualText('exp', text);
            const parsed = parseExpText(text);
            return !parsed.ambiguous && /^EXP\s*\.?/i.test(text.trim()) ? parsed.value : null;
        };
        const infer = async (input, id, inverted = false, stage) => {
            if (!context.isCurrent() || result.attempts.length >= 4)
                return null;
            let reading = await context.recognize(input.processed, id === 'fallback');
            if (reading && !context.manual && reading.items?.length) {
                const selected = selectAdaptiveText('exp', reading, input, parse, context.source.sourceRect);
                if (selected && selected.value?.absolute != null && selected.value.ratio != null) {
                    reading = { ...reading, fullText: reading.fullText ?? reading.text, text: selected.text, confidence: selected.confidence };
                }
            }
            let formatRecoveries;
            const recovered = reading ? recoverClassicExpText(reading.text) : null;
            if (reading && recovered?.kind === 'recovered') {
                reading = { ...reading, fullText: reading.fullText ?? reading.text, text: recovered.text };
                if (recovered.reasons.length)
                    formatRecoveries = recovered.reasons;
            }
            result.input = input;
            result.reading = reading;
            const enhancement = pool.find(recipe => recipe.id === id)?.enhancement;
            result.method = inverted ? 'luminance-inverted' : enhancement?.grayscale
                ? enhancement.interpolation === 'pixelated' ? 'luminance-pixelated' : 'luminance-smooth'
                : enhancement?.interpolation === 'pixelated' ? 'color-pixelated' : 'color-smooth';
            const value = reading ? parse(reading.text) : null;
            const valid = value?.absolute != null && value.ratio != null;
            const status = !reading || reading.detectedItems === 0 ? 'no-text' : !reading.text.trim() || !Number.isFinite(reading.confidence) || reading.confidence < context.minimumConfidence
                ? 'low-confidence' : valid ? 'ready' : 'parse-failed';
            result.attempts.push({ enhancementIndex: result.attempts.length, variant: id, stage, formatRecoveries,
                ...(formatRecoveries ? { normalizedText: reading?.text } : {}),
                rawText: reading?.fullText ?? reading?.text ?? '', confidence: reading?.confidence, durationMs: reading?.durationMs,
                status, failureReason: status === 'ready' ? undefined : status,
                sourceRegion: input.sourceRect, detectedItems: reading?.detectedItems, acceptedItems: reading?.acceptedItems,
                sourceWidth: input.source.width, sourceHeight: input.source.height,
                processedWidth: input.processed.width, processedHeight: input.processed.height,
                scale: input.transform.contentHeight / input.source.height });
            return reading;
        };
        for (const id of order) {
            if (!context.isCurrent()) {
                result.status = 'cancelled';
                return result;
            }
            const recipe = pool.find(entry => entry.id === id);
            if (!recipe || result.attempts.length + recipe.cost > 4 || recipe.verifies && recipe.verifies !== first?.id)
                continue;
            if (result.attempts.length && context.retryWouldExpire?.(recipe.cost, result.attempts.length)) {
                result.status = 'deferred';
                if (glyph.status === 'read')
                    this.glyphRecipe = (this.glyphRecipe + 1) % variants.length;
                else
                    this.preferred = [id, ...order.filter(other => other !== id)];
                return result;
            }
            const input = recipe.prepare();
            const reading = recipe.split ? await recognizeClassicExpSplit({ source: context.source, reading: null,
                minimumConfidence: context.minimumConfidence, isCurrent: context.isCurrent,
                recognize: image => context.recognize(image) }, prepared => infer(prepared, id, false, result.attempts.at(-1)?.variant === id ? 'split-percentage' : 'split-integer'))
                : await infer(input, id, recipe.inverted);
            if (!context.isCurrent()) {
                result.status = 'cancelled';
                return result;
            }
            result.recipes.push(id);
            const value = reading ? parse(reading.text) : null;
            const valid = reading && reading.detectedItems > 0 && Number.isFinite(reading.confidence) && reading.confidence >= context.minimumConfidence
                && value?.absolute != null && value.ratio != null;
            if (valid) {
                if (glyph.status === 'read') {
                    // Never retry a disagreement on this frame. Vary the next frame's
                    // preprocessing to avoid repeating a systematic misread forever.
                    const percentage = parseExpText(reading.text).percentage;
                    if (value.absolute !== glyph.absolute || percentage?.precision !== 2
                        || Math.abs(value.ratio * 10000 - glyph.hundredths) > 1e-6) {
                        result.status = 'conflict';
                        result.glyph = 'conflict';
                        this.glyphRecipe = (this.glyphRecipe + 1) % variants.length;
                        return result;
                    }
                    // Keep a working recipe across consecutive confirmations. Switching
                    // straight back to A can alternate conflicts and valid reads forever.
                    result.status = 'verified';
                    result.glyph = 'matched';
                    result.value = value;
                    return result;
                }
                if (first && (first.value.absolute !== value.absolute || first.value.ratio !== value.ratio)) {
                    result.status = 'conflict';
                    this.pair = (this.pair + 1) % EXP_PAIRS.length;
                    if (useTextVariants && this.pair === 0)
                        this.legacyRecovery = true;
                    this.preferred = useTextVariants && !this.legacyRecovery ? [...EXP_PAIRS[this.pair]]
                        : this.legacyRecovery && this.pair === 0 ? legacy.map(r => r.id).concat(variants.map(r => r.id))
                            : order.slice(order.indexOf(id)).concat(order.slice(0, order.indexOf(id)));
                    return result;
                }
                if (first) {
                    result.status = 'verified';
                    result.value = value;
                    result.reading = { ...reading, confidence: Math.min(first.confidence, reading.confidence) };
                    this.preferred = [first.id, id];
                    return result;
                }
                first = { id, value, confidence: reading.confidence };
            }
            if (result.attempts.length === 1 && !valid && (context.deferFirstFailure || context.shouldYield?.())) {
                if (glyph.status === 'read')
                    this.glyphRecipe = (this.glyphRecipe + 1) % variants.length;
                result.status = 'deferred';
                return result;
            }
        }
        // Move a late successful recipe forward so its verification gets a budget next frame.
        const last = result.recipes.at(-1);
        this.preferred = first ? [first.id, ...order.filter(id => !result.recipes.includes(id)),
            ...order.filter(id => id !== first.id && result.recipes.includes(id))]
            : last ? order.slice(order.indexOf(last) + 1).concat(order.slice(0, order.indexOf(last) + 1)) : [];
        return result;
    }
}
/** Two bounded crops of the same owned frame; neither is a confirmation vote. */
export function prepareClassicExpRowRecovery(source, structure, pair = gcwExpBrackets(source.source)) {
    const image = source.source;
    if (!pair)
        return [];
    const height = Math.max(pair.left.bottom - pair.left.top, pair.right.bottom - pair.right.top) + 1;
    const top = Math.max(0, Math.min(pair.left.top, pair.right.top) - Math.max(1, Math.round(height / 6)));
    const bottom = Math.min(image.height, Math.max(pair.left.bottom, pair.right.bottom) + 1 + Math.ceil(height * 2 / 9));
    const frameWidth = image.width / source.sourceRect.width;
    const structureLeft = Math.round(structure.x * frameWidth) - Math.round(source.sourceRect.x * frameWidth);
    const structureWidth = Math.round(structure.width * frameWidth);
    const seen = new Set(), candidates = [];
    for (const offset of [0, -1]) {
        const left = Math.max(0, structureLeft + offset);
        const right = Math.min(image.width, structureLeft + offset + structureWidth + 1);
        const key = `${left}:${right}`;
        if (right <= left || seen.has(key))
            continue;
        seen.add(key);
        const prepared = prepareOcrImage(image, image.width, image.height, { x: left / image.width, y: top / image.height, width: (right - left) / image.width, height: (bottom - top) / image.height }, undefined, CLASSIC_EXP_ROW_ENHANCEMENT);
        candidates.push({ ...prepared, sourceRect: {
                x: source.sourceRect.x + prepared.sourceRect.x * source.sourceRect.width,
                y: source.sourceRect.y + prepared.sourceRect.y * source.sourceRect.height,
                width: prepared.sourceRect.width * source.sourceRect.width,
                height: prepared.sourceRect.height * source.sourceRect.height,
            } });
    }
    return candidates;
}
/** Brackets in the pixels delimit two independent reads; no numeric value is inferred. */
export const recognizeClassicExpRecovery = context => recognizeClassicExpSplit(context, prepared => context.recognize(prepared.processed));
async function recognizeClassicExpSplit(context, recognize) {
    const image = context.source.source, pair = gcwExpBrackets(image);
    if (!pair || !context.isCurrent())
        return null;
    // Keep the actual text row from the complete authorized ROI. The wider
    // region may also contain the progress bar and HUD border below the digits.
    const top = Math.max(0, Math.min(pair.left.top, pair.right.top) - 1);
    const bottom = Math.min(image.height, Math.max(pair.left.bottom, pair.right.bottom) + 2);
    const crop = (left, right) => {
        const prepared = prepareOcrImage(image, image.width, image.height, { x: left / image.width, y: top / image.height, width: (right - left) / image.width, height: (bottom - top) / image.height }, undefined, { scale: 6, padding: 8, contrast: 1, sharpen: 0, interpolation: 'smooth' });
        return { ...prepared, sourceRect: {
                x: context.source.sourceRect.x + prepared.sourceRect.x * context.source.sourceRect.width,
                y: context.source.sourceRect.y + prepared.sourceRect.y * context.source.sourceRect.height,
                width: prepared.sourceRect.width * context.source.sourceRect.width,
                height: prepared.sourceRect.height * context.source.sourceRect.height,
            } };
    };
    const integer = await recognize(crop(0, pair.left.left));
    if (!context.isCurrent() || !integer || integer.confidence < context.minimumConfidence)
        return null;
    const integerText = integer.text.normalize('NFKC').trim();
    // Require the complete label and balance, including its leading digit.
    const match = /^EXP\s*\.?\s*([\dOoIl|]+|[\dOoIl|]{1,3}(?:,[\dOoIl|]{3})+)$/i.exec(integerText);
    if (!match)
        return null;
    const absolute = parseMesos(match[1]);
    if (absolute === null)
        return null;
    const percentage = await recognize(crop(pair.left.right + 1, pair.right.left));
    if (!context.isCurrent() || !percentage || percentage.confidence < context.minimumConfidence)
        return null;
    const percent = percentage.text.normalize('NFKC').trim().replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
    // The existing classic parser accepts a dot or a separated two-digit group.
    // A fused number such as 2269%, a missing %, or extra symbols still fails.
    if (!/^\d{1,3}(?:\s*\.\s*|\s+)\d{2}\s*%$/.test(percent))
        return null;
    const text = `EXP ${absolute}[${percent}]`;
    const value = parseExp(text);
    if (value?.absolute == null || value.ratio == null)
        return null;
    return { text, fullText: `${integer.text} | ${percentage.text}`, items: [],
        confidence: Math.min(integer.confidence, percentage.confidence),
        durationMs: integer.durationMs + percentage.durationMs,
        detectedItems: integer.detectedItems + percentage.detectedItems,
        acceptedItems: integer.acceptedItems + percentage.acceptedItems,
        bestConfidence: Math.min(integer.bestConfidence, percentage.bestConfidence) };
}
