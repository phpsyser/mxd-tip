// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { samePixelBand } from '../core/same-pixels.js';
import { COMPACT_HUD } from '../presets/mxdc/layout-regions.js';
import { readClassicTray } from './classic-tray.js';
import { pickupLayouts } from './presets.js';
export function pickupRegion(id, hud, monitor, frameWidth, frameHeight) {
    if (!hud || hud.method !== 'detected' || hud.confidence <= 0)
        return null;
    const layout = pickupLayouts[id];
    const bar = hud.rect;
    const hudRight = bar.x + bar.width;
    if (monitor && !layout.hudSpansViewport && hudRight < .89)
        return null;
    // The native classic status bar remains centered at 1364 px in widescreen.
    // Its notifications follow the game viewport, including in full-screen monitor capture.
    const centeredClassic = id === 'mxdc' && bar.width < .97 && bar.width > .35
        && Math.abs(bar.x - (1 - hudRight)) < .015 && bar.y + bar.height >= .985;
    const right = monitor && layout.hudSpansViewport && !centeredClassic ? hudRight : 1;
    if (right <= 0 || right > 1.01)
        return null;
    const hudBottom = bar.y + bar.height;
    if (id === 'mxdc' && hud.hudVariant === 'compact') {
        const sx = bar.width * frameWidth / COMPACT_HUD.width;
        const measured = bar.height * frameHeight / COMPACT_HUD.height;
        // A one-pixel error on the short HP border moves the top of the tray
        // by nine pixels. Keep the observed bar anchor, not the inferred HUD top.
        const sy = Math.abs(measured - sx) * COMPACT_HUD.borderHeight <= 1.001 ? sx : measured;
        const trayHeight = Math.round(84 * sy);
        const width = Math.min(right, 306 * sx / frameWidth);
        const anchor = bar.y * frameHeight + COMPACT_HUD.anchorY * measured;
        const top = (anchor - (COMPACT_HUD.anchorY + 118) * sy) / frameHeight;
        if (top >= 0 && trayHeight >= 6) {
            const x = Math.min(1, right) - width;
            const originalRegion = Math.round(84 * measured) === trayHeight ? undefined : {
                x, width, y: bar.y - 118 * measured / frameHeight,
                height: (Math.round(84 * measured) + Math.round(2 * measured)) / frameHeight,
            };
            return { x, y: top, width, height: (trayHeight + Math.round(2 * sy)) / frameHeight, fixedRows: true, trayHeight, originalRegion };
        }
    }
    // Window borders change the frame height without changing the HUD's line pitch.
    if (centeredClassic) {
        const hudScale = bar.width * frameWidth / 1364;
        const trayScale = Math.min(frameHeight / 768, frameWidth / 1366);
        const trayHeight = Math.round(84 * trayScale);
        const bottom = bar.y - 116 * hudScale / frameHeight;
        const width = Math.min(1, 306 * trayScale / frameWidth);
        return { x: 1 - width, y: bottom - trayHeight / frameHeight, width,
            height: (trayHeight + Math.round(2 * trayScale)) / frameHeight, fixedRows: true, trayHeight };
    }
    if (id === 'mxdc' && bar.width >= .97 && bar.height >= .045 && bar.height <= .06 && hudBottom >= .985) {
        // At the native HUD width (1364px), the first slot starts 202px above the HUD
        // and the six slots are 14px tall. The tray ends above the shortcut bar.
        const unit = bar.width * frameWidth / (1364 * frameHeight);
        const trayHeight = Math.round(84 * unit * frameHeight);
        return { x: Math.min(1, right) - .22, y: bar.y - 202 * unit, width: .22, height: (trayHeight + 2) / frameHeight, fixedRows: true, trayHeight };
    }
    // GCW anchors notifications to the viewport, separately from its centered HUD.
    if (id === 'gcw' && !monitor && bar.height >= .043 && bar.height <= .055 && hudBottom >= .985) {
        return { x: .76, y: hudBottom - .3135, width: .24, height: .119, fixedRows: true };
    }
    const bottom = Math.min(1, bar.y - layout.bottomOffset * bar.height);
    const width = Math.min(right, layout.width * (monitor ? bar.width : 1));
    const height = Math.min(bottom, layout.height);
    return width > .03 && height > .03 ? { x: Math.min(1, right) - width, y: bottom - height, width, height } : null;
}
export function readPickupRows(image, uiHeight, id, fixedRows = false, trayHeight, manual = false, previous) {
    const { width, height, data } = image;
    if (fixedRows && id === 'mxdc')
        return readClassicTray(image, trayHeight, previous);
    const maximumGlyphHeight = Math.max(11, Math.round(uiHeight * .71));
    const minimumGlyphHeight = Math.max(4, Math.round(uiHeight * .14));
    const luminance = new Uint8Array(width * height);
    for (let i = 0; i < luminance.length; i++) {
        const p = 4 * i;
        luminance[i] = (data[p] * 3 + data[p + 1] * 6 + data[p + 2]) / 10;
    }
    if (fixedRows)
        return readPickupTray(image, luminance, id, previous);
    // A hand-drawn crop may end immediately after the last digit instead of at the viewport edge.
    const [minMargin, maxMargin] = manual ? [0, Math.max(1, pickupLayouts[id].textRightMargin[1])] : pickupLayouts[id].textRightMargin;
    const minimumSpan = id === 'gcw' ? 7 : 3;
    const rightBand = Math.floor(width * .19);
    const rowRight = new Int32Array(height).fill(-1);
    const rowCount = new Uint16Array(height);
    for (let y = 2; y < height - 2; y++) {
        for (let x = Math.max(2, width - rightBand); x < width - 1; x++) {
            if (!pickupGlyphEdge(luminance, y * width + x, width))
                continue;
            rowRight[y] = x;
            rowCount[y]++;
        }
    }
    const rows = [];
    let start = -1;
    for (let y = 2; y < height - 1; y++) {
        if (rowCount[y] >= 4 && rowCount[y] <= rightBand * .58) {
            if (start < 0)
                start = y;
            continue;
        }
        if (start < 0)
            continue;
        if (y + 1 < height - 1 && rowCount[y + 1] >= 5 && rowCount[y + 1] <= rightBand * .58)
            continue;
        const end = y;
        const glyphHeight = end - start;
        if (glyphHeight >= minimumGlyphHeight && glyphHeight <= maximumGlyphHeight && start > 2 && end < height - 3) {
            let right = 0;
            for (let yy = start; yy < end; yy++)
                right = Math.max(right, rowRight[yy]);
            if (width - right < uiHeight * minMargin || width - right > uiHeight * maxMargin) {
                start = -1;
                continue;
            }
            const columns = new Uint8Array(right + 1);
            // Evaluate the rest of the crop only where the right edge shows a usable text row.
            for (let yy = start; yy < end; yy++) {
                for (let x = 2; x <= right; x++)
                    if (pickupGlyphEdge(luminance, yy * width + x, width))
                        columns[x]++;
            }
            let left = right, empty = 0;
            const maxSpace = Math.max(10, Math.round(glyphHeight * 1.4));
            for (let x = right; x >= 2 && empty < maxSpace; x--) {
                if (columns[x]) {
                    left = x;
                    empty = 0;
                }
                else
                    empty++;
            }
            const span = right - left + 1;
            const density = columns.slice(left).reduce((sum, value) => sum + value, 0) / (span * glyphHeight);
            if (span >= glyphHeight * minimumSpan && left > 3 && right < width - 2 && density >= .10 && density <= .57) {
                const x0 = left - 3, x1 = Math.min(width, right + 4), y0 = start - 2, y1 = end + 3;
                const rowWidth = x1 - x0;
                const cropped = new Uint8ClampedArray(rowWidth * (y1 - y0) * 4);
                for (let yy = y0; yy < y1; yy++) {
                    const offset = (yy * width + x0) * 4;
                    cropped.set(data.subarray(offset, offset + rowWidth * 4), (yy - y0) * rowWidth * 4);
                }
                rows.push({ cropLeft: x0, cropTop: y0, y: (start + end) / 2, height: glyphHeight, glyphs: columns.slice(left).reverse(),
                    quality: density * Math.min(1, glyphHeight / (uiHeight * .32)), pixels: new ImageData(cropped, rowWidth, y1 - y0) });
            }
        }
        start = -1;
    }
    return rows.slice(-18);
}
function readPickupTray(image, luminance, id, previous) {
    const { width, height } = image;
    const pitch = id === 'mxdc' ? height / 6 : height * (.01815 / .119);
    const first = id === 'mxdc' ? pitch * .5 : height * (.0194 / .119);
    const rows = [];
    for (let line = 0; line < 6; line++) {
        const center = first + line * pitch;
        const top = Math.max(1, Math.round(center - pitch * .5));
        const bottom = Math.min(height - 1, Math.round(center + pitch * .5));
        if (previous && samePixelBand(image, previous.pixels, top - 1, bottom + 1)) {
            const cached = previous.rows.find(row => row.linesBelow === 5 - line);
            if (cached)
                rows.push({ ...cached });
            continue;
        }
        const columns = new Uint8Array(width);
        const strokes = new Uint8Array(width);
        for (let y = top; y < bottom; y++) {
            const band = 1 << Math.floor((y - top) * 8 / (bottom - top));
            for (let x = 1; x < width - 1; x++) {
                const p = y * width + x;
                if (!pickupGlyphEdge(luminance, p, width))
                    continue;
                const rgb = p * 4;
                const red = image.data[rgb], green = image.data[rgb + 1], blue = image.data[rgb + 2];
                if (Math.max(red, green, blue) - Math.min(red, green, blue) <= 52) {
                    columns[x]++;
                    strokes[x] = strokes[x] | band;
                }
            }
        }
        const end = width - 2;
        const firstEndingColumn = Math.max(1, Math.floor(width - pitch * 1.25));
        let right = end;
        while (right > firstEndingColumn && columns[right] < 2)
            right--;
        if (right === firstEndingColumn)
            continue;
        let left = right, empty = 0, edges = 0;
        const wordGap = pitch * (id === 'gcw' ? 1.15 : .85);
        for (let x = right; x >= 1 && empty < wordGap; x--) {
            if (columns[x] >= 2) {
                left = x;
                empty = 0;
                edges += columns[x];
            }
            else
                empty++;
        }
        const span = right - left + 1;
        if (span < pitch * 4 || edges < span)
            continue;
        // Background edges can split the first word from the right-aligned text.
        // Right-aligned English suffixes can remain legible after the name
        // loses contrast. Include enough room for the name in those narrow crops.
        const margin = id === 'gcw' ? span < pitch * 8 ? pitch * 16 - span : pitch * 3.2 : pitch;
        const x0 = Math.max(0, left - Math.round(margin));
        // Keep the text shadow while excluding stray pixels at the window edge.
        const x1 = id === 'mxdc' ? Math.min(width, right + 3) : width;
        const rowWidth = x1 - x0;
        const cropped = new Uint8ClampedArray(rowWidth * (bottom - top) * 4);
        for (let y = top; y < bottom; y++) {
            const offset = (y * width + x0) * 4;
            cropped.set(image.data.subarray(offset, offset + rowWidth * 4), (y - top) * rowWidth * 4);
        }
        rows.push({ cropLeft: x0, cropTop: top, y: center, height: bottom - top, glyphs: columns.slice(left).reverse(), strokes: strokes.slice(left).reverse(), quality: edges / span,
            pixels: new ImageData(cropped, rowWidth, bottom - top), linesBelow: 5 - line });
    }
    return rows;
}
function pickupGlyphEdge(luminance, p, width) {
    const value = luminance[p];
    return value >= 110
        && value - Math.min(luminance[p - 1], luminance[p + 1]) >= 28
        && value - Math.min(luminance[p - width], luminance[p + width]) >= 21;
}
const strokeCounts = Uint8Array.from({ length: 256 }, (_, bits) => bits.toString(2).replaceAll('0', '').length);
export function samePickupRow(a, b) {
    const longest = Math.max(a.glyphs.length, b.glyphs.length);
    if (Math.abs(a.height - b.height) > Math.max(3, a.height * .38)
        || Math.abs(a.glyphs.length - b.glyphs.length) > Math.max(5, longest * .13))
        return false;
    for (let offset = -2; offset <= 2; offset++) {
        let overlap = 0, total = 0, suffixOverlap = 0, suffixTotal = 0, strokeMismatch = 0, strokeTotal = 0;
        const suffixWidth = Math.min(Math.round(longest * .43), Math.max(20, a.height * 5));
        for (let i = 0; i < longest; i++) {
            const x = (a.glyphs[i] ?? 0) / a.height;
            const y = (b.glyphs[i + offset] ?? 0) / b.height;
            total += Math.max(x, y);
            overlap += Math.min(x, y);
            if (i < suffixWidth) {
                suffixTotal += Math.max(x, y);
                suffixOverlap += Math.min(x, y);
                if (a.strokes && b.strokes) {
                    const first = a.strokes[i] ?? 0;
                    const second = b.strokes[i + offset] ?? 0;
                    strokeTotal += strokeCounts[first | second];
                    const adjacentFirst = first | first << 1 | first >> 1;
                    const adjacentSecond = second | second << 1 | second >> 1;
                    strokeMismatch += strokeCounts[first & ~adjacentSecond] + strokeCounts[second & ~adjacentFirst];
                }
            }
        }
        if (total && suffixTotal && overlap / total >= .73 && suffixOverlap / suffixTotal >= .71
            && (!strokeTotal || strokeMismatch / strokeTotal <= .26))
            return true;
    }
    return false;
}
