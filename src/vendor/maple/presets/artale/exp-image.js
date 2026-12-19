// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { composeRect } from '../../core/geometry.js';
import { enhancePreparedOcrImage, prepareOcrImage } from '../../core/image.js';
import { artaleExpNumberRect } from './layout-locator.js';
export const ARTALE_EXP_NUMBER_ENHANCEMENT = {
    scale: 4, targetContentHeight: 80, minimumScale: 1.5, scaleStep: .25,
    padding: 3, contrast: 1.16, sharpen: 0, interpolation: 'pixelated', grayscale: true,
};
/** Keep the real number glyphs, but isolate them from the outlined label and changing bar. */
export function prepareArtaleExpNumbers(source, manual = false) {
    const rect = artaleExpNumberRect(source.source, manual);
    if (!rect)
        return null;
    const numeric = prepareOcrImage(source.source, source.source.width, source.source.height, rect);
    const padding = 12, width = numeric.source.width + 2 * padding, height = numeric.source.height + 2 * padding;
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    for (let y = 0; y < numeric.source.height; y++) {
        data.set(numeric.source.data.subarray(y * numeric.source.width * 4, (y + 1) * numeric.source.width * 4), ((y + padding) * width + padding) * 4);
    }
    const padded = new ImageData(data, width, height);
    const enhanced = enhancePreparedOcrImage({ ...numeric, source: padded }, ARTALE_EXP_NUMBER_ENHANCEMENT);
    const sx = enhanced.transform.contentWidth / width, sy = enhanced.transform.contentHeight / height;
    return { ...numeric, sourceRect: composeRect(source.sourceRect, numeric.sourceRect), processed: enhanced.processed,
        transform: { contentX: enhanced.transform.contentX + padding * sx, contentY: enhanced.transform.contentY + padding * sy,
            contentWidth: numeric.source.width * sx, contentHeight: numeric.source.height * sy } };
}
