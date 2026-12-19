// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { BuffGlyphReader } from './vision-glyphs.js';
import grayBank from './glyph-bank.json' with { type: 'json' };
import maskBank from './gcw-glyph-bank.json' with { type: 'json' };
import compressedBank from './gcw-compressed-glyph-bank.json' with { type: 'json' };
import additions from './shared-glyph-additions.json' with { type: 'json' };
import { glyphCore, glyphHoles } from './vision-glyph-shape.js';
const cache = new WeakMap();
const popcount = value => { value -= (value >>> 1) & 0x55555555; value = (value & 0x33333333) + ((value >>> 2) & 0x33333333); return (((value + (value >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };
const binaryShape = vector => {
    const words = new Uint32Array(Math.ceil(vector.length / 32));
    let energy = 0;
    for (let i = 0; i < vector.length; i++)
        if (vector[i] >= .5) {
            words[i >>> 5] |= 1 << (i & 31);
            energy++;
        }
    return { words, energy };
};
/** Decode each representation once. Source metadata never selects a font. */
export function sharedGlyphReader(cv) {
    const reader = new BuffGlyphReader(cv, { references: [] });
    if (!cache.has(cv)) {
        const gray = new BuffGlyphReader(cv, grayBank), references = [...gray.references];
        for (const bank of [maskBank, compressedBank, additions])
            for (const { digit, width, height, pixels } of bank.references) {
                const mask = cv.matFromArray(height, width, cv.CV_8UC1, pixels);
                try {
                    const box = { x: 0, y: 0, width, height }, core = glyphCore(mask, box), voids = glyphHoles(mask, core, true);
                    references.push({ digit, ratio: width / height, vector: reader.vector(mask, box), coreRatio: core.width / core.height, coreVector: reader.vector(mask, core), holes: voids.count, voidY: voids.centerY });
                }
                finally {
                    mask.delete();
                }
            }
        const seen = new Set();
        cache.set(cv, references.filter(ref => {
            const key = ref.digit + ':' + ref.ratio.toFixed(4) + ':' + Array.from(ref.vector, v => Math.round(v * 255)).join(',');
            if (seen.has(key))
                return false;
            seen.add(key);
            return true;
        }).map(ref => ({ ...ref, energy: (ref.coreVector ?? ref.vector).reduce((sum, v) => sum + v * v, 0), binary: binaryShape(ref.coreVector ?? ref.vector) })));
    }
    reader.references = cache.get(cv);
    reader.classifyAll = (mask, box) => {
        const core = glyphCore(mask, box), vector = reader.vector(mask, core), binary = binaryShape(vector), voids = glyphHoles(mask, core, true), holes = voids.count, scores = new Map(), binaryScores = new Map();
        const energy = vector.reduce((sum, v) => sum + v * v, 0);
        for (const ref of reader.references) {
            if (Math.abs(Math.log(core.width / core.height / (ref.coreRatio ?? ref.ratio))) > .45)
                continue;
            const reference = ref.coreVector ?? ref.vector;
            let dot = 0;
            for (let i = 0; i < vector.length; i++)
                dot += vector[i] * reference[i];
            const aspect = Math.abs(Math.log(core.width / core.height / (ref.coreRatio ?? ref.ratio)));
            const voidPosition = holes && ref.holes && ref.voidY !== undefined ? Math.abs(voids.centerY - ref.voidY) * .15 : 0;
            const penalty = Math.abs(holes - ref.holes) * .06 + aspect * .08 + voidPosition;
            const score = Math.max(0, 2 * dot / Math.max(1e-6, energy + ref.energy) - penalty);
            scores.set(ref.digit, Math.max(scores.get(ref.digit) ?? 0, score));
            let overlap = 0;
            for (let i = 0; i < binary.words.length; i++)
                overlap += popcount(binary.words[i] & ref.binary.words[i]);
            const binaryScore = Math.max(0, 2 * overlap / Math.max(1, binary.energy + ref.binary.energy) - penalty);
            binaryScores.set(ref.digit, Math.max(binaryScores.get(ref.digit) ?? 0, binaryScore));
        }
        return [[scores, 'shape-linear'], [binaryScores, 'shape-binary']].map(([values, method]) => {
            const ranked = [...values].sort((a, b) => b[1] - a[1]);
            return { digit: ranked[0]?.[0] ?? -1, score: ranked[0]?.[1] ?? 0, margin: (ranked[0]?.[1] ?? 0) - (ranked[1]?.[1] ?? 0), method };
        });
    };
    reader.classify = (mask, box) => reader.classifyAll(mask, box)[0];
    return reader;
}
