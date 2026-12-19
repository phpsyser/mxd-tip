// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
// Adjacent GCW cells share a dark seam: crossing it compares two equal pixels.
// Measure the inner rail against the seam itself, independently on all four sides.
export function gcwBorderContrasts(rgb, [, x, y, size], straight = false) {
    const radius = Math.max(1, Math.round(size * .03));
    if (x - radius < 0 || y - radius < 0 || x + size + radius >= rgb.cols || y + size + radius >= rgb.rows)
        return null;
    const pixels = rgb.data, stride = rgb.step[0];
    const gray = (xx, yy) => {
        const i = Math.round(yy) * stride + Math.round(xx) * 3;
        return (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
    };
    const innerStart = Math.max(radius + 1, Math.round(size * .045)), innerEnd = Math.max(innerStart, Math.round(size * .1));
    return [0, 1, 2, 3].map(side => {
        const samples = [.15, .25, .35, .5, .65, .75, .85].map(p => {
            const sample = d => side === 0 ? gray(x + size * p, y + d)
                : side === 1 ? gray(x + size * p, y + size - 1 - d)
                    : side === 2 ? gray(x + d, y + size * p) : gray(x + size - 1 - d, y + size * p);
            let inner = -Infinity, border = Infinity;
            for (let d = innerStart; d <= innerEnd; d++)
                inner = Math.max(inner, sample(d));
            if (straight)
                return Array.from({ length: radius * 2 + 1 }, (_, i) => inner - sample(i - radius));
            for (let d = -radius; d <= radius; d++)
                border = Math.min(border, sample(d));
            return inner - border;
        });
        // A dark outline inside an icon can yield a high median when each pixel
        // chooses its own offset. A HUD edge has contrast along a common line.
        if (straight)
            return Math.max(...samples[0].map((_, offset) => samples.map(row => row[offset]).sort((a, b) => a - b)[2]));
        const values = samples.sort((a, b) => a - b);
        return values[Math.floor(values.length / 2)];
    });
}
