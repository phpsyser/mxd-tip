// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { BuffGlyphReader } from './vision-glyphs.js';
import bank from './gcw-glyph-bank.json' with { type: 'json' };
const warmMinimums = [105, 130, 155];
const noDigits = { candidate: -1, score: 0, margin: 0, value: null, usable: false, layout: 'central', reason: 'no-central-digits' };
export class CentralGlyphReader extends BuffGlyphReader {
    constructor(cv, extraBank = { references: [] }, fallback = null) {
        super(cv, { references: [] });
        this.fallback = fallback;
        for (const { digit, width, height, pixels } of [...bank.references, ...extraBank.references]) {
            const mask = cv.matFromArray(height, width, cv.CV_8UC1, pixels);
            this.references.push({ digit, ratio: width / height, vector: this.vector(mask, { x: 0, y: 0, width, height }) });
            mask.delete();
        }
    }
    classify(mask, box) {
        const original = super.classify(mask, box);
        if (!this.fallback || original.score >= .88 && original.margin >= .04)
            return original;
        const alternatives = this.fallback.classifyAll(mask, box);
        if (alternatives.length !== 2 || !alternatives.every(r => r.digit === alternatives[0].digit && r.score >= .88 && r.margin >= .04))
            return original;
        // Both representations must independently agree on the same intact glyph.
        return { digit: alternatives[0].digit, score: Math.min(...alternatives.map(r => r.score)), margin: Math.min(...alternatives.map(r => r.margin)), method: 'shared-agreement' };
    }
    read(rgb, artwork, warm = false) {
        if (!warm)
            return this.readMasks(rgb, artwork);
        const reads = warmMinimums.map(minimum => this.readMasks(rgb, artwork, minimum));
        const usable = reads.filter(read => read.usable).sort((a, b) => b.score - a.score);
        if (!usable.length) {
            const best = reads.filter(read => read.glyphs?.length).sort((a, b) => b.score - a.score)[0];
            return best ?? { ...noDigits, usable: undefined };
        }
        const best = usable[0];
        const conflict = reads.some(read => read.usable && read.candidate !== best.candidate);
        const partial = reads.some(read => !read.usable && read.complete === false &&
            read.glyphs.length > best.glyphs.length && read.glyphs.every(glyph => glyph.score >= .8));
        return conflict || partial ? { ...best, usable: false, value: null, reason: conflict ? 'glyph-mask-conflict' : 'glyph-incomplete' } : best;
    }
    readMasks(rgb, artwork, minimum) {
        const reads = [20, 35, 50].map(threshold => this.readCentral(rgb, artwork, threshold, undefined, minimum)).filter(Boolean);
        if (!reads.length)
            return { ...noDigits };
        const count = Math.max(...reads.map(r => r.glyphs.length));
        const variants = reads.filter(r => r.glyphs.length === count).sort((a, b) => Number(b.usable) - Number(a.usable) || b.score - a.score);
        const best = variants[0], conflict = variants.some(r => r.usable && best.usable && r.candidate !== best.candidate);
        // A partial leading or trailing component at any threshold vetoes shortening.
        const incomplete = reads.some(r => !r.complete);
        return { ...best, alternatives: reads, ...(conflict || incomplete ? { usable: false, value: null, reason: conflict ? 'glyph-mask-conflict' : 'glyph-incomplete' } : {}) };
    }
    inspectVisibility(rgb, artwork, warm = false) {
        const probes = [20, 35, 50].map(threshold => {
            const probe = {};
            this.readCentral(rgb, artwork, threshold, probe, warm ? warmMinimums[0] : undefined);
            return probe;
        });
        return probes.every(p => p.complete && p.fragments === 0) ? 'blank' : 'unknown';
    }
    readCentral(rgb, [, x, y, size], threshold, probe, minimum) {
        const cv = this.cv, left = Math.max(0, Math.floor(x + size * .08)), top = Math.max(0, Math.floor(y + size * .25));
        const right = Math.min(rgb.cols, Math.ceil(x + size * .9)), bottom = Math.min(rgb.rows, Math.ceil(y + size * .83));
        if (probe)
            probe.complete = Number.isFinite(x + y + size) && size >= 12 && left === Math.floor(x + size * .08)
                && top === Math.floor(y + size * .25) && right === Math.ceil(x + size * .9) && bottom === Math.ceil(y + size * .83);
        if (right <= left || bottom <= top)
            return null;
        const mask = cv.Mat.zeros(bottom - top, right - left, cv.CV_8UC1), bits = mask.data, pixels = rgb.data, stride = rgb.step[0];
        try {
            for (let yy = top; yy < bottom; yy++)
                for (let xx = left; xx < right; xx++) {
                    const i = yy * stride + xx * 3, r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
                    // A faint unclassifiable stroke still vetoes a blank. Recognition keeps
                    // its original threshold; only the negative-evidence probe is broader.
                    const low = Math.min(r, g), yellow = low - b, difference = Math.abs(r - g);
                    const matches = minimum === undefined ? low > (probe ? 45 : 90) && difference < 80
                        : low >= minimum && difference <= .22 * yellow;
                    if (matches && yellow > threshold)
                        bits[(yy - top) * mask.cols + xx - left] = 255;
                }
            const pieces = this.components(mask);
            if (probe) {
                probe.fragments = pieces.filter(b => b.area >= 2).length;
                return null;
            }
            const boxes = pieces.filter(b => b.height >= size * .2 && b.height <= size * .48 && b.width <= b.height).sort((a, b) => a.x - b.x);
            if (!boxes.length)
                return null;
            const first = boxes[0], last = boxes.at(-1);
            const aligned = boxes.every(b => Math.abs(b.y + b.height - first.y - first.height) <= Math.max(2, first.height * .18));
            const adjacent = boxes.every((b, i) => !i || b.x - boxes[i - 1].x - boxes[i - 1].width <= first.height * .5);
            const clipped = pieces.some(b => b.area >= 3 && b.height >= first.height * .25 &&
                (b.x <= 0 || b.x + b.width >= mask.cols || b.y <= 0 || b.y + b.height >= mask.rows || !boxes.includes(b)));
            const centered = Math.abs((first.x + last.x + last.width) / 2 + left - x - size / 2) <= size * (boxes.length === 1 ? .04 : .13);
            const complete = boxes.length <= 2 && aligned && adjacent && !clipped && centered;
            const glyphs = boxes.map(b => ({ ...this.classify(mask, b), box: [left + b.x, top + b.y, b.width, b.height] }));
            const score = Math.min(...glyphs.map(g => g.score)), margin = Math.min(...glyphs.map(g => g.margin));
            return { candidate: Number(glyphs.map(g => g.digit).join('')), score, margin, value: null,
                usable: complete && score >= .88 && margin >= .04, complete, glyphs, layout: 'central', source: 'glyph',
                digitBox: [left + first.x, top + first.y, last.x + last.width - first.x, first.height],
                reason: !complete ? 'glyph-incomplete' : score < .88 || margin < .04 ? 'weak-glyph' : 'glyph-evidence' };
        }
        finally {
            mask.delete();
        }
    }
}
