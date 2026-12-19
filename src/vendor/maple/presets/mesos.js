// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
/** Only complete Chinese currency suffixes may touch digits. Never delete a damaged digit. */
function amountText(value) {
    const normalized = value.normalize('NFKC').trim();
    if (/[\r\n]/.test(normalized))
        return null;
    const tokens = normalized.replace(/([\dOoIl|,.])(金[币幣])(?=\s|$)/g, '$1 $2').match(/\S+/g) ?? [];
    const amount = [];
    let prefixLabel = false, suffixLabel = false;
    for (const token of tokens) {
        if (/^[\dOoIl|,.]+$/.test(token)) {
            if (suffixLabel)
                return null;
            amount.push(token);
        }
        else if (/^[\p{L}\p{M}]+:?$/u.test(token)) {
            if (amount.length)
                suffixLabel = true;
            else
                prefixLabel = true;
        }
        else
            return null;
    }
    return { text: amount.join(' '), prefixLabel, suffixLabel };
}
function amountDigits(text) {
    return text.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
}
function completeAmount(text) {
    const candidate = amountDigits(text).replace(/\s*([,.])\s*/g, '$1');
    if (!/^\d+$/.test(candidate)
        && !/^\d{1,3}(?:,\d{3})+$/.test(candidate)
        && !/^\d{1,3}(?:\.\d{3})+$/.test(candidate)
        && !/^\d{1,3}(?:\s+\d{3})+$/.test(candidate))
        return null;
    const value = Number(candidate.replace(/[,\.\s]/g, ''));
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
}
export function parseMesos(text) {
    const amount = amountText(text);
    return amount ? completeAmount(amount.text) : null;
}
/** Every numeric fragment must belong to one complete amount on the same row. */
export function mesosFromReading(reading) {
    if (!reading.items?.length)
        return parseMesos(reading.text);
    const fragments = [];
    for (const item of reading.items) {
        const amount = amountText(item.text);
        if (!amount)
            return null;
        const xs = item.polygon.map(p => p[0]), ys = item.polygon.map(p => p[1]);
        const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
        if (![left, right, top, bottom].every(Number.isFinite) || right <= left || bottom <= top)
            return null;
        fragments.push({ ...amount, currencyUnit: /^金[币幣]$/.test(item.text.trim()), left, right, top, bottom });
    }
    const boxes = fragments.filter(b => b.text).sort((a, b) => a.left - b.left);
    if (!boxes.length)
        return null;
    const first = boxes[0], last = boxes[boxes.length - 1];
    // A label between numeric pieces is an interrupted amount, not a separator.
    for (const label of fragments) {
        if (label.text || label.right <= first.left || label.left >= last.right)
            continue;
        // Detection padding can overlap the last digit and the adjacent currency unit.
        const height = Math.min(last.bottom - last.top, label.bottom - label.top);
        if (!label.currencyUnit || (label.left + label.right) / 2 <= last.right
            || last.right - label.left > height / 2 || Math.abs(label.bottom - last.bottom) > height / 4)
            return null;
    }
    const spaceGrouped = /^\d{1,3}$/.test(amountDigits(first.text))
        && boxes.slice(1).every(b => /^\d{3}$/.test(amountDigits(b.text)));
    for (let i = 1; i < boxes.length; i++) {
        const a = boxes[i - 1], b = boxes[i], ah = a.bottom - a.top, bh = b.bottom - b.top;
        if (a.suffixLabel || b.prefixLabel
            || Math.min(ah, bh) / Math.max(ah, bh) < .7 || Math.abs(a.bottom - b.bottom) > Math.max(ah, bh) * .25
            || b.left < a.right - Math.min(ah, bh) * .1 || b.left - a.right > Math.min(ah, bh) * .65)
            return null;
        // OCR can split at thousands separators, but cannot join arbitrary numbers.
        if (!/[,.]$/.test(a.text) && !/^[,.]/.test(b.text) && !spaceGrouped)
            return null;
    }
    return completeAmount(boxes.map(b => b.text).join(' '));
}
