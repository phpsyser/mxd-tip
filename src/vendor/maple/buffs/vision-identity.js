// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
// Row-centering removes additive RGB tint. A positive shared RGB gain models
// brightness without rotating pigment. The template's chromatic energy weights
// each row: shaded liquid must not lose its vote to a bright neutral bottle cap.
export function identityReference(rgb, alpha) {
    const rows = [], dense = alpha.reduce((sum, a) => sum + a, 0) > 32 * 32 * 255 * .9;
    for (let y = 3; y < 29; y++) {
        const points = [];
        for (let x = y < 14 ? 3 : dense ? 21 : y < 23 ? 14 : 17; x < 29; x++) {
            if (alpha[y * 32 + x] < 245)
                continue;
            const offset = (y * 32 + x) * 3;
            points.push({ offset, color: Array.from(rgb.slice(offset, offset + 3)) });
        }
        if (points.length >= 3)
            rows.push(points);
    }
    return rows;
}
// The countdown veil adds a different tint to each horizontal strip. Remove
// row means before measuring the alignment of brightness and colour separately.
function rowFeatures(pixels, rows) {
    const gray = [], chroma = [], energy = [0, 0, 0];
    for (const row of rows) {
        const mean = [0, 1, 2].map(c => row.reduce((n, i) => n + pixels[i + c], 0) / row.length);
        for (const i of row) {
            const g = (pixels[i] - mean[0] + pixels[i + 1] - mean[1] + pixels[i + 2] - mean[2]) / 3;
            gray.push(g);
            for (let c = 0; c < 3; c++) {
                const v = pixels[i + c] - mean[c] - g;
                chroma.push(v);
                energy[c] += v * v;
            }
        }
    }
    return { gray, chroma, energy };
}
const dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
const cosine = (a, b) => dot(a, b) / Math.max(1, Math.sqrt(dot(a, a) * dot(b, b)));
const project = (chroma, weights) => [0, 1, 2].map(c => weights.reduce((n, w, i) => n + w * chroma[i * 3 + c], 0));
export function upperRowReference(pixels, alpha) {
    const rows = [];
    // Leave two rows for the blur kernel above the lower-left digit outline.
    for (let y = 3; y < 17; y++) {
        const row = [];
        for (let x = 3; x < 29; x++)
            if (alpha[y * 32 + x] >= 245)
                row.push((y * 32 + x) * 3);
        if (row.length >= 3)
            rows.push(row);
    }
    const { gray, chroma, energy } = rowFeatures(pixels, rows);
    const channel = energy.indexOf(Math.max(...energy));
    const weights = gray.map((_, i) => chroma[i * 3 + channel]);
    return { rows, gray, chroma, weights, pigment: project(chroma, weights), sourceEnergy: dot(chroma, chroma) };
}
export function upperRowEvidence(pixels, reference) {
    const started = performance.now();
    const { rows, weights, pigment, sourceEnergy } = reference;
    const { gray, chroma } = rowFeatures(pixels, rows);
    const shape = cosine(reference.gray, gray), spatialChroma = cosine(reference.chroma, chroma);
    const actual = project(chroma, weights), observedEnergy = dot(chroma, chroma);
    const hue = cosine(pigment, actual), gain = Math.hypot(...actual) / Math.max(1, Math.hypot(...pigment));
    const rejectionReason = shape < .85 ? 'weak-row-shape'
        : sourceEnergy <= 2000 || observedEnergy <= 2000 || gain < .04 ? 'weak-row-colour'
            : hue < .95 ? 'row-hue-mismatch' : spatialChroma < .55 ? 'row-spatial-mismatch' : null;
    return { shape, spatialChroma, hue, gain, sourceEnergy, observedEnergy, rejectionReason, elapsedMs: performance.now() - started };
}
export function identityEvidence(pixels, rows) {
    let error = 0, energy = 0, colorEnergy = 0, count = 0, pigmentCount = 0, rowColor = 0, rowWeight = 0, referenceEnergy = 0, referenceColorEnergy = 0;
    for (const points of rows) {
        const sourceMean = [0, 1, 2].map(c => points.reduce((n, p) => n + p.color[c], 0) / points.length);
        const frameMean = [0, 1, 2].map(c => points.reduce((n, p) => n + pixels[p.offset + c], 0) / points.length);
        let covariance = 0, variance = 0;
        for (const p of points)
            for (let c = 0; c < 3; c++) {
                const a = p.color[c] - sourceMean[c];
                covariance += a * (pixels[p.offset + c] - frameMean[c]);
                variance += a * a;
            }
        if (variance < 100)
            continue;
        const gain = Math.max(0, Math.min(1.5, covariance / variance));
        let rowDot = 0, rowObserved = 0, rowSource = 0;
        for (const p of points) {
            const source = p.color.map((v, c) => v - sourceMean[c]);
            const actual = p.color.map((_, c) => pixels[p.offset + c] - frameMean[c]);
            const sourceGray = (source[0] + source[1] + source[2]) / 3;
            const actualGray = (actual[0] + actual[1] + actual[2]) / 3;
            for (let c = 0; c < 3; c++) {
                error += (actual[c] - gain * source[c]) ** 2;
                energy += actual[c] ** 2;
                const chroma = source[c] - sourceGray, observed = actual[c] - actualGray;
                colorEnergy += gain * gain * chroma * chroma;
                rowDot += observed * chroma;
                rowObserved += observed * observed;
                rowSource += chroma * chroma;
            }
            count++;
        }
        referenceEnergy += variance;
        referenceColorEnergy += rowSource;
        // Below this signal floor, a row's colour direction is mostly quantization.
        if (rowSource > 500 && rowObserved > 50) {
            rowColor += rowSource * rowDot / Math.sqrt(rowObserved * rowSource);
            rowWeight += rowSource;
            pigmentCount += points.length;
        }
    }
    return { chromaticFraction: referenceColorEnergy / Math.max(1, referenceEnergy), residual: error / Math.max(energy, 1), colorEnergy, count, pigmentCount, chroma: rowColor / Math.max(1, rowWeight) };
}
