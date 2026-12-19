// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { expRequirementRange, intersectExpRequirementRanges } from './exp-requirement-estimator.js';
export const EXP_TRANSITION_REVIEW_MS = 120_000;
export function sameExpDigits(left, right) {
    return left.value.absolute === right.value.absolute && left.value.ratio === right.value.ratio
        && left.value.sourceId === right.value.sourceId && left.value.percentageRounding === right.value.percentageRounding
        && (left.percentagePrecision ?? 2) === (right.percentagePrecision ?? 2);
}
export function compatibleExpRequirements(left, right) {
    const before = expRequirementRange(left, left.percentagePrecision);
    const after = expRequirementRange(right, right.percentagePrecision);
    return before != null && after != null && intersectExpRequirementRanges([before, after]) !== undefined;
}
export function freshLevel(level, expected, since) {
    return level?.level === expected && level.sourceAt >= since;
}
/** Zero has no requirement of its own; nonzero loss must still fit the old level. */
export function lossMatchesLevel(before, after) {
    return after.absolute === 0 && after.ratio === 0 || compatibleExpRequirements(before, after);
}
