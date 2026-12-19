// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
export const chatTextLimit = 1024;
export function boundedChatText(text) {
    if (text.length <= chatTextLimit)
        return text;
    return text.slice(0, chatTextLimit).replace(/[\uD800-\uDBFF]$/, '');
}
const speakerSeparator = /[:：](?:[^\S\r\n]*[:：])*\s*/u;
function readSpeaker(text) {
    const separator = speakerSeparator.exec(text);
    if (!separator)
        return;
    const author = text.slice(0, separator.index).trim();
    const body = text.slice(separator.index + separator[0].length);
    if (!author || [...author].length > 24 || /[\r\n\u2028\u2029]/u.test(author) || !body)
        return;
    return { author, body, delimiter: separator[0] };
}
export function parseChat(text, preset, banner, pinkNotice = false, speakerBadge = false) {
    const body = text.replace(/^[\s\[【(]*\d{1,2}\s*[:：]\s*\d{2}\s*[\]】)]\s*/, '').trim();
    const notice = preset === 'gcw' ? /^\s*[[【(]?\s*(?:Notice|System)\s*[\]】):：]/i : /^\s*[[【(]?(?:系统公告|系统通知|公告)[\]】):：]/;
    const event = preset === 'gcw' ? /^\s*[[【(]?Event[\]】):：]/i : /^\s*[[【(]?(?:游戏事件|活动公告|活动)[\]】):：]/;
    const speaker = readSpeaker(body);
    if (speakerBadge && preset === 'mxdc')
        return speaker
            ? { type: 'megaphone', author: speaker.author, text: speaker.body } : { type: 'megaphone', text: body };
    if (notice.test(body))
        return { type: 'notice', text: body };
    if (event.test(body))
        return { type: 'event', text: body };
    if (banner || /^(?:\[Megaphone\]|【喇叭】)/i.test(body))
        return { type: 'megaphone', text: body };
    if (speaker)
        return { type: 'normal', author: speaker.author, text: speaker.body };
    if (preset === 'mxdc' && pinkNotice && /^[^:：]{1,24}和[^:：]{1,24}的婚[宴礼禮要]将在\s*\d{1,3}\s*频道大教堂[举舉単]行[。.!！]?$/u.test(body.replace(/\s+/g, '')))
        return { type: 'notice', text: body };
    if (preset === 'gcw' && body !== text.trim() && /^[^:：]{1,24}\s*[:：]\s*\S/.test(body))
        return { type: 'normal', text: body };
    return { type: 'unknown', text: body };
}
export function splitChatSpeaker(row, preferFullWidthColon = true) {
    if (row.author) {
        const colon = preferFullWidthColon && /[^\x00-\x7f]/.test(row.author + row.text) ? '：' : ':';
        const text = row.text.trimStart();
        const separator = speakerSeparator.exec(text);
        const body = separator?.index === 0 ? text.slice(separator[0].length) : row.text;
        return { speaker: `${row.author}${colon}`, body: body || row.text };
    }
    if (row.type === 'normal' || row.type === 'megaphone' || row.type === 'unknown') {
        const match = readSpeaker(row.text);
        if (match && (row.type !== 'unknown' || /[:：]\s*[:：]/u.test(match.delimiter))) {
            return { speaker: match.author + match.delimiter[0], body: match.body };
        }
    }
    return { body: row.text };
}
