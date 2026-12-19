// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
export const EXP_REQUIREMENT_SAMPLE_COUNT = 3;
export const EXP_REQUIREMENT_RELATIVE_TOLERANCE = 0.005;
export const EXP_RATIO_MATCH_TOLERANCE = 0.0002;
/** Constant-space comparison of two display conventions for one growing level. */
export class ExpRoundingProbe {
    // An accepted point that contradicts truncation rules it out for this level.
    // An uncommitted OCR outlier must not have that power.
    floor;
    lower = 0;
    secondLower = 0;
    upper = Infinity;
    secondUpper = Infinity;
    count = 0;
    absolute = 0;
    ratio = 0;
    observe(value, precision, nearest, accepted) {
        if (this.floor === null || !value.absolute || !value.ratio)
            return;
        const range = expRequirementRange({ ...value, percentageRounding: 'floor' }, precision);
        const floor = this.floor && range ? intersectExpRequirementRanges([this.floor, range]) : range;
        if (!floor) {
            if (accepted)
                this.floor = null;
            return;
        }
        if (value.absolute <= this.absolute || value.ratio < this.ratio)
            return;
        this.floor = floor;
        this.absolute = value.absolute;
        this.ratio = value.ratio;
        this.count++;
        // Only removing the largest lower bound or smallest upper bound can
        // restore a common intersection. Include ties from distinct readings.
        this.secondLower = Math.max(this.secondLower, Math.min(this.lower, nearest.minimum));
        this.lower = Math.max(this.lower, nearest.minimum);
        this.secondUpper = Math.min(this.secondUpper, Math.max(this.upper, nearest.maximum));
        this.upper = Math.min(this.upper, nearest.maximum);
        if (this.count >= 4 && this.secondLower > this.upper && this.lower > this.secondUpper)
            return floor;
    }
}
/** Infers level requirements from runtime OCR without a bundled game data table. */
export class ExpRequirementEstimator {
    levels = new Map();
    reset(seed) {
        this.levels.clear();
        if (seed)
            this.seed(seed.level, seed.value);
    }
    seed(level, value) {
        if (!validLevel(level) || value.estimated || value.percentageOnly)
            return;
        const required = normalizedRequirement(value.requiredExp);
        if (required !== null) {
            this.levels.set(level, { confirmed: required, samples: [], zeroSamples: [], zeroConfirmed: false });
            return;
        }
        if (value.absolute === 0 && value.ratio === 0) {
            this.levels.set(level, { confirmed: undefined, samples: [], zeroSamples: [], zeroConfirmed: true });
        }
    }
    observe(level, value, sourceAt, options = {}) {
        if (!validLevel(level) || !validExactExp(value) || !Number.isFinite(sourceAt))
            return unavailable();
        const state = this.levels.get(level) ?? { confirmed: undefined, samples: [], zeroSamples: [], zeroConfirmed: false };
        this.levels.set(level, state);
        const carriedRequirement = normalizedRequirement(value.requiredExp);
        if (carriedRequirement !== null) {
            state.confirmed = carriedRequirement;
            state.samples = [];
            state.zeroSamples = [];
            state.zeroConfirmed = false;
            return confirmed(carriedRequirement);
        }
        if (value.absolute === 0 && value.ratio === 0) {
            if (state.confirmed !== undefined)
                return confirmed(state.confirmed);
            if (state.zeroConfirmed)
                return confirmed(null);
            const previousZeroAt = state.zeroSamples.at(-1);
            if (previousZeroAt !== undefined && sourceAt <= previousZeroAt)
                return pending(null);
            state.zeroSamples = [...state.zeroSamples.slice(-(EXP_REQUIREMENT_SAMPLE_COUNT - 1)), sourceAt];
            if (options.independentlyConfirmed || state.zeroSamples.length >= EXP_REQUIREMENT_SAMPLE_COUNT) {
                state.zeroConfirmed = true;
                state.zeroSamples = [];
                return confirmed(null);
            }
            return pending(null);
        }
        const range = expRequirementRange(value, options.percentagePrecision);
        if (!range)
            return unavailable(state.confirmed ?? null);
        if (range.maximum === Number.MAX_SAFE_INTEGER) {
            if (state.confirmed !== undefined && requirementRangeContains(range, state.confirmed))
                return confirmed(state.confirmed);
            state.confirmed = undefined;
            state.samples = [];
            return confirmed(null);
        }
        if (state.confirmed !== undefined && requirementRangeContains(range, state.confirmed)) {
            state.samples = [];
            state.zeroSamples = [];
            state.zeroConfirmed = false;
            return confirmed(state.confirmed);
        }
        const requiredExp = this.observeRequirementCandidate(state, value, range, sourceAt, options.independentlyConfirmed ? 1 : EXP_REQUIREMENT_SAMPLE_COUNT);
        state.zeroSamples = [];
        state.zeroConfirmed = false;
        if (requiredExp === null)
            return pending(state.confirmed ?? null);
        state.confirmed = requiredExp;
        return confirmed(requiredExp);
    }
    requirementFor(level) {
        const state = this.levels.get(level);
        return state?.confirmed ?? (state?.zeroConfirmed ? null : undefined);
    }
    observeRequirementCandidate(state, value, range, sourceAt, requiredSamples) {
        const sample = { absolute: value.absolute, ratio: value.ratio, range, sourceAt };
        const previous = state.samples.at(-1);
        if (previous && sourceAt <= previous.sourceAt)
            return null;
        if (!previous || samplesAreCompatible(previous, sample)) {
            state.samples = [...state.samples.slice(-(EXP_REQUIREMENT_SAMPLE_COUNT - 1)), sample];
        }
        else {
            state.samples = [sample];
        }
        if (state.samples.length < requiredSamples)
            return null;
        const intersection = intersectExpRequirementRanges(state.samples.map((entry) => entry.range));
        if (!intersection) {
            state.samples = [sample];
            return null;
        }
        state.samples = [];
        return representativeExpRequirement(intersection, sample.absolute, inferExpRequirement(value));
    }
}
export function inferExpRequirement(value) {
    if (!validExactExp(value) || value.ratio === 0)
        return null;
    const inferred = value.absolute / value.ratio;
    return Number.isFinite(inferred) && inferred > 0 ? inferred : null;
}
/** Models the whole-number level requirement compatible with a rounded percentage. */
export function expRequirementRange(value, percentagePrecision = 2) {
    const { absolute, ratio } = value;
    if (value.percentageRounding === 'floor')
        percentagePrecision = value.percentagePrecision ?? percentagePrecision;
    if (absolute === null || ratio === null
        || !Number.isSafeInteger(absolute) || absolute < 0
        || !Number.isFinite(ratio) || ratio < 0 || ratio > 1
        || !Number.isInteger(percentagePrecision) || percentagePrecision < 0 || percentagePrecision > 4) {
        return undefined;
    }
    if (absolute === 0 && ratio === 0)
        return null;
    if (value.percentageRounding === 'floor' && absolute > 0) {
        const step = 10 ** (-(value.percentagePrecision ?? percentagePrecision)) / 100;
        // The upper percentage boundary is exclusive. Zero percent supplies a
        // lower bound only; never turn that unbounded interval into an estimate.
        const lower = absolute / Math.min(1, ratio + step);
        const minimum = ratio === 1 ? absolute : Math.max(absolute, Math.floor(lower + Number.EPSILON * Math.abs(lower) * 4) + 1);
        const maximum = ratio === 0 ? Number.MAX_SAFE_INTEGER : Math.floor(absolute / ratio + Number.EPSILON * absolute / ratio * 4);
        return minimum <= maximum ? { minimum, maximum } : undefined;
    }
    if (absolute <= 0 || ratio <= 0)
        return undefined;
    const halfStep = 0.5 * 10 ** (-percentagePrecision) / 100;
    const minimumRatio = Math.max(Number.EPSILON, ratio - halfStep);
    const maximumRatio = Math.min(1, ratio + halfStep);
    // Decimal HUD percentages can land exactly on an integer requirement.
    // Remove only floating-point division noise before rounding the endpoints;
    // otherwise a valid boundary can exclude the true requirement by one EXP.
    const lower = absolute / maximumRatio, upper = absolute / minimumRatio;
    const minimum = Math.max(absolute, Math.ceil(lower - Number.EPSILON * Math.abs(lower) * 4));
    const maximum = Math.floor(upper + Number.EPSILON * Math.abs(upper) * 4);
    return Number.isSafeInteger(minimum) && Number.isSafeInteger(maximum) && minimum > 0 && maximum >= minimum
        ? { minimum, maximum }
        : undefined;
}
export function intersectExpRequirementRanges(ranges) {
    if (!ranges.length)
        return undefined;
    const minimum = Math.max(...ranges.map((range) => range.minimum));
    const maximum = Math.min(...ranges.map((range) => range.maximum));
    return minimum <= maximum ? { minimum, maximum } : undefined;
}
export function requirementRangeContains(range, requirement) {
    return Number.isSafeInteger(requirement)
        && requirement >= range.minimum
        && requirement <= range.maximum;
}
export function representativeExpRequirement(range, absolute = 0, preferred) {
    const roundedPreferred = preferred === null || preferred === undefined ? null : Math.round(preferred);
    if (roundedPreferred !== null && requirementRangeContains(range, roundedPreferred)) {
        return Math.max(absolute, roundedPreferred);
    }
    return Math.max(absolute, Math.round((range.minimum + range.maximum) / 2));
}
export function expMatchesRequirement(value, requiredExp, percentagePrecision = value.percentagePrecision ?? 2) {
    if (!validExactExp(value))
        return false;
    if (value.absolute === 0 && value.ratio === 0)
        return true;
    if (requiredExp === null && value.percentageRounding === 'floor' && value.ratio === 0)
        return expRequirementRange(value, percentagePrecision) !== undefined;
    if (requiredExp === null || requiredExp <= 0)
        return false;
    const range = expRequirementRange(value, percentagePrecision);
    return range !== null && range !== undefined && requirementRangeContains(range, requiredExp);
}
export function enrichExpRequirement(value, requiredExp, approximate = requiredExp !== null) {
    return { ...value, requiredExp, requiredExpApproximate: approximate };
}
function samplesAreCompatible(first, second) {
    return second.sourceAt > first.sourceAt
        && second.absolute >= first.absolute
        && second.ratio >= first.ratio - EXP_RATIO_MATCH_TOLERANCE
        && intersectExpRequirementRanges([first.range, second.range]) !== undefined;
}
function validExactExp(value) {
    return value.absolute !== null
        && value.ratio !== null
        && !value.estimated
        && Number.isSafeInteger(value.absolute)
        && value.absolute >= 0
        && Number.isFinite(value.ratio)
        && value.ratio >= 0
        && value.ratio <= 1;
}
function normalizedRequirement(value) {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}
function validLevel(level) {
    return Number.isInteger(level) && level >= 1 && level <= 200;
}
function confirmed(requiredExp) {
    return { accepted: true, requiredExp, approximate: requiredExp !== null, confirming: false };
}
function pending(requiredExp) {
    return { accepted: false, requiredExp, approximate: requiredExp !== null, confirming: true };
}
function unavailable(requiredExp = null) {
    return { accepted: false, requiredExp, approximate: requiredExp !== null, confirming: false };
}
