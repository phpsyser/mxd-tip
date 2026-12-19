// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
export function clampRect(rect) {
    const x = Math.min(1, Math.max(0, rect.x));
    const y = Math.min(1, Math.max(0, rect.y));
    return {
        x,
        y,
        width: Math.min(1 - x, Math.max(0.002, rect.width)),
        height: Math.min(1 - y, Math.max(0.002, rect.height)),
    };
}
export function toPixelRect(rect, width, height) {
    const safe = clampRect(rect);
    return {
        x: Math.round(safe.x * width),
        y: Math.round(safe.y * height),
        width: Math.max(1, Math.round(safe.width * width)),
        height: Math.max(1, Math.round(safe.height * height)),
    };
}
export function composeRect(parent, child) {
    return clampRect({
        x: parent.x + child.x * parent.width,
        y: parent.y + child.y * parent.height,
        width: parent.width * child.width,
        height: parent.height * child.height,
    });
}
export function median(values) {
    if (!values.length)
        return null;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    if (sorted.length % 2)
        return sorted[middle] ?? null;
    return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}
