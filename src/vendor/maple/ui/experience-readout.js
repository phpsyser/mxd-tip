// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
/** Match the selected visible rate, including valid zero and negative results. */
function selectEtaRate(rates, average, mode) {
    const recent = rates?.expChart?.recent;
    if (mode === 'realtime' && recent?.status === 'ready' && recent.value !== null && Number.isFinite(recent.value)) {
        return { etaRate: recent.value, etaRateSource: 'realtime' };
    }
    return average !== null && Number.isFinite(average)
        ? { etaRate: average, etaRateSource: 'average' }
        : { etaRate: null, etaRateSource: null };
}
/** One validity/hold policy for the dashboard and every widget renderer. */
export function selectExperienceReadout(rates, session, state, levelEtaMode = 'realtime') {
    const percentage = rates?.percentageExp ?? session?.aggregate.percentageExp;
    if (percentage) {
        const stale = session?.status === 'running' && rates?.expChart?.recent.status === 'stale';
        const value = stale ? null : percentage.perHour;
        return { value, etaRate: value, etaRateSource: 'average', etaMs: stale ? null : percentage.etaMs,
            unit: 'percentage-points', approximate: true, point: state?.exp ?? session?.endState?.exp,
            level: percentage.level, held: false, hidden: false, recovery: false, pending: false,
            netGain: percentage.gained, allowTrend: false };
    }
    const approximate = (session?.presetId === 'gcw' || state?.exp.percentageOnly === true)
        && (rates?.expPerHour.approximate ?? session?.aggregate.expGainedApproximate ?? state?.exp.estimated ?? false);
    const common = { approximate, unit: 'exp', etaMs: undefined };
    const partial = rates?.partialExp ?? session?.aggregate.partialExp;
    if (partial && rates?.expReadout?.scope !== 'recovery') {
        const latestExp = partial.lastConfirmedExp ?? state?.exp;
        const point = partial.waitingForLevel ? { ...latestExp, requiredExp: null, absolute: latestExp?.absolute ?? null, ratio: latestExp?.ratio ?? null }
            : rates?.expReadout?.lastConfirmed?.point ?? state?.exp;
        const value = session?.aggregate.expPerHour ?? null;
        return { ...common, value, ...selectEtaRate(rates, value, levelEtaMode), held: false, hidden: false, recovery: false, pending: false,
            point, level: partial.waitingForLevel ? null : state?.level, netGain: partial.gained, allowTrend: false };
    }
    const readout = rates?.expReadout;
    const pending = rates?.expPerHour.calculationStatus === 'pending-transition'
        || rates?.expPerHour.calculationStatus === 'unresolved-level';
    const held = readout?.status === 'updating';
    const hidden = readout ? readout.status === 'stale' || readout.status === 'recovering' : pending;
    const recovery = readout?.scope === 'recovery';
    const value = hidden ? null : held ? readout?.lastConfirmed?.value ?? null
        : recovery ? rates?.expRecovery?.value ?? null
            : rates?.expPerHour.status !== 'unavailable' ? rates?.expPerHour.value ?? null : null;
    const point = readout ? readout.lastConfirmed?.point ?? (state?.exp.percentageOnly ? state.exp : undefined) : state?.exp;
    const level = readout ? readout.lastConfirmed?.point.level ?? (state?.exp.percentageOnly ? state.level : undefined) : state?.level;
    return {
        ...common, value, ...(hidden ? { etaRate: null, etaRateSource: null } : selectEtaRate(rates, value, levelEtaMode)), held, hidden, recovery, pending,
        point, level,
        netGain: partial?.gained ?? (hidden || recovery ? null : held ? readout?.lastConfirmed?.netGain ?? null : session?.aggregate.expGained ?? null),
        allowTrend: session?.status === 'running' && !pending && !held && !hidden && !recovery,
    };
}
