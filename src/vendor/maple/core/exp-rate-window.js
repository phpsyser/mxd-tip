// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
/** Interpolate only between real, confirmed endpoints. Never extrapolate. */
export function interpolateExpGain(leftAt, leftGain, rightAt, rightGain, at) {
    const fraction = rightAt === leftAt ? 0 : (at - leftAt) / (rightAt - leftAt);
    return leftGain + (rightGain - leftGain) * fraction;
}
