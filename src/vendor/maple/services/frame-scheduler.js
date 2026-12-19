// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { performanceDiagnostics } from './performance-diagnostics.js';
export function frameStallTimeoutMs(captureIntervalMs, processingIntervalMs, minimum = 15_000) {
    return Math.max(1_000, minimum, captureIntervalMs * 3 + 2_000, processingIntervalMs * 3 + 2_000);
}
/** Timing only. VideoFrameSource owns freshness for every consumer. */
export class FrameScheduler {
    source;
    intervalMs;
    options;
    running = false;
    processing = false;
    watchdogTimerId = null;
    lastRunAt = -Infinity;
    startedAt = null;
    lastSuccessfulAt = null;
    lastAttemptedId = 0;
    processingTask = null;
    processingController = null;
    processor = null;
    reportedStall = null;
    unlisten = null;
    heartbeatWorker = null;
    refreshController = null;
    lastRefreshAt = -Infinity;
    visibilityHandler = () => this.updateHiddenHeartbeat();
    constructor(source, intervalMs = 250, options = {}) {
        this.source = source;
        this.intervalMs = intervalMs;
        this.options = options;
    }
    setInterval(intervalMs) { this.intervalMs = Math.max(16, intervalMs); }
    start(processFrame) {
        if (this.running)
            return;
        this.running = true;
        this.processor = processFrame;
        this.startedAt = this.now();
        this.lastRunAt = -Infinity;
        this.lastSuccessfulAt = null;
        this.reportedStall = null;
        this.unlisten = this.source.listen(() => this.pulse());
        this.scheduleWatchdog();
        document.addEventListener('visibilitychange', this.visibilityHandler);
        this.updateHiddenHeartbeat();
    }
    pulse(_force = false) {
        if (!this.running)
            return false;
        const now = this.now();
        const frame = this.source.read();
        this.refreshIdleSource(now);
        const processor = this.processor;
        if (!processor || this.processing || now - this.lastRunAt < this.intervalMs
            || !frame || frame.id <= this.lastAttemptedId) {
            this.reportStallIfNeeded(now);
            return false;
        }
        // Try a genuinely new frame even after the watchdog deadline.
        this.lastAttemptedId = frame.id;
        this.lastRunAt = now;
        this.processing = true;
        const controller = new AbortController();
        this.processingController = controller;
        const task = Promise.resolve().then(() => controller.signal.aborted ? false : processor(frame, controller.signal));
        this.processingTask = task;
        void task.then(successful => {
            if (!successful || controller.signal.aborted)
                return;
            this.lastSuccessfulAt = this.now();
            this.reportedStall = null;
        }, () => undefined).finally(() => {
            if (this.processingTask !== task)
                return;
            this.processingTask = null;
            this.processingController = null;
            this.processing = false;
            if (!controller.signal.aborted)
                this.reportStallIfNeeded(this.now());
        });
        return true;
    }
    health(at = this.now()) {
        const source = this.source.diagnostic();
        const timeout = this.stallTimeoutMs();
        const expired = (reference) => this.running && reference !== null && at - reference >= timeout;
        const stallReason = expired(source.lastSourceFrameAt ?? this.startedAt) ? 'source-no-progress'
            : expired(this.lastSuccessfulAt ?? this.startedAt) ? 'processing-no-progress' : null;
        return { running: this.running, processing: this.processing,
            stalled: stallReason !== null, stallReason, stallTimeoutMs: timeout,
            startedAt: this.startedAt, lastSuccessfulAt: this.lastSuccessfulAt, ...source };
    }
    stop() {
        this.running = false;
        this.processor = null;
        this.processingController?.abort();
        this.refreshController?.abort();
        this.refreshController = null;
        this.unlisten?.();
        this.unlisten = null;
        if (this.watchdogTimerId !== null)
            window.clearTimeout(this.watchdogTimerId);
        this.watchdogTimerId = null;
        document.removeEventListener('visibilitychange', this.visibilityHandler);
        this.stopHiddenHeartbeat();
    }
    async waitForIdle() { await this.processingTask; }
    refreshIdleSource(now) {
        const refresh = this.options.requestFrameRefresh;
        const interval = this.options.captureIntervalMs?.() ?? 1000;
        const reference = this.source.diagnostic().lastSourceFrameAt ?? this.startedAt;
        if (!refresh || this.refreshController || reference === null
            || now - reference < Math.max(1000, interval + 500)
            || now - this.lastRefreshAt < Math.max(1000, interval))
            return;
        const controller = new AbortController();
        this.refreshController = controller;
        this.lastRefreshAt = now;
        // A refresh request is not frame evidence; only the source can advance identity.
        void Promise.resolve().then(() => controller.signal.aborted ? undefined : refresh(controller.signal))
            .catch(() => undefined).finally(() => {
            if (this.refreshController === controller)
                this.refreshController = null;
        });
    }
    scheduleWatchdog() {
        if (!this.running || this.watchdogTimerId !== null)
            return;
        const delay = Math.max(100, Math.min(500, this.intervalMs / 2));
        const expectedAt = this.now() + delay;
        this.watchdogTimerId = window.setTimeout(() => {
            this.watchdogTimerId = null;
            performanceDiagnostics.schedulerDelay(expectedAt, this.now());
            this.pulse();
            this.scheduleWatchdog();
        }, delay);
    }
    reportStallIfNeeded(now) {
        let health = this.health(now);
        if (health.stallReason === 'source-no-progress') {
            // A task's completion may run before delayed video callbacks after a pause.
            const before = health;
            this.source.read();
            health = this.health(this.now());
            if (this.reportedStall !== health.stallReason || health.sourceFrameId !== before.sourceFrameId)
                performanceDiagnostics.samplingRecheck(before, health);
        }
        if (!health.stallReason) {
            this.reportedStall = null;
            return;
        }
        // A fresh frame can still be processing; that is not a capture failure.
        if (health.stallReason === 'processing-no-progress' && this.processing && now - this.lastRunAt < this.stallTimeoutMs()
            || this.reportedStall === health.stallReason)
            return;
        this.reportedStall = health.stallReason;
        this.options.onStalled?.(health);
    }
    updateHiddenHeartbeat() {
        if (!this.running || document.visibilityState !== 'hidden') {
            this.stopHiddenHeartbeat();
            return;
        }
        if (this.heartbeatWorker || typeof Worker === 'undefined' || typeof URL.createObjectURL !== 'function')
            return;
        try {
            const url = URL.createObjectURL(new Blob([
                'const timer=setInterval(()=>postMessage(0),1000);onmessage=()=>{clearInterval(timer);close()}',
            ], { type: 'text/javascript' }));
            const worker = new Worker(url);
            URL.revokeObjectURL(url);
            worker.onmessage = () => {
                if (this.running && document.visibilityState === 'hidden')
                    this.pulse();
            };
            this.heartbeatWorker = worker;
        }
        catch {
            this.heartbeatWorker = null;
        }
    }
    stopHiddenHeartbeat() {
        const worker = this.heartbeatWorker;
        this.heartbeatWorker = null;
        if (!worker)
            return;
        try {
            worker.postMessage('stop');
            worker.terminate();
        }
        catch {
            // Hidden-page scheduling is best effort.
        }
    }
    stallTimeoutMs() {
        return frameStallTimeoutMs(this.options.captureIntervalMs?.() ?? 0, this.intervalMs, this.options.stallTimeoutMs);
    }
    now() { return this.options.now?.() ?? Date.now(); }
}
