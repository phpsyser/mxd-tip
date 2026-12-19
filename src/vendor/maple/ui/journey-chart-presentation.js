// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
/** Keep the peak reading inside the plot, preferring the space above its point. */
export function journeyPeakLabelPosition(plot, peak, peakSize) {
    if (!peak)
        return null;
    const clamp = (value, min, max) => Math.max(min, Math.min(value, Math.max(min, max)));
    const right = plot.left + plot.width;
    const bottom = plot.top + plot.height;
    const peakWidth = Math.min(peakSize.width, plot.width);
    return {
        left: clamp(peak.left - peakWidth / 2, plot.left, right - peakWidth),
        top: clamp(peak.top - peakSize.height - 8 >= plot.top ? peak.top - peakSize.height - 8 : peak.top + 8, plot.top, bottom - peakSize.height),
    };
}
/** Clock-time intervals decorate the plot; they never alter EXP or rate samples. */
export function journeyIntervals(points, rates, events, endAt) {
    const changes = [
        ...points.map(p => ({ at: p.capturedAt, name: p.mapName })),
        ...events.filter(e => e.type === 'map-change').map(e => ({ at: e.capturedAt, name: e.mapName ?? null })),
    ].sort((a, b) => a.at - b.at);
    const maps = [];
    let from = changes[0]?.at ?? endAt;
    let name = changes[0]?.name ?? null;
    for (const change of changes) {
        if (change.name === name)
            continue;
        if (change.at > from)
            maps.push({ from, to: change.at, label: name });
        from = change.at;
        name = change.name;
    }
    if (endAt > from)
        maps.push({ from, to: endAt, label: name });
    const gaps = [];
    let gapFrom = null;
    for (let i = 1; i < rates.length; i++) {
        const previous = rates[i - 1];
        const current = rates[i];
        if (current.value === null && previous.value !== null)
            gapFrom = previous.source.capturedAt;
        if (current.value !== null && gapFrom !== null) {
            gaps.push({ from: gapFrom, to: current.source.capturedAt, label: null });
            gapFrom = null;
        }
    }
    if (gapFrom !== null && endAt > gapFrom)
        gaps.push({ from: gapFrom, to: endAt, label: null });
    // A still-open pause/interruption may not yet have produced a new journey point.
    let stoppedAt = null;
    for (const event of [...events].sort((a, b) => a.capturedAt - b.capturedAt)) {
        if (event.type === 'pause' || event.type === 'capture-interrupted')
            stoppedAt ??= event.capturedAt;
        if ((event.type === 'resume' || event.type === 'capture-restored') && stoppedAt !== null) {
            gaps.push({ from: stoppedAt, to: event.capturedAt, label: null });
            stoppedAt = null;
        }
    }
    if (stoppedAt !== null && endAt > stoppedAt)
        gaps.push({ from: stoppedAt, to: endAt, label: null });
    const merged = [];
    for (const gap of gaps.sort((a, b) => a.from - b.from)) {
        const last = merged.at(-1);
        if (last && gap.from <= last.to)
            merged[merged.length - 1] = { ...last, to: Math.max(last.to, gap.to) };
        else
            merged.push(gap);
    }
    return { maps, gaps: merged };
}
export function journeyRelativeRate(value, average) {
    if (value === null || !Number.isFinite(value) || average == null || !Number.isFinite(average) || average <= 0)
        return null;
    const relative = value / average - 1;
    return Number.isFinite(relative) ? relative : null;
}
