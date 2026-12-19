// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { parseResource } from '../mxdc/parsers.js';
export { mesosFromReading as gcwMesosFromReading } from '../mesos.js';
export const GCW_MAP_NAME_MAX_LENGTH = 80;
// GCW renders a period after EXP. Its tiny comma may be read as a dot; only
// complete three-digit integer groups BEFORE an observed bracket can change.
// Never infer a bracket, join numbers, or alter the percentage's decimal point.
export function normalizeGcwExpText(text) {
    return text.replace(/^\s*EXP\s*[.．]\s*/i, 'EXP ')
        .replace(/^(EXP\s*)?([\dOoIl|]{1,3}(?:\.[\dOoIl|]{3})+)(?=\s*[[(])/i, (_all, label, integer) => (label ?? '') + integer.replaceAll('.', ','));
}
export function parseGcwJobName(text) {
    const value = text.normalize('NFKC').replace(/\s+/g, ' ').trim();
    return value.length >= 2 && value.length <= 48 && /^[A-Za-z][A-Za-z ()/'’.,-]*[A-Za-z)]$/.test(value)
        && !/^(?:LV|EXP|HP|MP|MESOS|MINI MAP)$/i.test(value) ? value : null;
}
export function parseGcwMapName(text) {
    if (/[\r\n]/.test(text.trim()))
        return null;
    // Only decomposable marks attached to ASCII Latin letters may disappear.
    // Invalid symbols and ambiguous suffix glyphs remain invalid, never guessed.
    const value = text.normalize('NFKC').normalize('NFD').replace(/([A-Za-z])[\u0300-\u036f]+/g, '$1').normalize('NFC')
        .replace(/\s+/g, ' ').trim()
        .replace(/\s+(i{1,3}|iv|v|vi{1,3}|ix|x)$/i, suffix => suffix.toUpperCase());
    return value.length >= 2 && value.length <= GCW_MAP_NAME_MAX_LENGTH && /^[A-Za-z][A-Za-z0-9 '’().,:/-]*$/.test(value)
        && !/^(?:MINI MAP|WORLD|HP|MP|EXP|MESOS)$/i.test(value) ? value : null;
}
/** Join every word on the selected map row, never the street above it. */
export function gcwMapFromReading(reading) {
    if (!reading.items?.length)
        return parseGcwMapName(reading.text);
    const items = reading.items.map(item => {
        const xs = item.polygon.map(p => p[0]), ys = item.polygon.map(p => p[1]);
        return { text: item.text, x: Math.min(...xs), y: Math.min(...ys), bottom: Math.max(...ys) };
    }).filter(item => Number.isFinite(item.x) && item.bottom > item.y).sort((a, b) => a.x - b.x);
    if (!items.length)
        return null;
    const height = Math.max(...items.map(i => i.bottom - i.y));
    if (Math.max(...items.map(i => i.bottom)) - Math.min(...items.map(i => i.bottom)) > height * .35)
        return null;
    return parseGcwMapName(items.map(i => i.text).join(' '));
}
/** GCW accepts grouped integers, but never repairs a malformed grouping by deletion. */
export function parseGcwResource(text) {
    const normalized = text.normalize('NFKC').trim();
    // A missing closing bracket may have become a trailing digit. Never accept
    // that digit as part of the maximum; recover from the source pixels instead.
    const labeled = normalized.match(/^(?:HP|MP)\s*\[\s*([^\[\]]+)\s*\]$/i);
    const value = labeled ? labeled[1].trim() : normalized;
    const match = value.match(/^([\dOoIl|]+|[\dOoIl|]{1,3}(?:,[\dOoIl|]{3})+)\s*\/\s*([\dOoIl|]+|[\dOoIl|]{1,3}(?:,[\dOoIl|]{3})+)$/);
    return match ? parseResource(`${match[1]}/${match[2]}`) : null;
}
