// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { OcrEngine } from './ocr-engine.js';
export function compareTurns(a, b, now) {
    const urgentA = a.deadline - now <= 1000;
    const urgentB = b.deadline - now <= 1000;
    if (urgentA !== urgentB)
        return urgentA ? -1 : 1;
    if (urgentA && a.deadline !== b.deadline)
        return a.deadline - b.deadline;
    return Number(a.retry) - Number(b.retry) || a.at - b.at;
}
export class AuxiliaryOcr {
    owned = null;
    source = '';
    warming = null;
    retryAt = 0;
    draining = null;
    lastTurn = -Infinity;
    lastFinished = -Infinity;
    ready(models, source, onError) {
        const key = [source, models.detection.sha256, models.recognition.sha256].join('|');
        if (this.source !== key) {
            this.dispose();
            this.source = key;
            const eventEngine = new OcrEngine(models, undefined, undefined, null, error => {
                if (this.owned !== eventEngine)
                    return;
                this.retryAt = Date.now() + 30_000;
                onError?.('predict', error);
            });
            this.owned = eventEngine;
        }
        const engine = this.owned;
        if (engine.auxiliaryReady)
            return engine;
        if (!engine.busy && !this.warming && Date.now() >= this.retryAt) {
            this.warming = engine.warmup().catch(error => {
                if (this.owned !== engine)
                    return;
                this.retryAt = Date.now() + 30_000;
                onError?.('initialize', error);
            }).finally(() => { if (this.owned === engine)
                this.warming = null; });
        }
        return null;
    }
    dispose() {
        const engine = this.owned;
        this.owned = null;
        this.warming = null;
        this.draining = null;
        this.retryAt = 0;
        this.lastTurn = -Infinity;
        this.lastFinished = -Infinity;
        this.source = '';
        return engine?.dispose();
    }
    recent = [];
    offer(engine, readers, limited = false) {
        const now = Date.now();
        if (this.draining || !engine.auxiliaryReady || limited && now - this.lastFinished < 200)
            return;
        const ready = Object.entries(readers).flatMap(([name, reader]) => {
            const turn = reader?.nextOcr(now);
            return reader && turn ? [{ name, reader, turn }] : [];
        }).sort((a, b) => compareTurns(a.turn, b.turn, now));
        for (const { name, reader, turn } of ready) {
            if (limited && now - this.lastTurn < 1000 && (turn.retry || turn.deadline > now + 1000))
                continue;
            if (limited && turn.retry && turn.deadline > now + 1000)
                continue;
            const started = performance.now();
            // A large pickup batch cannot yield when another time-sensitive reader already has work due.
            const competingReader = name === 'pickup' && ready.some(entry => entry.name !== name);
            const work = reader.offer(engine, limited || competingReader);
            if (!work)
                continue;
            this.draining = engine;
            const submitted = reader.submittedTurn ?? turn;
            this.lastTurn = now;
            return work.finally(() => {
                if (this.draining !== engine)
                    return;
                this.draining = null;
                this.lastFinished = Date.now();
                this.recent.push({
                    reader: name, sourceAt: submitted.at, startedAt: now, retry: submitted.retry,
                    waitMs: Math.max(0, now - submitted.at), processingMs: Math.round(performance.now() - started),
                });
                if (this.recent.length > 128)
                    this.recent.shift();
            });
        }
    }
}
