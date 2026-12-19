// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { enhancePreparedOcrImage } from '../../core/image.js';
import { prepareYellowLevelImage } from './yellow-level-image.js';
const levelImageEnhancement = {
    scale: 8, targetContentHeight: 120, minimumScale: 1.5, scaleStep: .25,
    padding: 3, contrast: 1, sharpen: 0, interpolation: 'smooth',
};
/** Retry order, never a per-frame rotation. Both paths preserve gray stroke edges. */
export const LEVEL_IMAGE_ENHANCEMENTS = [
    levelImageEnhancement,
    { ...levelImageEnhancement, interpolation: 'pixelated' },
    { ...levelImageEnhancement, targetContentHeight: 80 },
    { ...levelImageEnhancement, targetContentHeight: 96 },
];
/** Luminance survives capture chroma subsampling better than the blue channel alone. */
export function prepareLevelImage(prepared, enhancement) {
    return prepareLevelImageWithGeometry(prepared, enhancement, 'continuous');
}
/** Other presets retain continuous geometry; only GCW opts into complete digit tiles. */
export function prepareLevelImageWithGeometry(prepared, enhancement, geometry) {
    const { source, sourceRect } = prepared;
    const orange = new Uint8Array(source.width * source.height);
    let left = source.width, top = source.height, right = -1, bottom = -1, count = 0;
    for (let y = 0; y < source.height; y++)
        for (let x = 0; x < source.width; x++) {
            const i = (y * source.width + x) * 4;
            const r = source.data[i], g = source.data[i + 1], b = source.data[i + 2];
            if (r > 180 && g > 65 && g < 200 && b < 100 && r > g + 45) {
                orange[y * source.width + x] = 1;
                left = Math.min(left, x);
                right = Math.max(right, x);
                top = Math.min(top, y);
                bottom = Math.max(bottom, y);
                count++;
            }
        }
    const width = right - left + 1, height = bottom - top + 1;
    // Sparse warm antialias pixels also occur around yellow ink. An orange
    // background has area coverage; once present, all original guards still apply.
    if (width < 4 || height < 5 || count < width * height * .25)
        return prepareYellowLevelImage(prepared, enhancement);
    // A badge touching the authorized crop may be missing a digit. Never guess that digit.
    if (left <= 0 || top <= 0 || right >= source.width - 1 || bottom >= source.height - 1
        || width < 4 || height < 5 || width / height < .4 || width / height > 3.8
        || count < width * height * .25)
        return null;
    // Disjoint badges/occlusions leave an empty column. Small gaps between digit tiles are allowed.
    let gap = 0, maxGap = 0;
    for (let x = left; x <= right; x++) {
        let pixels = 0;
        for (let y = top; y <= bottom; y++)
            pixels += orange[y * source.width + x];
        gap = pixels ? 0 : gap + 1;
        maxGap = Math.max(maxGap, gap);
    }
    const wideGap = maxGap > Math.max(1, Math.floor(height * .15));
    if (wideGap && (geometry === 'continuous' || maxGap > Math.ceil(height * .25)))
        return null;
    const expectedDigitCount = geometry === 'gcw-tiles' && maxGap > 0
        ? completeDigitTileCount(source, orange, { left, top, right, bottom }) : undefined;
    if (wideGap && !expectedDigitCount)
        return null;
    // Allow a single antialiased fringe row without weakening the crop-edge guard.
    for (const band of [[top, top + 1], [bottom - 1, bottom]]) {
        const coverage = band.map(y => {
            let pixels = 0;
            for (let x = left; x <= right; x++)
                pixels += orange[y * source.width + x];
            return pixels;
        });
        if (Math.max(...coverage) < width * .4)
            return null;
    }
    // Statistics exclude the white margin. Low contrast must not amplify background noise.
    const luminances = [], background = [];
    for (let y = top; y <= bottom; y++)
        for (let x = left; x <= right; x++) {
            const i = (y * source.width + x) * 4;
            const luminance = .299 * source.data[i] + .587 * source.data[i + 1] + .114 * source.data[i + 2];
            luminances.push(luminance);
            if (orange[y * source.width + x])
                background.push(luminance);
        }
    const low = percentile(background, .9), high = percentile([...luminances], .95);
    if (high - low < 32)
        return null;
    const margin = 2, paddedWidth = width + margin * 2, paddedHeight = height + margin * 2;
    const data = new Uint8ClampedArray(paddedWidth * paddedHeight * 4).fill(255);
    const original = new Uint8ClampedArray(width * height * 4);
    let foreground = 0;
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
            const i = ((y + top) * source.width + x + left) * 4;
            original.set(source.data.subarray(i, i + 4), (y * width + x) * 4);
            const alpha = Math.max(0, Math.min(1, (luminances[y * width + x] - low) / (high - low)));
            if (alpha >= .5)
                foreground++;
            const value = 255 * (1 - alpha);
            const out = ((y + margin) * paddedWidth + x + margin) * 4;
            data[out] = data[out + 1] = data[out + 2] = value;
        }
    if (foreground < 2 || foreground > width * height * .65)
        return null;
    const badge = new ImageData(original, width, height);
    const mask = new ImageData(data, paddedWidth, paddedHeight);
    const enhanced = enhancePreparedOcrImage({ ...prepared, source: mask, processed: mask }, enhancement);
    const scaleX = enhanced.transform.contentWidth / paddedWidth;
    const scaleY = enhanced.transform.contentHeight / paddedHeight;
    return {
        source: badge,
        ...(expectedDigitCount ? { expectedDigitCount } : {}),
        sourceRect: {
            x: sourceRect.x + left / source.width * sourceRect.width,
            y: sourceRect.y + top / source.height * sourceRect.height,
            width: width / source.width * sourceRect.width,
            height: height / source.height * sourceRect.height,
        },
        processed: enhanced.processed,
        transform: {
            contentX: enhanced.transform.contentX + margin * scaleX,
            contentY: enhanced.transform.contentY + margin * scaleY,
            contentWidth: width * scaleX, contentHeight: height * scaleY,
        },
    };
}
/** Count only fully separated tiles with their own orange backing and visible ink. */
function completeDigitTileCount(source, orange, bounds) {
    const { left, top, right, bottom } = bounds, height = bottom - top + 1;
    const tiles = [];
    let tile = null;
    for (let x = left; x <= right + 1; x++) {
        let lo = source.height, hi = -1, count = 0;
        for (let y = top; y <= bottom && x <= right; y++)
            if (orange[y * source.width + x]) {
                lo = Math.min(lo, y);
                hi = Math.max(hi, y);
                count++;
            }
        if (count) {
            tile ??= { left: x, right: x, top: lo, bottom: hi, count: 0 };
            tile.right = x;
            tile.top = Math.min(tile.top, lo);
            tile.bottom = Math.max(tile.bottom, hi);
            tile.count += count;
        }
        else if (tile) {
            tiles.push(tile);
            tile = null;
        }
    }
    if (tiles.length < 2 || tiles.length > 3)
        return undefined;
    const alignment = Math.max(2, Math.ceil(height * .15));
    for (const t of tiles) {
        const w = t.right - t.left + 1, h = t.bottom - t.top + 1;
        if (w / h < .45 || w / h > 1.15 || h < height * .8
            || t.top - top > alignment || bottom - t.bottom > alignment || t.count < w * h * .25)
            return undefined;
        for (const band of [[t.top, t.top + 1], [t.bottom - 1, t.bottom]]) {
            const coverage = band.map(y => {
                let count = 0;
                for (let x = t.left; x <= t.right; x++)
                    count += orange[y * source.width + x];
                return count;
            });
            if (Math.max(...coverage) < w * .4)
                return undefined;
        }
        const luminances = [], background = [];
        for (let y = t.top; y <= t.bottom; y++)
            for (let x = t.left; x <= t.right; x++) {
                const i = (y * source.width + x) * 4;
                const l = .299 * source.data[i] + .587 * source.data[i + 1] + .114 * source.data[i + 2];
                luminances.push(l);
                if (orange[y * source.width + x])
                    background.push(l);
            }
        const low = percentile(background, .9), high = percentile([...luminances], .95);
        if (high - low < 32)
            return undefined;
        const foreground = luminances.filter(l => l >= low + (high - low) * .5).length;
        if (foreground < 2 || foreground > w * h * .65)
            return undefined;
    }
    return tiles.length;
}
function percentile(values, fraction) {
    values.sort((a, b) => a - b);
    return values[Math.min(values.length - 1, Math.floor(values.length * fraction))];
}
/** Prepared level images contain digits only. Never salvage numbers from z1, /1 or LV.20. */
export function parseLevelDigits(text, image) {
    const digits = text.normalize('NFKC').replace(/\s/g, '');
    if (!/^\d{1,3}$/.test(digits))
        return null;
    if (image?.expectedDigitCount !== undefined && digits.length !== image.expectedDigitCount)
        return null;
    const level = Number(digits);
    return level >= 1 && level <= 200 ? level : null;
}
