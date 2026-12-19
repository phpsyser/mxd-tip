// Published fj.need.run BUFF speech queue and voice ordering. Host supplies playback and Chinese copy.
import { observationFresh, reminderSettings, currentNotice, remainingUpperSeconds } from '../vision/maple-buff-rules.js';
const buffMessages = { 'zh-CN': { "nearingNotice": "{name}即将结束", "missingNotice": "{name}缺失" } };
const speechLocale = () => 'zh-CN';
export function usesCustomAudio(item) { return item?.customAudioEnabled ?? !!(item?.customAudioId || item?.missingCustomAudioId); }
export function customAudioField(kind) {
    return kind === 'missing' ? 'missingCustomAudioId' : 'customAudioId';
}
export function activeCustomAudioId(item, kind = 'nearing') {
    // An empty ID still requests local playback, so an unconfigured local mode never generates speech remotely.
    return usesCustomAudio(item) ? item?.[customAudioField(kind)] ?? '' : undefined;
}
export function voiceId(voice) { return `${voice.voiceURI}|${voice.lang}|${voice.name}`; }
export function chineseVoiceKind(voice) {
    const lang = voice.lang.toLowerCase().replaceAll('_', '-');
    if (/(^|-)hk(-|$)/.test(lang))
        return 'hongKong';
    if (/(^|-)mo(-|$)/.test(lang))
        return 'macau';
    if (/^yue(-|$)/.test(lang) || /\byue\b|cantonese|粤|粵|廣東話|广东话/i.test(voice.name))
        return 'cantonese';
    if (/(^|-)tw(-|$)/.test(lang))
        return 'taiwan';
    if (/^zh-(cn|sg|hans)(-|$)/.test(lang) || /^cmn(-|$)/.test(lang))
        return 'mandarin';
    return 'chinese';
}
export function matchingVoices(voices, language) {
    return voices.filter(voice => {
        const lang = voice.lang.toLowerCase().replaceAll('_', '-');
        if (language === 'zh-CN')
            return /^(zh|cmn|yue)(-|$)/.test(lang);
        return lang.split('-')[0] === language.split('-')[0];
    }).sort((a, b) => (language === 'zh-CN' ? Number(chineseVoiceKind(b) === 'mandarin') - Number(chineseVoiceKind(a) === 'mandarin') : 0) || Number(b.lang.toLowerCase().replaceAll('_', '-') === language.toLowerCase()) - Number(a.lang.toLowerCase().replaceAll('_', '-') === language.toLowerCase()) || Number(b.localService) - Number(a.localService) || voiceId(a).localeCompare(voiceId(b)));
}
export function noticeText(name, locale, kind = 'nearing') {
    return buffMessages[speechLocale(locale)][kind === 'missing' ? 'missingNotice' : 'nearingNotice'].replace('{name}', () => name.trim());
}
const noticeKey = (notice) => notice.taskKey ?? `${notice.id}:${notice.timerSource ? notice.timerSource + ":" : ""}${notice.cycle}:${notice.kind}`;
export class BuffSpeechQueue {
    current;
    failed;
    audit;
    now;
    playbackChanged;
    previewFailed;
    player;
    preparingChanged;
    eligibility;
    queue = new Map();
    terminal = new Set();
    task = null;
    speaking = null;
    previewToken = 0;
    constructor(current, failed, audit = () => { }, now = Date.now, playbackChanged = () => { }, previewFailed = failed, player, preparingChanged = () => { }, eligibility) {
        this.current = current;
        this.failed = failed;
        this.audit = audit;
        this.now = now;
        this.playbackChanged = playbackChanged;
        this.previewFailed = previewFailed;
        this.player = player;
        this.preparingChanged = preparingChanged;
        this.eligibility = eligibility;
    }
    log(type, key, reason, expiresAt = this.queue.get(key)?.expiresAt) { this.audit({ type, key, at: this.now(), reason, expiresAt }); }
    finish(key, type, reason) {
        const expiresAt = this.queue.get(key)?.expiresAt;
        this.queue.delete(key);
        this.terminal.add(key);
        if (this.terminal.size > 512)
            this.terminal.delete(this.terminal.values().next().value);
        this.log(type, key, reason, expiresAt);
    }
    schedule() {
        if (this.task)
            return;
        const task = this.task = new MessageChannel();
        task.port1.onmessage = () => {
            task.port1.close();
            task.port2.close();
            if (this.task !== task)
                return;
            this.task = null;
            this.flush();
        };
        task.port2.postMessage(null);
    }
    enqueue(notices) {
        let added = false;
        for (const notice of notices) {
            const key = noticeKey(notice);
            if (!notice.speech || this.terminal.has(key) || this.queue.has(key))
                continue;
            const observation = notice.kind === 'nearing' ? this.current().observations.find(item => item.id === notice.id) : undefined;
            const expiresAt = observation?.estimatedEndAt ?? (observation?.upperSeconds != null ? observation.capturedAt + observation.upperSeconds * 1000 : undefined);
            this.queue.set(key, { notice, status: 'pending', expiresAt });
            this.log('queued', key);
            added = true;
        }
        if (added)
            this.cancelPendingPreview();
        if (added)
            this.schedule();
    }
    reconcile() {
        this.player.checkPlayback();
        const state = this.current(), now = this.now();
        let resumed = false;
        for (const [key, entry] of this.queue) {
            if (this.eligibility) {
                const decision = this.eligibility(entry.notice);
                if (decision.state === 'cancel') {
                    this.cancelKey(key);
                    continue;
                }
                if (entry.status === 'speaking' && decision.state !== 'play') {
                    this.cancelKey(key);
                    continue;
                }
                if (entry.status === 'speaking')
                    continue;
                if (decision.name !== undefined)
                    entry.notice = { ...entry.notice, name: decision.name, order: decision.order ?? entry.notice.order };
                if (decision.state === 'pause') {
                    entry.status = 'paused';
                    continue;
                }
                if (entry.status === 'paused') {
                    entry.status = 'pending';
                    resumed = true;
                }
                continue;
            }
            if (entry.status === 'speaking')
                continue; // Finish the current sentence; revalidate the next item separately.
            const notice = entry.notice;
            const definition = state.definitions?.find(item => item.id === notice.id && item.enabled);
            const rule = definition ? reminderSettings(definition, state.preferences) : null;
            const observation = state.observations.find(item => item.id === notice.id);
            let cancel = '';
            if (state.definitions && (!definition || !rule?.speech))
                cancel = 'disabled';
            else if (rule && !rule[notice.kind])
                cancel = 'event-disabled';
            else if (notice.kind === 'missing') {
                if (!currentNotice(notice, state.raw ?? state.observations, now))
                    this.finish(key, 'cancelled', 'absence-unconfirmed');
                else if (definition)
                    entry.notice = { ...notice, name: definition.name, order: definition.order };
                continue;
            }
            else if (observation && (observation.cycle !== notice.cycle || observation.timerSource !== notice.timerSource) || !observation && notice.timerSource === 'manual')
                cancel = 'cycle-changed';
            if (observation && remainingUpperSeconds(observation, now) !== null) {
                entry.expiresAt = observation.estimatedEndAt ?? observation.capturedAt + observation.upperSeconds * 1000;
            }
            if (!cancel && entry.expiresAt !== undefined && now >= entry.expiresAt)
                cancel = 'expired';
            if (cancel) {
                this.finish(key, 'cancelled', cancel);
                continue;
            }
            if (definition && rule)
                entry.notice = { ...notice, name: definition.name, order: definition.order };
            const fresh = observation && observationFresh(observation, now);
            if (!fresh || observation.presence === 'unknown' || observation.presence === 'present' && (observation.seconds === null || remainingUpperSeconds(observation, now) === null)) {
                if (entry.status !== 'paused' && entry.status !== 'failed') {
                    entry.status = 'paused';
                    this.log('paused', key, 'evidence-unavailable');
                }
                continue;
            }
            if (observation.presence === 'missing')
                cancel = 'superseded-by-missing';
            if (cancel) {
                this.finish(key, 'cancelled', cancel);
                continue;
            }
            // The per-cycle event is already consumed. A small endpoint refinement or
            // threshold edit must not permanently discard an undelivered reminder.
            if (rule && (remainingUpperSeconds(observation, now) ?? Infinity) > rule.threshold) {
                if (entry.status !== 'paused' && entry.status !== 'failed') {
                    entry.status = 'paused';
                    this.log('paused', key, 'above-threshold');
                }
                continue;
            }
            if (entry.status === 'paused') {
                entry.status = 'pending';
                resumed = true;
                this.log('resumed', key);
            }
        }
        const job = this.speaking;
        if (job?.key && !job.started && this.queue.has(job.key) && job.configuration !== JSON.stringify([state.preferences.speech, state.locale])) {
            if (this.eligibility) {
                this.speaking = null;
                job.cancel();
                this.playbackChanged(false);
                this.schedule();
            }
            else
                this.finish(job.key, 'cancelled', 'settings-changed');
        }
        if (job?.key && !job.started && this.queue.get(job.key)?.status !== 'pending') {
            this.speaking = null;
            job.cancel();
            this.playbackChanged(false);
            this.schedule();
        }
        if (resumed && !this.speaking)
            this.schedule();
    }
    retryFailed() {
        for (const entry of this.queue.values())
            if (entry.status === 'failed')
                entry.status = 'paused';
        this.reconcile();
    }
    cancelKey(key) {
        const job = this.speaking;
        this.finish(key, 'cancelled', 'invalidated');
        if (job?.key === key) {
            this.speaking = null;
            job.cancel();
            this.playbackChanged(false);
            this.schedule();
        }
    }
    cancelItem(id, kind) {
        for (const [key, entry] of this.queue)
            if (entry.notice.id === id && (!kind || entry.notice.kind === kind))
                this.cancelKey(key);
    }
    cancelPreview() {
        this.previewToken++;
        this.preparingChanged(false);
        if (this.speaking?.preview) {
            const job = this.speaking;
            this.speaking = null;
            job.cancel();
            this.playbackChanged(false);
            this.schedule();
        }
    }
    stop() {
        this.previewToken++;
        this.preparingChanged(false);
        this.task?.port1.close();
        this.task?.port2.close();
        this.task = null;
        const wasSpeaking = this.speaking;
        this.speaking = null;
        this.playbackChanged(false);
        for (const key of this.queue.keys())
            this.log('cancelled', key, 'monitor-stopped');
        this.queue.clear();
        this.terminal.clear();
        wasSpeaking?.cancel();
    }
    cancelPendingPreview() {
        this.previewToken++;
        this.preparingChanged(false);
        if (this.speaking?.preview && !this.speaking.started) {
            const previous = this.speaking;
            this.speaking = null;
            previous.cancel();
            this.playbackChanged(false);
        }
    }
    async preview(name = 'BUFF', customAudioId, kind = 'nearing') {
        if (this.speaking || [...this.queue.values()].some(entry => entry.status === 'pending'))
            return;
        const token = ++this.previewToken, { locale } = this.current();
        if (token !== this.previewToken || this.speaking)
            return;
        this.say(noticeText(name, locale, kind), undefined, customAudioId);
    }
    flush() {
        this.reconcile();
        if (this.speaking)
            return;
        const { locale } = this.current();
        const entries = [...this.queue.entries()].filter(([, entry]) => entry.status === 'pending')
            .sort((a, b) => a[1].notice.order - b[1].notice.order);
        if (!entries.length)
            return;
        const [key, entry] = entries[0];
        const { name, kind, id } = entry.notice;
        this.say(noticeText(name, locale, kind), key, activeCustomAudioId(this.current().definitions?.find(item => item.id === id), kind));
    }
    say(text, key, customAudioId) {
        if (this.speaking)
            return;
        const failure = (reason) => {
            if (key) {
                const entry = this.queue.get(key);
                if (entry)
                    entry.status = 'failed';
                this.log('failed', key, reason);
            }
            if (key)
                this.failed(reason);
            else
                this.previewFailed(reason);
        };
        const { preferences, locale } = this.current();
        const configuration = JSON.stringify([preferences.speech, locale]);
        const job = { cancel: () => { }, preview: !key, started: false, key, configuration };
        this.speaking = job;
        this.playbackChanged(true);
        const done = (error) => {
            if (this.speaking !== job)
                return;
            this.speaking = null;
            this.preparingChanged(false);
            this.playbackChanged(false);
            if (error)
                failure(error);
            else if (key)
                this.finish(key, 'completed');
            // Native engines may still be busy until their end/error callback returns.
            this.schedule();
        };
        job.cancel = this.player.play({ text, locale, preferences: { ...preferences.speech }, preview: job.preview, customAudioId, key }, {
            preparing: value => { if (this.speaking === job && job.preview)
                this.preparingChanged(value); },
            valid: () => {
                this.reconcile();
                const current = this.current();
                if (this.speaking !== job || configuration !== JSON.stringify([current.preferences.speech, current.locale]))
                    return false;
                if (!key)
                    return true;
                const entry = this.queue.get(key);
                return entry?.status === 'pending' && noticeText(entry.notice.name, current.locale, entry.notice.kind) === text
                    && activeCustomAudioId(current.definitions?.find(item => item.id === entry.notice.id), entry.notice.kind) === customAudioId;
            },
            started: () => { job.started = true; if (key) {
                const entry = this.queue.get(key);
                if (entry)
                    entry.status = 'speaking';
                this.log('started', key);
            } },
            completed: () => done(), failed: done,
            cancelled: () => { if (this.speaking === job) {
                this.speaking = null;
                this.playbackChanged(false);
                this.schedule();
            } },
        });
    }
}
