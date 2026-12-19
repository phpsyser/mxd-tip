// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { samePixelBand } from '../core/same-pixels.js';
import { COMPACT_HUD } from '../presets/mxdc/layout-regions.js';
export function chatReadWindow(rect, rows) {
    const readRows = Math.min(8, rows);
    const height = Math.round(rect.height * readRows / rows);
    return { x: rect.x, y: rect.y + rect.height - height, width: rect.width, height, rows: readRows };
}
export function manualChatRows(height, sourceHeight, id, scale) {
    const style = styles[id];
    const unit = scale && scale > 0 ? scale : sourceHeight / style.reference;
    return Math.max(2, Math.min(id === 'mxdc' ? 32 : 18, Math.round(height / (style.pitch * unit))));
}
export function isCenteredClassicHud(id, hud) {
    return id === 'mxdc' && hud?.method === 'detected' && hud.confidence > 0
        && hud.rect.width < .97 && hud.rect.width > .35
        && Math.abs(hud.rect.x - (1 - (hud.rect.x + hud.rect.width))) < .015
        && hud.rect.y + hud.rect.height >= .985;
}
export function hudChatScale(id, hud, frameWidth) {
    if (!hud || hud.method !== 'detected' || hud.confidence <= 0 || hud.rect.width <= 0 || frameWidth <= 0)
        return undefined;
    if (id === 'gcw')
        return hud.rect.width * frameWidth / 1120;
    return hud.rect.width * frameWidth / (hud.hudVariant === 'compact' ? COMPACT_HUD.width : 1364);
}
export function manualChatScale(id, hud, frameWidth, frameHeight) {
    const fallback = frameHeight / (id === 'mxdc' ? 720 : 1080);
    const hs = hudChatScale(id, hud, frameWidth);
    return hs && (isCenteredClassicHud(id, hud) || Math.abs(hs - fallback) > .15) ? hs : fallback;
}
export function hudChatSearchRect(id, hud, frameWidth, frameHeight) {
    const scale = hudChatScale(id, hud, frameWidth);
    if (!scale || frameHeight <= 0)
        return null;
    const barLeft = hud.rect.x * frameWidth;
    const barTop = hud.rect.y * frameHeight;
    const barWidth = hud.rect.width * frameWidth;
    const x = Math.max(0, Math.floor(barLeft - 24 * scale));
    const y = Math.max(0, Math.floor(barTop - 460 * scale));
    const width = Math.min(frameWidth - x, Math.ceil(Math.max(barWidth * .78, 860 * scale)));
    const height = Math.min(frameHeight - y, Math.ceil(barTop + 8 * scale) - y);
    if (width < Math.round(180 * scale) || height < Math.round(24 * scale))
        return null;
    return { x, y, width, height, scale };
}
export function defaultChatRect(id, mode, hud, frameWidth, frameHeight) {
    const scale = hudChatScale(id, hud, frameWidth);
    if (isCenteredClassicHud(id, hud) && scale && frameHeight > 0) {
        const x = Math.max(0, Math.min(.95, hud.rect.x));
        const width = Math.min(1 - x, 680 * scale / frameWidth);
        const height = (mode === 'chatCompact' ? 13 : 65) * scale / frameHeight;
        const y = Math.max(0, hud.rect.y - (mode === 'chatCompact' ? 26 : 106) * scale / frameHeight);
        return { x, y, width, height };
    }
    return {
        x: id === 'gcw' ? .21 : .006,
        y: mode === 'chatCompact' ? .918 : .815,
        width: id === 'gcw' ? .4 : .49,
        height: mode === 'chatCompact' ? .018 : .086,
    };
}
// Green and lavender chat strokes in the compact Chinese client's font.
export function coloredChatInk(red, green, blue) {
    if (green >= 181 && green - red >= 42 && green - blue >= 68)
        return 1;
    if (red >= 183 && blue >= 196 && red - green >= 32 && blue - green >= 48)
        return 2;
    return 0;
}
/** The translucent colon uses the same hue as the text, at lower intensity. */
export function coloredChatSpeaker(image) {
    const { data, width, height } = image;
    if (height < 8 || height > 30)
        return;
    const scale = height / 13;
    const columns = [new Uint16Array(width), new Uint16Array(width)];
    for (let i = 0; i < width * height; i++) {
        const color = coloredChatInk(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
        if (color)
            columns[color - 1][i % width]++;
    }
    const candidates = [];
    for (const [color, ink] of columns.entries()) {
        const left = ink.findIndex(count => count > 0);
        let right = width;
        while (right > 0 && !ink[right - 1])
            right--;
        if (left < 0 || left > 4 * scale || right - left < 12 * scale)
            continue;
        for (let x = left + Math.round(9 * scale); x < Math.min(left + 24 * height, right - 1); x++) {
            if (ink[x])
                continue;
            // The outline of each dot may extend across two adjacent pixels.
            const radius = Math.max(1, Math.round(scale));
            if (ink.subarray(Math.max(0, x - radius), x + radius + 1).some(Boolean))
                continue;
            let first = -1, second = -1;
            for (let y = Math.round(2 * scale); y < height; y++) {
                const i = (y * width + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
                const dot = color === 0
                    ? g >= 104 && g < 181 && g - r >= 19 && g - b >= 37
                    : b >= 108 && b < 215 && b - g >= 26 && r - g >= 14;
                if (!dot)
                    continue;
                if (first < 0)
                    first = y;
                else if (y - first >= 4 * scale) {
                    second = y;
                    break;
                }
            }
            if (second < 0 || second - first > 7.5 * scale || first > 7 * scale)
                continue;
            let authorEnd = x - radius;
            while (authorEnd > left && !ink[authorEnd])
                authorEnd--;
            let body = x + radius + 1;
            while (body < right && !ink[body])
                body++;
            if (x - authorEnd > 8 * scale || body - x > 11 * scale || body >= right)
                continue;
            const previous = candidates.at(-1);
            const start = Math.max(0, left - Math.ceil(4 * scale));
            if (previous && x - previous.separator <= 2 * scale && previous.left === start)
                continue;
            candidates.push({ left: start, separator: x, body: x + radius + 1, right: Math.min(width, right + 3), color: color + 1 });
        }
    }
    if (candidates.length === 1)
        return candidates[0];
}
// National blue megaphones have a pale full-width bar and navy strokes.
function blueBandLine(image, y) {
    const { data, width } = image;
    const thirds = [0, 0, 0];
    for (let x = 4; x < width; x += 8) {
        const k = 4 * (y * width + x), r = data[k], g = data[k + 1], b = data[k + 2];
        if (r >= 105 && g > r + 5 && b >= g + 3 && b - r >= 20 && b - r <= 95) {
            const third = Math.floor(3 * x / width);
            thirds[third] = thirds[third] + 1;
        }
    }
    return thirds.every(hits => hits >= width / 24 * .32);
}
function navyStroke(r, g, b) {
    return r < 115 && g > r + 22 && b > g + 20 && b - r >= 72;
}
// The input field can stay in place when a saved transcript is resized. Fit
// the actual text bands around the saved rectangle before slicing it into rows.
export function fitManualTranscript(image, savedTop, savedHeight, scale, tall = false) {
    const nominal = styles.mxdc.pitch * scale;
    const { data, width, height } = image;
    if (tall) {
        const pitch = Math.round(nominal);
        const starts = [];
        let start = -1;
        for (let y = 0; y <= height; y++) {
            let strokes = 0;
            for (let x = 0; y < height && x < Math.min(width, 150 * scale); x++) {
                const i = (y * width + x) * 4;
                if (coloredChatInk(data[i], data[i + 1], data[i + 2]))
                    strokes++;
            }
            if (strokes >= 3) {
                if (start < 0)
                    start = y;
                continue;
            }
            if (start >= 0 && y - start >= pitch * .8 && y - start < pitch)
                starts.push(start);
            start = -1;
        }
        const first = starts.find((row, i) => i > 0 && row - starts[i - 1] === pitch);
        if (first !== undefined) {
            const offset = first - 1 - savedTop;
            const top = savedTop + offset - Math.round(offset / pitch) * pitch;
            const rows = Math.round(savedHeight / pitch);
            if (top >= 0 && top + rows * pitch <= height)
                return { y: top, width, height: rows * pitch, rows };
        }
    }
    const end = Math.min(height, savedTop + savedHeight + Math.ceil(nominal / 4));
    const bands = [];
    let start = -1;
    for (let y = 0; y <= end; y++) {
        let ink = 0;
        if (y < end) {
            const tail = 4 * (y * width + Math.floor(width * .72));
            const banner = data[tail] > 145 && data[tail] > data[tail + 1] + 8 && data[tail] >= data[tail + 2] - 5;
            const blue = !banner && blueBandLine(image, y);
            for (let x = 3; x < Math.min(width / 2, 150 * scale); x++) {
                const k = 4 * (y * width + x);
                const [red, green, blueChannel] = [data[k], data[k + 1], data[k + 2]];
                if (blue ? navyStroke(red, green, blueChannel) : banner ? red < data[tail] - 55
                    : Math.min(red, green, blueChannel) > 165 || coloredChatInk(red, green, blueChannel))
                    ink++;
            }
        }
        if (ink >= 4) {
            if (start < 0)
                start = y;
            continue;
        }
        if (start >= 0 && y - start >= nominal * .43 && y - start < nominal)
            bands.push({ top: start, bottom: y });
        start = -1;
    }
    if (bands.length < 2)
        return null;
    // Use the median measured pitch so one interrupted band cannot move the grid.
    const distances = bands.slice(1).map((band, i) => band.top - bands[i].top)
        .filter(d => Math.abs(d - nominal) <= nominal * .2).sort((a, b) => a - b);
    if (!distances.length)
        return null;
    const pitch = distances[Math.floor(distances.length / 2)];
    const last = bands.at(-1);
    if (Math.abs(last.bottom - savedTop - savedHeight) > pitch * .62)
        return null;
    const aligned = bands.filter(b => Math.abs((last.top - b.top) / pitch - Math.round((last.top - b.top) / pitch)) * pitch <= 1.5);
    if (aligned.length < 2 || aligned.length < bands.length - 1)
        return null;
    const bottom = Math.round(last.top + (pitch + last.bottom - last.top) / 2);
    const rows = Math.max(Math.round(savedHeight / pitch), 1 + Math.round((last.top - aligned[0].top) / pitch));
    const top = bottom - rows * pitch;
    if (rows < 2 || rows > 32 || top < 0 || bottom > height || Math.abs(top - savedTop) > 1.6 * pitch)
        return null;
    // A scrollbar rim is a persistent blue-grey vertical edge. Text touching the
    // right end on just one line must not shorten the whole transcript.
    let right = width;
    for (let x = Math.max(2, width - Math.ceil(3 * pitch)); x < width - 1; x++) {
        let votes = 0;
        for (let y = top; y < bottom; y++) {
            const k = 4 * (y * width + x);
            if (data[k] > 145 && data[k + 2] >= data[k] - 6 && Math.abs(data[k + 2] - data[k]) < 60 &&
                data[k] - data[k - 4] > 40)
                votes++;
        }
        if (votes > (bottom - top) * .48) {
            right = x;
            break;
        }
    }
    return { y: top, width: right, height: bottom - top, rows };
}
// Measure the text run, ignoring a cursor separated from the words by empty columns.
export function chatTextExtent(row) {
    let left = -1, right = -1;
    for (let x = 0; x < row.width; x++) {
        let strokes = 0;
        for (let y = 1; y < row.height - 1; y++)
            strokes += row.ink[y * row.width + x];
        if (strokes < 2)
            continue;
        if (right >= 0 && x - right > 2 * row.height)
            break;
        if (left < 0)
            left = x;
        right = x;
    }
    return { left, right };
}
// The one-line HUD has a blue [+] to the right of the text on both servers.
const expandButton = {
    mxdc: [125, 110, 106, 107, 63, 83, 0, 179, 58, 28, 69, 184, 221, 210, 67, 115, 45, 209, 113, 78, 118, 89, 94, 96, 71],
    gcw: [23, 74, 70, 74, 21, 47, 34, 221, 35, 47, 67, 221, 221, 206, 68, 85, 77, 181, 85, 85, 70, 70, 70, 70, 69],
};
const disabledUp = [245, 163, 162, 155, 244, 150, 131, 179, 131, 159, 131, 184, 203, 186, 166, 133, 134, 136, 134, 153, 245, 135, 127, 110, 253];
const disabledDown = [255, 206, 206, 206, 250, 147, 147, 144, 144, 168, 137, 179, 199, 189, 163, 147, 140, 174, 128, 164, 244, 133, 129, 112, 245];
// Native-window scroll arrows retain a sharper rim than the recording templates.
const nativeUp = [111, 112, 129, 115, 115, 112, 142, 195, 128, 115, 127, 182, 141, 183, 118, 115, 114, 117, 103, 102, 235, 236, 237, 236, 235];
const nativeDown = [109, 110, 109, 110, 110, 122, 190, 137, 177, 109, 109, 122, 190, 122, 95, 109, 109, 109, 95, 95, 231, 231, 230, 230, 230];
const newMapleUp = [228, 91, 91, 93, 215, 83, 90, 144, 90, 88, 82, 151, 150, 136, 70, 96, 100, 82, 82, 68, 209, 91, 96, 81, 220];
const newMapleDown = [214, 86, 86, 94, 223, 85, 100, 85, 108, 99, 86, 154, 154, 159, 85, 85, 86, 141, 76, 84, 204, 82, 71, 73, 218];
const nativeExpand = [85, 85, 85, 85, 17, 34, 34, 221, 34, 34, 51, 221, 221, 221, 68, 68, 51, 221, 68, 85, 85, 85, 68, 85, 85];
const shortUp = [232, 189, 190, 185, 212, 93, 31, 105, 36, 90, 80, 139, 184, 130, 94, 64, 38, 23, 35, 96, 220, 21, 18, 26, 218];
const shortDown = [229, 234, 233, 239, 197, 91, 30, 33, 42, 103, 90, 150, 88, 161, 107, 69, 73, 173, 90, 101, 112, 36, 30, 40, 138];
const collapseButton = {
    mxdc: [115, 108, 108, 108, 64, 76, 39, 39, 41, 29, 89, 49, 52, 51, 55, 85, 190, 213, 212, 87, 109, 89, 105, 106, 80],
    gcw: [44, 106, 103, 100, 85, 52, 48, 39, 38, 45, 76, 67, 64, 54, 66, 115, 183, 214, 213, 81, 103, 96, 91, 99, 85],
};
// Scroll buttons sampled on the two reference recordings. Both buttons must match at one scale.
const styles = {
    mxdc: {
        up: [213, 139, 138, 136, 172, 203, 115, 147, 134, 110, 207, 149, 180, 173, 127, 201, 119, 113, 104, 95, 179, 203, 201, 197, 212],
        down: [207, 166, 166, 162, 194, 210, 134, 139, 141, 127, 209, 149, 189, 184, 116, 213, 114, 128, 116, 99, 209, 159, 151, 141, 188],
        step: 2, pitch: 12.4, bottomPad: 5, left: 657, right: 7, reference: 720
    },
    gcw: {
        up: [231, 83, 100, 91, 212, 83, 48, 122, 39, 103, 70, 152, 179, 154, 100, 72, 49, 35, 49, 90, 230, 52, 46, 32, 217],
        down: [221, 186, 185, 181, 215, 73, 49, 39, 62, 97, 75, 145, 169, 146, 93, 67, 40, 142, 29, 91, 202, 30, 20, 15, 195],
        step: 3.2, pitch: 22.8, bottomPad: 10, left: 778, right: 12, reference: 1080
    },
};
function errorAt(image, x, y, step, template, limit = 500) {
    if (x < 2 * step || y < 2 * step || x + 2 * step >= image.width || y + 2 * step >= image.height)
        return Infinity;
    let error = 0;
    const data = image.data;
    for (let j = -2; j <= 2; j++) {
        const base = Math.round(y + j * step) * image.width;
        for (let i = -2; i <= 2; i++) {
            error += Math.abs(data[(base + Math.round(x + i * step)) * 4] - template[(j + 2) * 5 + i + 2]);
        }
        if (error > limit)
            return Infinity;
    }
    return error / 25;
}
function expandError(image, id, x, y, scale) {
    if (id === 'gcw')
        return errorAt(image, x, y, styles.gcw.step * scale, expandButton.gcw);
    const pixel = (dx, dy) => 4 * (Math.round(y + dy * scale) * image.width + Math.round(x + dx * scale));
    if (x < 26 * scale || x + 21 * scale >= image.width || y < 9 * scale || y + 9 * scale >= image.height)
        return Infinity;
    const data = image.data;
    // Both scroll arrows flank a lighter divider. The message field extends left of [+].
    for (const dy of [-5, 5]) {
        const p = pixel(19, dy);
        if (data[p + 2] - data[p] < 15)
            return Infinity;
    }
    const left = pixel(-25, 9), right = pixel(-13, 9);
    if ([0, 1, 2].some(c => Math.abs(data[left + c] - data[right + c]) > 32))
        return Infinity;
    return Math.min(errorAt(image, x, y, styles.mxdc.step * scale, expandButton.mxdc, 650), errorAt(image, x, y, styles.mxdc.step * scale, nativeExpand));
}
export function chatControlHalf(box, id) {
    return Math.ceil((box.rows === 1 && id === 'mxdc' ? 28 : 8) * box.scale);
}
function compactBox(image, id, scale, nearX) {
    const bar = id === 'mxdc' ? 9 : 14;
    const minWidth = Math.round(180 * scale);
    const { width, height, data } = image;
    let best = null, score = id === 'mxdc' ? 26 : 22;
    for (let y = Math.ceil(bar * scale); y < height - bar * scale; y++) {
        for (let x = Math.max(minWidth, Math.floor((nearX ?? 0) - 64 * scale)); x < Math.min(width - 12 * scale, (nearX ?? width) + 64 * scale); x++) {
            const k = 4 * (y * width + x);
            if (data[k] < 175 || data[k + 2] - data[k] < 8)
                continue;
            const err = expandError(image, id, x, y, scale);
            if (err >= score)
                continue;
            // Follow the uniform inner edge of the message field to its left border.
            const edgeY = y + Math.round(bar * scale);
            const right = x - Math.ceil(10 * scale);
            const edge = (edgeY * width + right) * 4;
            let left = right, misses = 0;
            while (left > 0 && misses < 3) {
                const p = (edgeY * width + --left) * 4;
                const difference = Math.max(Math.abs(data[p] - data[edge]), Math.abs(data[p + 1] - data[edge + 1]), Math.abs(data[p + 2] - data[edge + 2]));
                misses = difference > 18 ? misses + 1 : 0;
            }
            left += left ? misses : 0;
            if (right - left < minWidth)
                continue;
            const rowHeight = Math.round(styles[id].pitch * scale);
            best = { x: left, y: y - Math.ceil(rowHeight / 2), width: right - left, height: rowHeight,
                rows: 1, top: y, bottom: y, arrowX: x, scale };
            score = err;
        }
    }
    return best;
}
function arrowError(image, id, x, y, step, up) {
    const active = errorAt(image, x, y, step, up ? styles[id].up : styles[id].down);
    return id === 'gcw' ? Math.min(active, errorAt(image, x, y, step, up ? disabledUp : disabledDown), errorAt(image, x, y, step, up ? shortUp : shortDown)) : Math.min(active, errorAt(image, x, y, step, up ? nativeUp : nativeDown));
}
// Native window chrome and H.264 produce different edge intensities. Require
// the two arrows, collapse control and the adjoining white input on one grid.
const gcwWindowUp = [199, 177, 177, 177, 232, 130, 34, 80, 35, 48, 130, 95, 176, 120, 32, 132, 83, 46, 75, 36, 220, 34, 17, 17, 203];
const gcwWindowDown = [174, 216, 216, 216, 211, 138, 34, 34, 34, 63, 138, 157, 103, 168, 62, 130, 52, 169, 64, 32, 159, 33, 35, 17, 94];
const gcwWindowToggle = [44, 72, 72, 72, 22, 41, 41, 41, 41, 41, 64, 59, 59, 58, 68, 77, 221, 221, 221, 85, 85, 81, 81, 81, 85];
function gcwWindowPanel(image, x, top, scale) {
    const step = styles.gcw.step * scale;
    if (errorAt(image, x, top, step, gcwWindowUp, 625) >= 25)
        return null;
    const limit = Math.min(image.height - 34 * scale, top + 18 * styles.gcw.pitch * scale);
    for (let b = top + Math.round(24 * scale); b < limit; b++) {
        if (errorAt(image, x, b, step, gcwWindowDown, 650) >= 26)
            continue;
        const toggleX = x - Math.round(24 * scale), toggleY = b + Math.round(33 * scale);
        if (errorAt(image, toggleX, toggleY, step, gcwWindowToggle, 625) >= 25)
            continue;
        const start = x - Math.round(48 * scale);
        let left = start;
        for (const offset of [-6, 0, 6]) {
            const scanY = toggleY + Math.round(offset * scale);
            if (scanY >= image.height)
                continue;
            let cx = start, dark = 0;
            for (; cx > 0; cx--) {
                const i = 4 * (scanY * image.width + cx);
                if (Math.min(image.data[i], image.data[i + 1], image.data[i + 2]) < 190) {
                    if (++dark >= Math.round(12 * scale))
                        break;
                }
                else {
                    dark = 0;
                    left = Math.min(left, cx - 1);
                }
            }
        }
        if (start - left < 150 * scale)
            continue;
        left = Math.max(0, left + 1 - Math.round(111 * scale));
        const y = top - Math.round(9 * scale), height = b + Math.round(10 * scale) - y;
        const rows = Math.round(height / (styles.gcw.pitch * scale));
        if (rows < 2 || rows > 18 || Math.abs(height - rows * styles.gcw.pitch * scale) > 4 * scale)
            continue;
        return { x: left, y, width: x - Math.round(12 * scale) - left, height, rows,
            scale, top, bottom: b, arrowX: x, gcwPanel: true };
    }
    return null;
}
export function findChatBox(image, id, searchScales, nearX) {
    const style = styles[id];
    const scales = searchScales ?? [...new Set([image.height / style.reference, 1, .75, .5, 1.25, 1.5, 2])];
    let best = null, score = 32;
    for (const scale of scales) {
        let shortPanel = null;
        let relaxedNative = null;
        const step = style.step * scale, pad = Math.ceil(2 * step) + 1;
        for (let y = pad; y < image.height - pad - style.pitch * scale; y++) {
            for (let x = Math.max(pad, nearX === undefined ? Math.round(style.left * scale * .8) : Math.floor(nearX - 64 * scale)); x < Math.min(image.width - pad, (nearX ?? image.width) + 64 * scale); x++) {
                const k = (y * image.width + x) * 4;
                const red = image.data[k], blueDelta = image.data[k + 2] - red;
                const active = blueDelta >= 8 && Math.abs(red - style.up[12]) <= 43;
                if (id === 'gcw' && active) {
                    const panel = gcwWindowPanel(image, x, y, scale);
                    if (panel)
                        return panel;
                }
                const native = id === 'mxdc' && (active || blueDelta >= 8 && Math.abs(red - nativeUp[12]) <= 43);
                if (active && id === 'mxdc' && errorAt(image, x, y, step, newMapleUp) < 12) {
                    const panel = nativePanel(image, x, y, scale, true);
                    if (panel)
                        return panel;
                }
                if (native) {
                    const nErr = errorAt(image, x, y, step, nativeUp);
                    if (nErr < 8) {
                        const panel = nativePanel(image, x, y, scale);
                        if (panel && panel.rows >= 5)
                            return panel;
                        if (panel)
                            shortPanel = panel;
                    }
                    else if (scale >= 1.2 && nErr < 16 && nErr < errorAt(image, x, y, step, style.up) && (!relaxedNative || nErr < relaxedNative.err)) {
                        relaxedNative = { x, y, err: nErr };
                    }
                }
                if (!active && !(id === 'gcw' && Math.abs(red - disabledUp[12]) < 16 && Math.abs(blueDelta) < 20))
                    continue;
                const up = arrowError(image, id, x, y, step, true);
                if (up >= score)
                    continue;
                for (let n = 2; n <= 18; n++) {
                    const ideal = y + (n * style.pitch - (id === 'gcw' ? 13 : 9)) * scale;
                    const tolerance = (id === 'gcw' && n <= 3 ? 7 : 2) * scale;
                    for (let b = Math.round(ideal - tolerance); b <= ideal + tolerance && b < image.height - pad; b++) {
                        let quality = up + arrowError(image, id, x, b, step, false);
                        let inputAnchor = false;
                        if (quality >= score && score > 26 && up < 12) {
                            const tx = Math.round(x - (id === 'mxdc' ? 19 : 25) * scale);
                            const ty = Math.round(b + (id === 'mxdc' ? 21 : 32) * scale);
                            const toggle = errorAt(image, tx, ty, step, collapseButton[id]);
                            inputAnchor = toggle < 16;
                            if (inputAnchor)
                                quality = 26 + (up + toggle) / 6;
                        }
                        if (quality >= score)
                            continue;
                        let left = Math.max(0, Math.round(x - style.left * scale));
                        // The blank input field ends at the channel selector on the left. It also moves with a resized box.
                        const inputY = Math.round(b + (id === 'mxdc' ? 18 : 29) * scale);
                        if (inputY < image.height) {
                            const start = Math.round(x - (id === 'mxdc' ? 35 : 48) * scale);
                            // Draft text interrupts the white field. Its upper/lower padding still reaches the selector.
                            let fieldLeft = start;
                            for (const offset of [0, -5, 6]) {
                                const scanY = inputY + Math.round(offset * scale);
                                if (scanY < 0 || scanY >= image.height)
                                    continue;
                                let cx = start;
                                while (cx > 0) {
                                    const k = 4 * (scanY * image.width + cx);
                                    if (Math.min(image.data[k], image.data[k + 1], image.data[k + 2]) <= 195)
                                        break;
                                    cx--;
                                }
                                fieldLeft = Math.min(fieldLeft, cx);
                            }
                            if (start - fieldLeft > 150 * scale)
                                left = Math.max(0, Math.round(fieldLeft + 1 - (id === 'mxdc' ? 75 : 111) * scale));
                            // On scaled classic clients the scrollbar thumb can also match the down-arrow template.
                            else if (!active || inputAnchor || id === 'mxdc' && scale >= 1.2)
                                continue;
                        }
                        const bottom = Math.round(b + style.bottomPad * scale);
                        const h = Math.round(n * style.pitch * scale);
                        if (bottom - h < 0 || bottom > image.height)
                            continue;
                        best = {
                            x: left, y: bottom - h, width: Math.round(x - style.right * scale) - left, height: h,
                            scale, rows: n, top: y, bottom: b, arrowX: x, inputAnchor
                        };
                        score = quality;
                    }
                }
            }
        }
        if (relaxedNative) {
            const fallbackPanel = nativePanel(image, relaxedNative.x, relaxedNative.y, scale, false, 16);
            if (fallbackPanel)
                return fallbackPanel;
        }
        if (best)
            break;
        if (shortPanel)
            return shortPanel;
        const compact = compactBox(image, id, scale, nearX);
        if (compact)
            return compact;
    }
    return best && fitChatLines(image, best, id);
}
// Resizing the native transcript moves the top arrow without scaling the font.
// Measure the pair first, then fit the horizontal message bands to the row grid.
function nativePanel(image, x, top, scale, newMaple = false, limit = 8) {
    const step = 2 * scale;
    const end = Math.min(image.height - Math.ceil(25 * scale), top + Math.ceil((newMaple ? 420 : 245) * scale));
    for (let bottom = top + Math.round(34 * scale); bottom < end; bottom++) {
        if (errorAt(image, x, bottom, step, newMaple ? newMapleDown : nativeDown) >= (newMaple ? 12 : limit))
            continue;
        const inputY = bottom + Math.round(21 * scale);
        let left = x - Math.round(36 * scale);
        const inputRight = left;
        // Scan the white padding above any draft to the channel selector.
        let darkRun = 0;
        for (let cx = left; cx >= 0; cx--) {
            const k = 4 * ((inputY - Math.round(5 * scale)) * image.width + cx);
            if (Math.min(image.data[k], image.data[k + 1], image.data[k + 2]) < 195) {
                // A cursor or a draft can cover part of the field.
                if (++darkRun > 28 * scale)
                    break;
            }
            else {
                darkRun = 0;
                left = cx - 1;
            }
        }
        if (inputRight - left < 150 * scale)
            continue;
        // At native resolution the selector can be wider than the scaled template.
        left = Math.max(0, left + 1 - Math.round((newMaple || scale === 1 || scale >= 1.2 ? 83 : 75) * scale));
        if (scale >= 1.2) {
            // A white rim separates the selector from the scenery, even when HUD scale is approximate.
            const scanY = inputY - Math.round(2 * scale);
            const inset = Math.round(5 * scale);
            const expected = left + inset, tolerance = Math.round(9 * scale);
            for (let x = Math.max(1, expected - tolerance); x <= Math.min(inputRight, expected + tolerance); x++) {
                const p = (scanY * image.width + x) * 4;
                if (Math.min(image.data[p - 4], image.data[p - 3], image.data[p - 2]) >= 195
                    && image.data[p + 2] - image.data[p] >= 24 && image.data[p] < 110) {
                    left = Math.max(0, x - inset);
                    break;
                }
            }
        }
        const width = x - Math.round(7 * scale) - left;
        if (newMaple) {
            const y = top - Math.round(4 * scale);
            const height = bottom + Math.round(9 * scale) - y;
            const pitch = 13 * (Math.abs(scale - 1) < .06 ? 1 : scale);
            const rows = Math.round(height / pitch);
            if (y >= 0 && rows >= 3 && rows <= 32 && Math.abs(height - rows * pitch) <= 3 * scale)
                return { x: left, y, width, height, rows, scale, top, bottom, arrowX: x, newMaple: true };
            continue;
        }
        const edges = [];
        for (let y = top + 1; y < bottom; y++) {
            let changed = 0, sampled = 0;
            for (let cx = left + Math.floor(width / 2); cx < left + width - 4; cx += 8) {
                const k = 4 * (y * image.width + cx), prev = k - 4 * image.width;
                if ([0, 1, 2].some(c => Math.abs(image.data[k + c] - image.data[prev + c]) > 32))
                    changed++;
                sampled++;
            }
            if (changed > sampled * .6)
                edges.push(y);
        }
        const upper = top - Math.round(4 * scale), lower = bottom + Math.round(4 * scale);
        const nominal = styles.mxdc.pitch * scale;
        let bestScore = Infinity, best = null;
        for (let rows = 3; rows <= 18; rows++) {
            for (let dy = -2; dy <= 2; dy++)
                for (let dh = -2; dh <= 2; dh++) {
                    const y = upper + dy, height = lower + dh - y, pitch = height / rows;
                    if (y < 0 || Math.abs(pitch - nominal) > nominal * .16)
                        continue;
                    let score = Math.abs(pitch - nominal) * .2 + (Math.abs(dy) + Math.abs(dh)) * .04;
                    for (const edge of edges) {
                        const distance = (edge - y) / pitch;
                        score += Math.min(3, Math.abs(distance - Math.round(distance)) * pitch);
                    }
                    if (score >= bestScore)
                        continue;
                    bestScore = score;
                    best = { x: left, y, width, height, rows, scale, top, bottom, arrowX: x };
                }
        }
        if (best) {
            // Two native arrows pin a five-line panel even before its first message.
            if (best.rows === 5)
                return fitChatLines(image, { ...best, y: upper, height: lower - upper }, 'mxdc');
            return edges.length >= 3 ? best : fitChatLines(image, best, 'mxdc');
        }
    }
    return null;
}
// Anchor a full panel to its visible ink. Empty slots keep the control-derived pitch.
function fitChatLines(image, box, id) {
    const nominal = box.height / box.rows;
    const runs = [];
    const first = Math.max(0, box.y - Math.round(nominal / 3));
    const last = Math.min(image.height, box.bottom + Math.round(nominal / 2));
    let run = -1;
    for (let y = first; y <= last; y++) {
        let ink = 0;
        const tail = 4 * (y * image.width + box.x + box.width - 6);
        const bg = image.data[tail];
        for (let x = box.x + 2; x < box.x + box.width - 8 && y < last; x += 2) {
            const k = 4 * (y * image.width + x);
            const r = image.data[k], g = image.data[k + 1], b = image.data[k + 2];
            if (id === 'mxdc' && bg > 140 && bg - image.data[tail + 1] > 8 ? r < bg - 48 : Math.min(r, g, b) > 165 || r > 165 && g > 145 && b < g * .68)
                ink++;
        }
        if (ink >= 3) {
            if (run < 0)
                run = y;
            continue;
        }
        if (run >= 0 && y - run >= nominal * .45 && y - run <= nominal * 1.04)
            runs.push({ start: run, end: y });
        run = -1;
    }
    if (runs.length !== box.rows)
        return box;
    const pitch = (runs.at(-1).start - runs[0].start) / (box.rows - 1);
    if (Math.abs(pitch - nominal) > nominal * .14 || runs.some((r, i) => Math.abs(r.start - runs[0].start - i * pitch) > 1.5))
        return box;
    const y = Math.round(runs[0].start - Math.max(1, (pitch - (runs[0].end - runs[0].start)) / 2));
    const height = Math.round(pitch * box.rows);
    return y >= 0 && y + height <= last + 1 ? { ...box, y, height } : box;
}
export function inputToggleVisible(image, id, scale) {
    return errorAt(image, Math.floor(image.width / 2), Math.floor(image.height / 2), styles[id].step * scale, collapseButton[id]) < 18;
}
/** The native channel badge has a pair of white horizontal rims, above and below its digits. */
function chatBadge(image, offsetY, height) {
    const { width, data } = image;
    const limit = Math.min(width - 1, 20 * height);
    const margin = Math.max(1, Math.round(height * .3));
    const startY = Math.max(0, offsetY - margin), endY = Math.min(image.height, offsetY + height + margin);
    const rims = [];
    for (let y = startY; y < endY; y++) {
        let start = 0;
        for (let x = 0; x <= limit; x++) {
            const k = (y * width + x) * 4;
            const red = data[k], green = data[k + 1], blue = data[k + 2];
            if (Math.min(red, green, blue) >= 236)
                continue;
            const span = x - start;
            if (span >= 1.6 * height && span <= 3.6 * height && start >= height) {
                for (const top of rims) {
                    const gap = y - top.y;
                    if (gap >= height * .55 && gap < height + margin &&
                        Math.abs((top.y + y) / 2 - (offsetY + height / 2)) <= height * .45 &&
                        Math.abs(top.x - start) <= 2 && Math.abs(top.width - span) <= 3 &&
                        channelSymbol(image, start, span, top.y, y))
                        return { left: start - 2, right: Math.min(width, x + 2), centerY: (top.y + y) / 2 };
                }
                rims.push({ x: start, width: span, y });
            }
            start = x + 1;
        }
    }
    // One rim can be clipped or lost to resampling. Check the ear at the
    // expected distance from the surviving rim before accepting its bounds.
    for (const rim of rims) {
        const gap = Math.round(rim.width * 11 / 32);
        const top = rim.y < offsetY + height / 2 ? rim.y : rim.y - gap;
        const bottom = top + gap;
        if (top < -margin - 1 || bottom > image.height + margin ||
            Math.abs((top + bottom) / 2 - (offsetY + height / 2)) > height * .3)
            continue;
        if (channelSymbol(image, rim.x, rim.width, Math.max(-1, top), Math.min(image.height, bottom)))
            return { left: rim.x - 2, right: Math.min(width, rim.x + rim.width + 2), centerY: (top + bottom) / 2 };
    }
    // Gold badges have a solid left margin and a silver ear. At reduced
    // resolution the top rim blends into the banner, but the sides survive.
    const middle = offsetY + Math.floor(height / 2);
    let run = 0;
    for (let x = height; x < limit; x++) {
        if (goldBadgeFace(image, x, middle)) {
            run++;
            continue;
        }
        if (run >= height * .55) {
            const left = x - run;
            for (let right = Math.min(limit, left + Math.ceil(2.85 * height)); right > left + 2.25 * height; right--) {
                if (!goldBadgeFace(image, right - 1, middle))
                    continue;
                const span = right - left;
                if (channelSymbol(image, left, span, Math.max(-1, middle - Math.round(.42 * height)), Math.min(image.height, middle + Math.round(.42 * height))))
                    return { left: left - 1, right: Math.min(width, right + 1), centerY: middle };
                break;
            }
        }
        run = 0;
    }
    return badgeFromEar(image, offsetY, height, limit);
}
// At fractional capture scales the white rim can disappear into the background.
// Its orange ear still sits at (26, 6) relative to the native rim's top left.
function badgeFromEar(image, top, height, limit) {
    let count = 0, sumX = 0, sumY = 0, start = 0;
    const inset = Math.floor(height * .12);
    for (let x = height; x <= limit; x++) {
        const before = count;
        for (let y = top + inset; y < top + height - inset; y++) {
            const k = (y * image.width + x) * 4;
            const r = image.data[k], g = image.data[k + 1], b = image.data[k + 2];
            if (r > 205 && g > 100 && r - g > 35 && g - b > 22) {
                sumX += x;
                sumY += y;
                count++;
            }
        }
        if (count > before) {
            if (!before)
                start = x;
            continue;
        }
        if (count >= height * height * .07 && x - start <= height * .72) {
            const scale = height / 13.5;
            const span = Math.round(32 * scale);
            const left = Math.round(sumX / count - 26 * scale);
            const rim = Math.round(sumY / count - 6 * scale);
            if (left >= 2 && left + span + 2 <= image.width &&
                channelSymbol(image, left, span, Math.max(-1, rim), Math.min(image.height, rim + Math.round(11 * scale)))) {
                return { left: left - 2, right: left + span + 2, centerY: rim + 5.5 * scale };
            }
        }
        count = 0;
        sumX = 0;
        sumY = 0;
    }
    return null;
}
function channelSymbol(image, left, span, top, bottom) {
    let ear = 0, outline = 0, silver = 0;
    for (let y = top + 1; y < bottom; y++) {
        for (let dx = Math.ceil(span * .67); dx < span; dx++) {
            const k = ((y * image.width) + left + dx) * 4;
            const r = image.data[k], g = image.data[k + 1], b = image.data[k + 2];
            if (r > 205 && g > 100 && r - g > 35 && g - b > 22)
                ear++;
            else if (r > 95 && r < 205 && r - g > 55 && Math.abs(g - b) < 32)
                outline++;
            else if (r >= 166 && r <= 240 && Math.max(r, g, b) - Math.min(r, g, b) <= 5)
                silver++;
        }
    }
    const area = span * (bottom - top);
    if (ear >= area * .023 && outline >= area * .012)
        return true;
    // Gold broadcasts tint the badge face and render the ear in silver.
    return silver >= area * .055 && goldBadgeFace(image, left + Math.round(span * .15), Math.floor((top + bottom) / 2));
}
function goldBadgeFace(image, x, y) {
    const face = 4 * (y * image.width + x);
    return image.data[face] > 220 && image.data[face + 1] > 190 &&
        image.data[face + 2] > 95 && image.data[face + 2] < 180;
}
export function chatViewport(strip, box, id, inputVisible = false) {
    const style = styles[id], x = Math.floor(strip.width / 2), top = Math.round(10 * box.scale);
    const bottom = top + box.bottom - box.top;
    const step = style.step * box.scale;
    if (box.rows === 1)
        return expandError(strip, id, x, top, box.scale) < (id === 'mxdc' ? 26 : 22) ? 'live' : 'missing';
    if (box.gcwPanel) {
        if (errorAt(strip, x, top, step, gcwWindowUp, 625) >= 25 || errorAt(strip, x, bottom, step, gcwWindowDown, 650) >= 26)
            return 'missing';
    }
    else if (box.newMaple) {
        if (errorAt(strip, x, top, step, newMapleUp) >= 14 || errorAt(strip, x, bottom, step, newMapleDown) >= 14)
            return 'missing';
    }
    else if (arrowError(strip, id, x, top, step, true) >= 23 || (!inputVisible && arrowError(strip, id, x, bottom, step, false) >= 23))
        return 'missing';
    // An inactive scrollbar means the entire transcript fits. Only a positive thumb
    // above the live end is evidence the player is browsing older messages.
    if (id === 'gcw' && errorAt(strip, x, bottom, step, disabledDown) < 18)
        return 'live';
    const end = Math.round(bottom - (box.newMaple ? 8 : id === 'mxdc' ? 12 : 18) * box.scale);
    let lastThumb = -1;
    for (let y = Math.ceil(top + 3 * step); y <= end + box.scale * 3; y++) {
        let blue = 0;
        for (const dx of [-1, 0, 1]) {
            const k = (y * strip.width + x + Math.round(dx * box.scale)) * 4;
            if (strip.data[k + 2] - strip.data[k] > (id === 'mxdc' ? 16 : 38))
                blue++;
        }
        if (blue >= 2)
            lastThumb = y;
    }
    return lastThumb >= 0 && lastThumb < end - 3 * box.scale ? 'history' : 'live';
}
export function readChatRows(image, rows, id, compact = false, previous, knownBadge) {
    const result = [];
    for (let r = 0; r < rows; r++) {
        const top = Math.round(r * image.height / rows), height = Math.round((r + 1) * image.height / rows) - top;
        if (previous && samePixelBand(image, previous.pixels, top, top + height)) {
            result.push(previous.rows[r]);
            continue;
        }
        const width = image.width, ink = new Uint8Array(width * height);
        let colored = 0;
        // Broadcasts have a coloured full-width band and dark glyphs. Transparent chat uses light glyphs.
        for (let x = 5; x < width; x += 8) {
            const k = ((top + Math.floor(height / 2)) * width + x) * 4;
            if (image.data[k] > 140 && image.data[k] - image.data[k + 2] > -5 && image.data[k] - image.data[k + 1] > 4)
                colored++;
        }
        const warmBanner = id === 'mxdc' && colored * 8 > width * .5;
        let navy = 0;
        const middle = top + Math.floor(height / 2);
        if (id === 'mxdc' && !warmBanner && blueBandLine(image, middle)) {
            for (let y = top + 1; y < top + height - 1 && navy < 12; y += 2) {
                for (let x = 1; x < width && navy < 12; x += 2) {
                    const k = 4 * (y * width + x);
                    if (navyStroke(image.data[k], image.data[k + 1], image.data[k + 2]))
                        navy++;
                }
            }
        }
        const blueInk = navy >= 12;
        // A crop can include a few pixels of the broadcasts above and below.
        const inset = Math.max(1, Math.floor(height / 4));
        const blueBand = blueInk && blueBandLine(image, top + inset) && blueBandLine(image, top + height - 1 - inset);
        const located = id === 'mxdc' && knownBadge === undefined ? chatBadge(image, top, height) : null;
        const speakerBadge = located ? { left: located.left, right: located.right } : knownBadge ?? undefined;
        const cropTop = located ? Math.max(0, Math.min(image.height - height, Math.round(located.centerY - height / 2))) : undefined;
        const banner = warmBanner || blueBand || !!speakerBadge;
        let count = 0, yellow = 0, pink = 0, first = width;
        for (let y = 1; y < height - 1; y++) {
            const background = image.data[((top + y) * width + width - 6) * 4];
            for (let x = 1; x < width - 1; x++) {
                const k = ((top + y) * width + x) * 4;
                const red = image.data[k], green = image.data[k + 1], blue = image.data[k + 2];
                const gold = red > 155 && green > 145 && blue < green * .68;
                const tail = ((top + y) * width + width - 6) * 4;
                const contrast = compact && Math.max(Math.abs(red - background), Math.abs(green - image.data[tail + 1]), Math.abs(blue - image.data[tail + 2])) > 40;
                const badgeText = speakerBadge && red > 165 && red - green > 35 && blue - green > 20;
                if (blueInk ? navyStroke(red, green, blue) : warmBanner ? red < Math.max(125, background - 45)
                    : badgeText || id === 'mxdc' && coloredChatInk(red, green, blue)
                        || (compact ? contrast : Math.min(red, green, blue) > 158 || gold)) {
                    ink[y * width + x] = 1;
                    count++;
                    first = Math.min(first, x);
                    if (gold)
                        yellow++;
                    if (red > 185 && red - green > 28 && Math.abs(green - blue) < 16)
                        pink++;
                }
            }
            // The tray rim (or the flat colour outside a hand-drawn box) is not a glyph.
            let streak = 0;
            for (let x = 1; x < width; x++) {
                if (ink[y * width + x]) {
                    streak++;
                    continue;
                }
                if (streak > Math.max(40, height * 3)) {
                    ink.fill(0, y * width + x - streak, y * width + x);
                    count -= streak;
                }
                streak = 0;
            }
        }
        result.push({ ink, width, height, count, banner, blueBand, speakerBadge, cropTop, unbandedBadge: !!speakerBadge && !blueBand && !warmBanner,
            yellow: yellow > count * .45, pink: !banner && pink > count * .22, start: first < width * .025 });
    }
    return result;
}
// Dice overlap, allowing a one-pixel baseline shift between slots.
export function sameChatRow(a, b) {
    if (a === b)
        return true;
    if (Math.abs(a.width - b.width) > 4 || (a.banner !== b.banner && !a.blueBand && !b.blueBand && !a.speakerBadge && !b.speakerBadge))
        return false;
    if (Math.max(a.count, b.count) < 12)
        return true;
    if (Math.min(a.count, b.count) < .58 * Math.max(a.count, b.count))
        return false;
    for (const dy of [0, -1, 1, -2, 2, -3, 3]) {
        let common = 0;
        for (let y = Math.max(0, -dy); y < Math.min(a.height, b.height - dy); y++)
            for (let x = 0; x < Math.min(a.width, b.width); x++)
                common += a.ink[y * a.width + x] & b.ink[(y + dy) * b.width + x];
        if (2 * common / (a.count + b.count) > .68)
            return true;
    }
    return false;
}
export function compactChatTextChanged(before, after, old, next) {
    const { width, height } = after;
    if (before.width !== width || before.height !== height || !old.start || !next.start)
        return false;
    const right = Math.max(chatTextExtent(old).right, chatTextExtent(next).right);
    if (right < height || right >= width / 2)
        return false;
    const limit = Math.max(12, Math.round(height * height * .06));
    let added = 0, removed = 0;
    // On the flat grey HUD, clear changes to both sets of strokes can distinguish
    // short messages whose shared nickname dominates the row match.
    for (let y = 1; y < height - 1; y++) {
        for (const image of [before, after]) {
            const k = 4 * (y * width + width - 6);
            const red = image.data[k], green = image.data[k + 1], blue = image.data[k + 2];
            if (red < 100 || red > 145 || Math.max(red, green, blue) - Math.min(red, green, blue) > 12)
                return false;
        }
        for (let x = 1; x <= right; x++) {
            const k = 4 * (y * width + x);
            const a = Math.min(before.data[k], before.data[k + 1], before.data[k + 2]);
            const b = Math.min(after.data[k], after.data[k + 1], after.data[k + 2]);
            if (a >= 195 && b < 155)
                removed++;
            if (b >= 195 && a < 155)
                added++;
        }
    }
    return added >= limit && removed >= limit;
}
export function chatScroll(previous, current, lastCompact) {
    if (previous.length !== current.length || Math.abs(previous[0].width - current[0].width) > 4) {
        // Old rows revealed above the last known line are history. Match the newest
        // common suffix, using ink coordinates because compact chat has different padding.
        const last = previous.at(-1);
        let best = -1, bestOverlap = 0;
        for (let i = current.length - 1; i >= 0; i--) {
            if (last.count < 12 || current[i].count < 12)
                continue;
            if (!sameVisibleText(last, current[i]))
                continue;
            let overlap = 1;
            while (overlap <= i && overlap < previous.length) {
                const old = previous[previous.length - 1 - overlap], seen = current[i - overlap];
                if (old.count < 12 || seen.count < 12 || !sameVisibleText(old, seen))
                    break;
                overlap++;
            }
            if (overlap > bestOverlap) {
                best = i;
                bestOverlap = overlap;
            }
            if (bestOverlap === Math.min(current.length, previous.length))
                break;
        }
        if (best >= 0)
            return current.length - best - 1;
        if (current.length === 1 && lastCompact && sameVisibleText(lastCompact, current[0]))
            return 0;
        if (current.length === 1)
            return current[0].count >= 12 ? 1 : 0;
        if (last.count < 12) {
            const newest = current.at(-1);
            return newest.count >= 12 && current.slice(0, -1).every(r => r.count < 12) ? 1 : 0;
        }
        return null;
    }
    if (current.length === 1) {
        const old = previous[0], next = current[0];
        if (!sameChatRow(old, next))
            return 1;
        // The unchanged sender can dominate the overlap when a long number is replaced by one digit.
        if (!next.banner && old.start && next.start &&
            Math.abs(chatTextExtent(old).right - chatTextExtent(next).right) > Math.max(6, next.height * .6))
            return 1;
        return 0;
    }
    for (let shift = 0; shift < current.length; shift++) {
        const overlap = current.slice(0, current.length - shift);
        const matched = overlap.map((row, i) => sameChatRow(previous[i + shift], row));
        if (matched.every(Boolean) || (shift > 0 && matched.length >= 3 && matched.filter(Boolean).length >= matched.length - 1))
            return shift;
    }
    if (previous.every(row => row.count < 12))
        return current.length;
    return null;
}
// A second source frame corroborates movement across a noisy transparent row.
export function corroboratedScroll(previous, pending, current, onward) {
    const n = previous.length;
    if (n < 3 || pending.length !== n || current.length !== n || onward < 0)
        return null;
    const candidates = [];
    for (let shift = 0; shift < n - onward; shift++) {
        let anchors = 0, matches = 0;
        for (let i = 0; i < n - shift; i++) {
            const old = previous[i + shift], seen = pending[i], next = current[i - onward];
            if (old.count < 12 || !next || seen.banner !== old.banner || next.banner !== old.banner)
                continue;
            if (!sameChatRow(seen, next))
                continue;
            if (sameChatRow(old, seen) || sameChatRow(old, next)) {
                anchors++;
                matches++;
            }
            else if (sameVisibleText(old, seen) && sameVisibleText(old, next))
                matches++;
        }
        if (anchors && matches >= 2 && matches >= n - shift - onward - 1)
            candidates.push(shift);
    }
    return candidates.length === 1 ? candidates[0] : null;
}
export function sameVisibleText(a, b) {
    // Background opacity changes when opening the HUD. Column profiles preserve
    // character spacing even when fewer pixels of each stroke survive thresholding.
    const profile = (row) => {
        const columns = new Uint16Array(row.width);
        let last = 0;
        for (let y = 1; y < row.height - 1; y++) {
            for (let x = 1; x < row.width - 1; x++) {
                if (row.ink[y * row.width + x] && ++columns[x] >= 2)
                    last = Math.max(last, x);
            }
        }
        return { columns, last };
    };
    const left = profile(a), right = profile(b);
    if (Math.min(left.last, right.last) < 4 || Math.abs(left.last - right.last) > 8)
        return false;
    for (let dx = -4; dx <= 4; dx++) {
        let dot = 0, normA = 0, normB = 0;
        for (let x = 0; x <= Math.max(left.last, right.last) + 4; x++) {
            const av = left.columns[x] ?? 0, bv = right.columns[x + dx] ?? 0;
            dot += av * bv;
            normA += av * av;
            normB += bv * bv;
        }
        if (dot > .83 * Math.sqrt(normA * normB))
            return true;
    }
    return false;
}
