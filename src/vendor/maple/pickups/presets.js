// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { correctPickupSpelling } from './ocr-words.js';
export { correctPickupSpelling } from './ocr-words.js';
export const pickupLayouts = {
    mxdc: {
        width: .29, height: .28, bottomOffset: 1.35, hudSpansViewport: true, textRightMargin: [0, .35],
        mesos: /^(?:获取|获得)金币\s*\(\s*\+([\d,]+)\s*\)$/u,
        item: /^(?:(?:获取|获得)物品|获得\s*道具\s*(?:其\s*他|消\s*耗|装\s*备|设\s*置|特\s*殊)\s*栏)\s*\((.+)\)(?:\s*×\s*([\d,]+))?$/u,
    },
    artale: {
        width: .29, height: .28, bottomOffset: 1.35, hudSpansViewport: true, textRightMargin: [0, .35],
        mesos: /^(?:取得|獲得|得到|获取|获得)(?:了)?(?:楓幣|枫币|金幣|金币)\s*\(\s*\+([\d,]+)\s*\)$/u,
        item: /^(?:取得|獲得|得到|获取|获得)(?:了)?(?:道具|物品)\s*\((.+)\)(?:\s*×\s*([\d,]+))?$/u,
    },
    gcw: {
        width: .30, height: .35, bottomOffset: .55, hudSpansViewport: false, textRightMargin: [0, .38],
        mesos: /^You\s+have\s+gained\s+mesos\s*\(\s*\+([\d,]+)\s*\)$/iu,
        item: /^(.+?)\s*[x×]\s*([\d,]+)\s+earned\.?\s*(?:\((?:Etc|Equip|Use|Setup|Cash|Quest)\))?$/iu,
    },
    worlds: {
        width: .29, height: .33, bottomOffset: 1.25, hudSpansViewport: false, textRightMargin: [.48, 1.05],
        mesos: /^(?:獲得|取得)(?:了)?(?:楓幣|金幣)\s*\(\s*\+([\d,]+)\s*\)$/u,
        item: /^(?:獲得|取得)(?:了)?(?:其他|消耗|裝備|設置|特殊|現金)?(?:道具|物品)\s*\((.+)\)(?:\s*×\s*([\d,]+))?$/u,
    },
};
export function pickupLayout(id) {
    return Object.hasOwn(pickupLayouts, id) ? pickupLayouts[id] : undefined;
}
function positiveInteger(text) {
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/u.test(text))
        return null;
    const n = Number(text.replaceAll(',', ''));
    return Number.isSafeInteger(n) && n > 0 ? n : null;
}
/** Alternate single glyphs seen in national-client item lines. Keep the rest of the name intact. */
export function pickupGlyphAlternates(name) {
    const result = [];
    for (let i = 0; i < name.length; i++) {
        const alternate = name[i] === '磨' ? '蘑' : name[i] === '蘑' ? '磨' : '';
        if (alternate && !name.startsWith('蘑菇', i))
            result.push(name.slice(0, i) + alternate + name.slice(i + 1));
    }
    return result;
}
export function singleHanSubstitution(observed, canonical, minimum = 5) {
    if (observed.length < minimum || !/^\p{Script=Han}+$/u.test(observed) || !/^\p{Script=Han}+$/u.test(canonical))
        return false;
    const before = [...observed], after = [...canonical];
    return before.length === after.length && before.filter((ch, i) => ch !== after[i]).length === 1;
}
export function classicPickupText(text, categoryPrefix) {
    const compact = text.normalize('NFKC').replace(/\s+/gu, '');
    // A confirmed visual prefix already located the tab label. Tolerate a missing
    // opening bracket, OCR noise inside the tab name, or a lost leading glyph.
    return categoryPrefix
        ? compact.replace(/^(?:获)?得道.?(?:其他|消耗|装备|设置|特殊|箕他|其仙)[栏拦]?(?=[(【]|\p{Script=Han})/u, '获得物品')
        : compact;
}
export function normalizePickupName(name) {
    return name.normalize('NFC').replace(/[\u3000\uff01-\uff5e]/gu, character => character === '\u3000' ? ' ' : String.fromCharCode(character.charCodeAt(0) - 0xfee0)).replace(/\s+/gu, ' ').trim();
}
export function parsePickup(id, raw) {
    const layout = pickupLayouts[id];
    const text = normalizePickupName(raw);
    const coins = layout.mesos.exec(text);
    if (coins) {
        const amount = positiveInteger(coins[1]);
        return amount === null ? null : { kind: 'mesos', amount };
    }
    const item = layout.item.exec(text);
    if (!item)
        return null;
    let name = item[1].trim();
    let count = item[2];
    if (id !== 'gcw' && count === undefined) {
        const explicit = (id === 'mxdc' ? /^(.*?[^\d,\s])\s*([\d,]+)\s*个$/u.exec(name) : null)
            ?? /^(.*?)\s*[x×]\s*([\d,]+)$/iu.exec(name);
        if (explicit) {
            name = explicit[1].trim();
            count = explicit[2];
        }
    }
    name = correctPickupSpelling(name).replace(/(卷[轴軸])\s*(\d{1,3})(?:\s*%|\.{1,2})?$/u, '$1$2%');
    const truncated = /(?:\.{2,}|…+)$/u.test(name);
    const implicitSingle = id === 'mxdc' && !truncated && (!/[0-9×]$|[0-9][^\p{L}]*个?$/u.test(name) || /\p{Script=Han}\s*\d{1,3}%$/u.test(name));
    const quantity = count === undefined ? (implicitSingle ? 1 : null) : positiveInteger(count);
    // Snowy scenery can turn the first glyph into a colon or similar mark.
    if (id === 'mxdc' && /^[^\p{Script=Han}]/u.test(name))
        return null;
    if (!name || name.length > 160 || /[\p{Cc}\u202a-\u202e]/u.test(name) || count !== undefined && quantity === null)
        return null;
    if (id !== 'gcw' && !balancedItemName(name))
        return null;
    if (id === 'gcw') {
        const partialEllipsis = /(?:^|[^.])\.{1,2}$/u.test(name) || /\.\s+\.$/u.test(name);
        if (partialEllipsis || (name.match(/\[/gu)?.length ?? 0) !== (name.match(/\]/gu)?.length ?? 0))
            return null;
    }
    return { kind: 'item', name, quantity, truncated };
}
function balancedItemName(name) {
    let nesting = 0;
    for (const character of name) {
        if (character === '(')
            nesting++;
        if (character === ')' && --nesting < 0)
            return false;
    }
    return nesting === 0;
}
/** Fixed UI wording only. The caller must corroborate the captured value on another frame. */
export function reviewGcwPickup(text) {
    const line = normalizePickupName(text);
    const coins = /(?:^|\s)Y[oga]ur?\s*(?:have|hrave)[\s-]*i?gai(?:[nmr]|rn)ed\s*(?:m[eè]s[ou]s|rresos)\s*\(\s*\+([\d,]+)\s*\)$/iu.exec(line);
    if (coins) {
        const amount = positiveInteger(coins[1]);
        if (amount !== null)
            return { kind: 'mesos', amount };
    }
    return parsePickup('gcw', line.replace(/\(Efc\)$/iu, '(Etc)').replace(/(\d)\s*j?(?:eamed|earred|eatned|eamned|earned,|éarned)[.,]?\s*(\((?:Etc|Equip|Use|Setup|Cash|Quest)\))$/iu, '$1 earned. $2'));
}
/** The other frame must already have supplied this exact name and quantity. */
export function corroboratesGcwItem(raw, candidate) {
    if (candidate?.kind !== 'item' || candidate.quantity === null)
        return false;
    const text = normalizePickupName(raw);
    const end = candidate.name.length;
    if (correctPickupSpelling(text.slice(0, end)) !== candidate.name)
        return false;
    const tail = /^\s*[kx×]?\s*([\d,]+)\s+earned[.,]?\s*\((?:Etc|Equip|Use|Setup|Cash|Quest)\)$/iu.exec(text.slice(end));
    return Boolean(tail && positiveInteger(tail[1]) === candidate.quantity);
}
export function isPickupLike(text) {
    return /(?:mesos|\bearned\b|(?:楓幣|枫币|金幣|金币|道具|物品))/iu.test(text);
}
