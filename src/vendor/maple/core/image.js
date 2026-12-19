// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { clampRect, toPixelRect } from './geometry.js';
import { imageMetrics } from './image-metrics.js';
import { createDrawingCanvas, getDrawingContext2d } from './drawing-canvas.js';
export function isImageDataSource(source) {
    return typeof source === 'object'
        && source !== null
        && 'width' in source
        && 'height' in source
        && 'data' in source
        && source.data instanceof Uint8ClampedArray;
}
export function expandOcrSourceRect(rect, padding) {
    const left = Math.max(0, padding.left ?? 0);
    const right = Math.max(0, padding.right ?? 0);
    const top = Math.max(0, padding.top ?? 0);
    const bottom = Math.max(0, padding.bottom ?? 0);
    return clampRect({
        x: rect.x - rect.width * left,
        y: rect.y - rect.height * top,
        width: rect.width * (1 + left + right),
        height: rect.height * (1 + top + bottom),
    });
}
export function prepareOcrImage(source, width, height, rect, sourcePadding, enhancement) {
    const requestedSourceRect = sourcePadding ? expandOcrSourceRect(rect, sourcePadding) : rect;
    const sourcePixels = toPixelRect(requestedSourceRect, width, height);
    const sourceRect = clampRect({
        x: sourcePixels.x / width,
        y: sourcePixels.y / height,
        width: Math.min(sourcePixels.width, width - sourcePixels.x) / width,
        height: Math.min(sourcePixels.height, height - sourcePixels.y) / height,
    });
    const sourceImage = drawSourceToImageData(source, width, height, sourceRect);
    return enhancePreparedOcrImage({
        sourceRect,
        source: sourceImage,
        processed: sourceImage,
        transform: resolveOcrImageTransform(sourceImage),
    }, enhancement);
}
/** Enhance an owned ROI without accessing the (possibly already closed) frame. */
export function enhancePreparedOcrImage(prepared, enhancement) {
    const startedAt = performance.now();
    const finish = enhancement ? imageMetrics.current?.beginOperation('image-preprocess') : undefined;
    try {
        return {
            ...prepared,
            processed: enhancement ? enhanceOcrTextImage(prepared.source, enhancement) : prepared.source,
            transform: resolveOcrImageTransform(prepared.source, enhancement),
        };
    }
    catch (error) {
        finish?.('error');
        throw error;
    }
    finally {
        finish?.();
        if (enhancement)
            imageMetrics.current?.measure('preprocess', performance.now() - startedAt);
    }
}
export function mapProcessedPolygonToFrameRect(prepared, polygon) {
    if (!polygon.length)
        return null;
    const { contentX, contentY, contentWidth, contentHeight } = prepared.transform;
    const xs = polygon.map(([x]) => (x - contentX) / Math.max(1, contentWidth));
    const ys = polygon.map(([, y]) => (y - contentY) / Math.max(1, contentHeight));
    const left = Math.max(0, Math.min(1, Math.min(...xs)));
    const right = Math.max(0, Math.min(1, Math.max(...xs)));
    const top = Math.max(0, Math.min(1, Math.min(...ys)));
    const bottom = Math.max(0, Math.min(1, Math.max(...ys)));
    if (right <= left || bottom <= top)
        return null;
    return clampRect({
        x: prepared.sourceRect.x + left * prepared.sourceRect.width,
        y: prepared.sourceRect.y + top * prepared.sourceRect.height,
        width: (right - left) * prepared.sourceRect.width,
        height: (bottom - top) * prepared.sourceRect.height,
    });
}
export function drawSourceToImageData(source, width, height, rect, reason = 'recognition-region') {
    const startedAt = performance.now();
    const finish = imageMetrics.current?.beginOperation('image-read');
    try {
        const pixels = drawSourcePixels(source, width, height, rect);
        if (pixels.width === width && pixels.height === height)
            imageMetrics.current?.fullRead(pixels.data.byteLength, reason);
        return pixels;
    }
    catch (error) {
        finish?.('error');
        throw error;
    }
    finally {
        finish?.();
        imageMetrics.current?.measure('crop', performance.now() - startedAt);
    }
}
// One CPU-backed surface per pipeline. Re-reading several HUD regions directly
// from a GPU bitmap can synchronize the entire video texture on every crop.
export function createFramePixelReader() {
    let context;
    let current;
    return {
        attach(bitmap) {
            readers.set(bitmap, () => {
                if (current === bitmap && context)
                    return context;
                if (!context || context.canvas.width !== bitmap.width || context.canvas.height !== bitmap.height) {
                    context = getDrawingContext2d(createDrawingCanvas(bitmap.width, bitmap.height), { willReadFrequently: true });
                }
                context.globalCompositeOperation = 'copy';
                context.drawImage(bitmap, 0, 0);
                current = bitmap;
                return context;
            });
        },
        release(bitmap) {
            readers.delete(bitmap);
            if (current === bitmap)
                current = undefined;
        },
    };
}
const readers = new WeakMap();
function drawSourcePixels(source, width, height, rect) {
    const read = readers.get(source);
    if (read && !rect && 'width' in source && source.width === width && source.height === height) {
        return read().getImageData(0, 0, width, height);
    }
    if (read && rect) {
        const pixel = toPixelRect(rect, width, height);
        if (pixel.width === Math.max(1, Math.round(rect.width * width)) && pixel.height === Math.max(1, Math.round(rect.height * height))) {
            return read().getImageData(pixel.x, pixel.y, pixel.width, pixel.height);
        }
    }
    if (isImageDataSource(source) && !rect)
        return new ImageData(new Uint8ClampedArray(source.data), source.width, source.height);
    if (rect && isImageDataSource(source) && source.colorSpace === 'srgb') {
        const pixel = toPixelRect(rect, width, height);
        // Canvas may resample, convert colors or round premultiplied transparent colors.
        // Bypass it only for an opaque, in-bounds, unscaled sRGB crop.
        if (pixel.width === Math.max(1, Math.round(rect.width * width))
            && pixel.height === Math.max(1, Math.round(rect.height * height))
            && pixel.x >= 0 && pixel.y >= 0
            && pixel.x + pixel.width <= source.width && pixel.y + pixel.height <= source.height
            && opaqueRegion(source, pixel)) {
            const data = new Uint8ClampedArray(pixel.width * pixel.height * 4);
            for (let row = 0; row < pixel.height; row++) {
                const offset = ((pixel.y + row) * source.width + pixel.x) * 4;
                data.set(source.data.subarray(offset, offset + pixel.width * 4), row * pixel.width * 4);
            }
            return new ImageData(data, pixel.width, pixel.height);
        }
    }
    const canvas = createDrawingCanvas(rect ? Math.max(1, Math.round(rect.width * width)) : width, rect ? Math.max(1, Math.round(rect.height * height)) : height);
    const context = getDrawingContext2d(canvas, { willReadFrequently: true });
    const drawable = isImageDataSource(source)
        ? (() => {
            const fullCanvas = createDrawingCanvas(source.width, source.height);
            getDrawingContext2d(fullCanvas).putImageData(source, 0, 0);
            return fullCanvas;
        })()
        : source;
    if (rect) {
        const pixel = toPixelRect(rect, width, height);
        context.drawImage(drawable, pixel.x, pixel.y, pixel.width, pixel.height, 0, 0, canvas.width, canvas.height);
    }
    else {
        context.drawImage(drawable, 0, 0, width, height);
    }
    return context.getImageData(0, 0, canvas.width, canvas.height);
}
function opaqueRegion(source, pixel) {
    for (let row = 0; row < pixel.height; row++) {
        const start = ((pixel.y + row) * source.width + pixel.x) * 4;
        for (let offset = start + 3; offset < start + pixel.width * 4; offset += 4) {
            if (source.data[offset] !== 255)
                return false;
        }
    }
    return true;
}
export function enhanceOcrTextImage(image, options) {
    const transform = resolveOcrImageTransform(image, options);
    const scaledPadding = transform.contentX;
    const contentWidth = transform.contentWidth;
    const contentHeight = transform.contentHeight;
    const scaled = options.interpolation === 'pixelated'
        ? scalePixelatedWithPadding(image, contentWidth, contentHeight, scaledPadding)
        : scaleSmoothWithPadding(image, contentWidth, contentHeight, scaledPadding);
    const prepared = options.grayscale ? applyGrayscale(scaled) : scaled;
    return applyTextContrastAndSharpen(prepared, options.contrast, options.sharpen);
}
function resolveOcrImageTransform(image, options) {
    if (!options) {
        return { contentX: 0, contentY: 0, contentWidth: image.width, contentHeight: image.height };
    }
    const scale = resolveOcrTextScale(image.height, options);
    const padding = Math.max(0, Math.round(options.padding));
    const scaledPadding = Math.round(padding * scale);
    return {
        contentX: scaledPadding,
        contentY: scaledPadding,
        contentWidth: Math.max(1, Math.round(image.width * scale)),
        contentHeight: Math.max(1, Math.round(image.height * scale)),
    };
}
export function resolveOcrTextScale(sourceHeight, options) {
    const maximumScale = Math.max(1, options.scale);
    const targetHeight = options.targetContentHeight;
    if (typeof targetHeight !== 'number' || !Number.isFinite(targetHeight) || targetHeight <= 0
        || !Number.isFinite(sourceHeight) || sourceHeight <= 0) {
        return maximumScale;
    }
    const minimumScale = Math.min(maximumScale, Math.max(1, options.minimumScale ?? 1));
    const configuredScaleStep = options.scaleStep;
    const scaleStep = typeof configuredScaleStep === 'number' && Number.isFinite(configuredScaleStep) && configuredScaleStep > 0
        ? configuredScaleStep
        : 0.25;
    const desiredScale = targetHeight / sourceHeight;
    const steppedScale = Math.round(desiredScale / scaleStep) * scaleStep;
    const resolved = Math.min(maximumScale, Math.max(minimumScale, steppedScale));
    return Math.round(resolved * 10_000) / 10_000;
}
function scaleSmoothWithPadding(image, contentWidth, contentHeight, scaledPadding) {
    const sourceCanvas = createDrawingCanvas(image.width, image.height);
    getDrawingContext2d(sourceCanvas).putImageData(image, 0, 0);
    const canvas = createDrawingCanvas(contentWidth + scaledPadding * 2, contentHeight + scaledPadding * 2);
    const context = getDrawingContext2d(canvas, { willReadFrequently: true });
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    drawReplicatedPadding(context, sourceCanvas, image.width, image.height, contentWidth, contentHeight, scaledPadding);
    return context.getImageData(0, 0, canvas.width, canvas.height);
}
function scalePixelatedWithPadding(image, contentWidth, contentHeight, scaledPadding) {
    const outputWidth = contentWidth + scaledPadding * 2;
    const outputHeight = contentHeight + scaledPadding * 2;
    const output = new Uint8ClampedArray(outputWidth * outputHeight * 4);
    for (let y = 0; y < outputHeight; y += 1) {
        const sourceY = Math.min(image.height - 1, Math.max(0, Math.floor((y - scaledPadding) * image.height / contentHeight)));
        for (let x = 0; x < outputWidth; x += 1) {
            const sourceX = Math.min(image.width - 1, Math.max(0, Math.floor((x - scaledPadding) * image.width / contentWidth)));
            const sourceIndex = (sourceY * image.width + sourceX) * 4;
            const outputIndex = (y * outputWidth + x) * 4;
            output[outputIndex] = image.data[sourceIndex] ?? 0;
            output[outputIndex + 1] = image.data[sourceIndex + 1] ?? 0;
            output[outputIndex + 2] = image.data[sourceIndex + 2] ?? 0;
            output[outputIndex + 3] = image.data[sourceIndex + 3] ?? 255;
        }
    }
    return new ImageData(output, outputWidth, outputHeight, { colorSpace: image.colorSpace });
}
export function applyGrayscale(image) {
    const output = new Uint8ClampedArray(image.data);
    for (let index = 0; index < output.length; index += 4) {
        const luminance = Math.round((output[index] ?? 0) * 0.299
            + (output[index + 1] ?? 0) * 0.587
            + (output[index + 2] ?? 0) * 0.114);
        output[index] = luminance;
        output[index + 1] = luminance;
        output[index + 2] = luminance;
    }
    return new ImageData(output, image.width, image.height, { colorSpace: image.colorSpace });
}
function drawReplicatedPadding(context, source, sourceWidth, sourceHeight, contentWidth, contentHeight, padding) {
    context.drawImage(source, 0, 0, sourceWidth, sourceHeight, padding, padding, contentWidth, contentHeight);
    if (!padding)
        return;
    context.drawImage(source, 0, 0, sourceWidth, 1, padding, 0, contentWidth, padding);
    context.drawImage(source, 0, sourceHeight - 1, sourceWidth, 1, padding, padding + contentHeight, contentWidth, padding);
    context.drawImage(source, 0, 0, 1, sourceHeight, 0, padding, padding, contentHeight);
    context.drawImage(source, sourceWidth - 1, 0, 1, sourceHeight, padding + contentWidth, padding, padding, contentHeight);
    context.drawImage(source, 0, 0, 1, 1, 0, 0, padding, padding);
    context.drawImage(source, sourceWidth - 1, 0, 1, 1, padding + contentWidth, 0, padding, padding);
    context.drawImage(source, 0, sourceHeight - 1, 1, 1, 0, padding + contentHeight, padding, padding);
    context.drawImage(source, sourceWidth - 1, sourceHeight - 1, 1, 1, padding + contentWidth, padding + contentHeight, padding, padding);
}
export function applyTextContrastAndSharpen(image, contrast, sharpen) {
    const source = image.data;
    const output = new Uint8ClampedArray(source);
    const safeContrast = Math.max(0, contrast);
    const safeSharpen = Math.max(0, sharpen);
    const rowStride = image.width * 4;
    for (let y = 1; y < image.height - 1; y += 1) {
        for (let x = 1; x < image.width - 1; x += 1) {
            const index = y * rowStride + x * 4;
            for (let channel = 0; channel < 3; channel += 1) {
                const center = source[index + channel] ?? 0;
                const neighborAverage = ((source[index - 4 + channel] ?? center)
                    + (source[index + 4 + channel] ?? center)
                    + (source[index - rowStride + channel] ?? center)
                    + (source[index + rowStride + channel] ?? center)) / 4;
                const contrasted = 128 + (center - 128) * safeContrast;
                output[index + channel] = contrasted + (center - neighborAverage) * safeSharpen;
            }
        }
    }
    return new ImageData(output, image.width, image.height, { colorSpace: image.colorSpace });
}
export function imageChanged(previous, current, threshold) {
    if (!previous || previous.width !== current.width || previous.height !== current.height)
        return true;
    const pixelCount = current.width * current.height;
    const step = Math.max(1, Math.floor(Math.sqrt(pixelCount / 2_048)));
    let difference = 0;
    let changedPixels = 0;
    let sampled = 0;
    for (let y = 0; y < current.height; y += step) {
        for (let x = 0; x < current.width; x += step) {
            const index = (y * current.width + x) * 4;
            const pixelDifference = (Math.abs((current.data[index] ?? 0) - (previous.data[index] ?? 0))
                + Math.abs((current.data[index + 1] ?? 0) - (previous.data[index + 1] ?? 0))
                + Math.abs((current.data[index + 2] ?? 0) - (previous.data[index + 2] ?? 0))) / (255 * 3);
            difference += pixelDifference;
            if (pixelDifference >= 0.08)
                changedPixels += 1;
            sampled += 1;
        }
    }
    if (!sampled)
        return false;
    const localizedChangeThreshold = Math.min(0.006, Math.max(0.0015, threshold * 0.25));
    return difference / sampled >= threshold || changedPixels / sampled >= localizedChangeThreshold;
}
export function imageInferenceRequired(previous, current, lastInferredAt, capturedAt, maxIntervalMs, changeThreshold) {
    return previous === null
        || lastInferredAt === null
        || capturedAt - lastInferredAt >= maxIntervalMs
        || imageChanged(previous, current, changeThreshold);
}
