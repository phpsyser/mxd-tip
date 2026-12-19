// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
export function deriveDisplayExperience(observedRequiredExp, ratio, absolute, precisionMode) {
    const validRequired = observedRequiredExp !== null && observedRequiredExp !== undefined
        && Number.isFinite(observedRequiredExp) && observedRequiredExp > 0
        ? Math.round(observedRequiredExp)
        : null;
    const validRatio = ratio !== null && ratio !== undefined && Number.isFinite(ratio) && ratio >= 0 && ratio <= 1
        ? ratio
        : null;
    const validAbsolute = absolute !== null && absolute !== undefined && Number.isFinite(absolute) && absolute >= 0
        ? Math.round(absolute)
        : null;
    const currentExp = validAbsolute ?? (validRequired !== null && validRatio !== null
        ? Math.round(validRequired * validRatio)
        : null);
    if (precisionMode)
        return { currentExp, requiredExp: precisionMode === 'unknown-level' ? null : validRequired, currentEstimated: validAbsolute === null && currentExp !== null, requiredEstimated: validRequired !== null };
    if (validAbsolute !== null && validRatio !== null && validRatio > 0) {
        const inferredRequired = Math.max(validAbsolute, Math.round(validAbsolute / validRatio));
        const observedRequirementMatches = validRequired !== null
            && Math.abs(validAbsolute / validRequired - validRatio) <= 0.0001;
        return {
            currentExp,
            requiredExp: observedRequirementMatches ? validRequired : inferredRequired,
            currentEstimated: false,
            requiredEstimated: !observedRequirementMatches,
        };
    }
    return {
        currentExp,
        requiredExp: validRequired,
        currentEstimated: currentExp !== null && validAbsolute === null,
        requiredEstimated: false,
    };
}
export function deriveExperienceInsightsFromValues(requiredExp, currentExp, expPerHour, etaExpPerHour = expPerHour) {
    if (requiredExp === null || requiredExp === undefined || !Number.isFinite(requiredExp) || requiredExp <= 0) {
        return { requiredExp: requiredExp ?? null, remainingExp: null, etaMs: null, fullLevelDurationMs: null };
    }
    const validRate = expPerHour !== null && expPerHour !== undefined && Number.isFinite(expPerHour) && expPerHour > 0
        ? expPerHour
        : null;
    const fullLevelDurationMs = validRate === null ? null : requiredExp / validRate * 3_600_000;
    if (currentExp === null || currentExp === undefined
        || !Number.isFinite(currentExp) || currentExp < 0 || currentExp > requiredExp) {
        return { requiredExp, remainingExp: null, etaMs: null, fullLevelDurationMs };
    }
    const remainingExp = requiredExp - currentExp;
    const validEtaRate = etaExpPerHour !== null && etaExpPerHour !== undefined && Number.isFinite(etaExpPerHour) && etaExpPerHour > 0
        ? etaExpPerHour
        : null;
    const etaMs = remainingExp === 0
        ? 0
        : validEtaRate !== null
            ? remainingExp / validEtaRate * 3_600_000
            : null;
    return { requiredExp, remainingExp, etaMs, fullLevelDurationMs };
}
export function ratePerHour(total, durationMs) {
    if (total === null || total === undefined || durationMs <= 0)
        return null;
    return total / durationMs * 3_600_000;
}
