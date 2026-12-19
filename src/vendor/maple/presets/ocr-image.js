// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { enhancePreparedOcrImage } from '../core/image.js';
import { prepareManualImage } from './mxdc/attribute-source.js';
import { prepareClassicExpInverseRecovery } from './mxdc/exp-recovery.js';
/** Runtime and calibration must send/show the same pixels, including fallback processing. */
export function prepareDefinitionOcrImage(source, definition, enhancementIndex = 0) {
    const enhancement = definition.imageEnhancements?.length
        ? definition.imageEnhancements[enhancementIndex % definition.imageEnhancements.length]
        : definition.imageEnhancement;
    return definition.prepareImage
        ? definition.prepareImage(source, enhancement, enhancementIndex)
        : enhancePreparedOcrImage(source, enhancement);
}
/** A known digit treatment may help inside the crop; it never gates manual OCR. */
export function prepareManualOcrImage(source, definition, enhancementIndex = 0) {
    if (definition.metric === 'exp' && enhancementIndex === 2)
        return prepareClassicExpInverseRecovery(source);
    if (enhancementIndex > 0)
        return prepareManualImage(source, 2);
    return (definition.metric === 'level' ? prepareDefinitionOcrImage(source, definition) : null) ?? prepareManualImage(source);
}
