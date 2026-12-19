// Generated from fj.need.run chat/monitor.ts by scripts/vendor-chat.mjs.
import { compareTurns } from '../vendor/maple/services/auxiliary-ocr.js';
import { createDrawingCanvas, getDrawingContext2d } from '../vendor/maple/core/drawing-canvas.js';
import { toPixelRect } from '../vendor/maple/core/geometry.js';
import { chatReadWindow, chatControlHalf, chatScroll, chatViewport, hudChatSearchRect, inputToggleVisible, manualChatRows, manualChatScale, readChatRows, sameChatRow } from '../vendor/maple/chat/vision.js';
import { boundedChatText, chatTextLimit, parseChat } from '../vendor/maple/chat/messages.js';
import { chatTextExtent, coloredChatInk, coloredChatSpeaker, compactChatTextChanged, corroboratedScroll, fitManualTranscript, sameVisibleText } from '../vendor/maple/chat/vision.js';
const maxAge = 10_000, maxBytes = 3 * 1024 * 1024;
const switchWindow = 500;
export class ChatMonitor {
    preset;
    video;
    publish;
    trace;
    stageChanged;
    overrides;
    feedbackSource;
    hints;
    validSize;
    hud;
    isEvicted;
    canvas = createDrawingCanvas(1, 1);
    ctx = getDrawingContext2d(this.canvas, { willReadFrequently: true });
    controls = createDrawingCanvas(1, 1);
    controlsCtx = getDrawingContext2d(this.controls, { willReadFrequently: true });
    channel = null;
    channelChanged = false;
    box = null;
    knownBoxes = new Map();
    lastBox;
    switchProbe;
    lostAt = 0;
    uncertainRows;
    previousPixels;
    previousRegion;
    sampledAt = 0;
    previousAt = 0;
    previous = null;
    lastCompact;
    visible = [];
    queue = [];
    flight = [];
    closed = false;
    lastSearch = -Infinity;
    scaleAttempt = 0;
    locator;
    locating = false;
    locationTimeout;
    workerUnavailable = false;
    lastRetainedAt = -Infinity;
    pressureUntil = 0;
    limitSearch(now) { this.pressureUntil = now + 2000; }
    historyFrames = 0;
    pendingPanel;
    early = [];
    lastSeen = 0;
    gapOpen = false;
    size = '';
    lastMessage;
    previousYellow = false;
    previousBanner = false;
    wide = false;
    timer;
    get feedback() { return typeof this.feedbackSource === 'function' ? this.feedbackSource() : this.feedbackSource; }
    session = crypto.randomUUID();
    sequence = 0;
    stats = { frames: 0, located: 0, compactFrames: 0, expandedFrames: 0, candidates: 0, saved: 0,
        firstLocatedAt: null,
        lastSampleIntervalMs: 0, longestSampleIntervalMs: 0,
        sourceSize: [0, 0], region: null, regionSource: null, rows: 0, readRows: 0, readRegion: null,
        batches: 0, readable: 0, unreadable: 0, gaps: 0, peak: 0, lastLatencyMs: 0, lastFailure: '', lastGapReason: '',
        modelReadyAt: null, firstWorkerAt: null, firstOcrResultAt: null,
        transitions: [], stage: 'waiting' };
    constructor(preset, video, publish, schedule, trace, stageChanged, overrides, feedbackSource, hints, validSize = () => true, hud, isEvicted) {
        this.preset = preset;
        this.video = video;
        this.publish = publish;
        this.trace = trace;
        this.stageChanged = stageChanged;
        this.overrides = overrides;
        this.feedbackSource = feedbackSource;
        this.hints = hints;
        this.validSize = validSize;
        this.hud = hud;
        this.isEvicted = isEvicted;
        const feedback = this.feedback;
        if (feedback)
            feedback.snapshot = () => feedback.log('sampling', Date.now(), { ...this.stats, failedWrites: feedback.writeFailures }, undefined, this.session + ':sampling');
        this.timer = setInterval(() => { this.expire(Date.now()); if (this.queue.length)
            schedule(); }, 125);
        // A stationary shared window may not present again until the first message.
        // Establish its baseline from the already drawable image.
        if (video.readyState >= 2 && video.videoWidth && video.videoHeight)
            this.sample(Date.now());
    }
    modelReady() {
        if (this.closed || this.stats.modelReadyAt !== null)
            return;
        this.stats.modelReadyAt = Date.now();
        this.feedback?.log('model-ready', this.stats.modelReadyAt, { waiting: this.queue.length });
    }
    jobTurn(job) {
        return { at: job.message.at, deadline: job.attempts ? (job.expiresFrom ?? job.message.at) + maxAge : job.message.at + 2000, retry: job.attempts > 0 };
    }
    readyJobs(now) {
        return this.queue.filter(job => !job.retryAfter || job.alternate || job.retryAfter <= now)
            .sort((a, b) => compareTurns(this.jobTurn(a), this.jobTurn(b), now));
    }
    nextOcr(now) {
        const job = !this.closed && !this.flight.length && this.readyJobs(now)[0];
        return job ? this.jobTurn(job) : null;
    }
    stage(stage, layoutChanged = false) {
        if (stage === this.stats.stage && !layoutChanged)
            return;
        this.feedback?.log('stage', Date.now(), { stage, failure: this.stats.lastFailure });
        this.stats.stage = stage;
        this.stageChanged?.(stage, stage !== 'locating' && this.stats.rows ? this.stats.rows === 1 ? 'compact' : 'expanded' : undefined);
    }
    rememberSearchFrame(at, w, h) {
        if (at - this.lastRetainedAt < 100)
            return;
        this.lastRetainedAt = at;
        const previous = this.early.at(-1);
        if (previous && previous.lastAt >= at)
            return;
        const hint = this.overrides?.chatExpanded ?? this.overrides?.chatCompact;
        const known = this.stats.region ?? (hint ? toPixelRect(hint, w, h) : null);
        const margin = Math.ceil(h * .06);
        const left = known ? Math.max(0, known.x - margin) : 0;
        const right = known ? Math.min(w, known.x + known.width + margin) : Math.ceil(w * .74);
        const top = known ? Math.max(0, Math.floor(known.y + known.height - h * .32)) : Math.floor(h * .64);
        const bottom = known ? Math.min(h, known.y + known.height + margin) : Math.ceil(h * .975);
        const rect = { x: left, y: top, width: right - left, height: bottom - top };
        const budget = 2 * 1024 * 1024;
        // Preserve one-pixel controls at common HD sizes. RGB565 trades colour
        // precision for spatial resolution when two native RGB copies would not fit.
        const pixelBytes = rect.width * rect.height * 6 > budget ? 2 : 3;
        const scale = Math.min(1, Math.sqrt(budget / (2 * pixelBytes * rect.width * rect.height)));
        const width = Math.max(1, Math.floor(rect.width * scale));
        const height = Math.max(1, Math.floor(rect.height * scale));
        const { data } = this.pixels(left, top, rect.width, rect.height, width, height);
        const rgb = pixelBytes === 2 ? new Uint16Array(width * height) : new Uint8Array(width * height * 3);
        let identical = previous?.width === width && previous.height === height
            && previous.rect.x === left && previous.rect.y === top && previous.rect.width === rect.width
            && previous.rect.height === rect.height && previous.rgb.length === rgb.length;
        for (let i = 0, j = 0; i < data.length; i += 4) {
            if (pixelBytes === 2) {
                rgb[j] = (data[i] >> 3) << 11 | (data[i + 1] >> 2) << 5 | data[i + 2] >> 3;
                if (identical && rgb[j] !== previous.rgb[j])
                    identical = false;
                j++;
            }
            else {
                rgb[j] = data[i];
                rgb[j + 1] = data[i + 1];
                rgb[j + 2] = data[i + 2];
                if (identical && (rgb[j] !== previous.rgb[j] || rgb[j + 1] !== previous.rgb[j + 1]
                    || rgb[j + 2] !== previous.rgb[j + 2]))
                    identical = false;
                j += 3;
            }
        }
        while (this.early.length && at - this.early[0].lastAt > 2000)
            this.early.shift();
        if (previous && this.early.length && identical) {
            previous.lastAt = at;
            return;
        }
        let used = this.early.reduce((sum, f) => sum + f.rgb.byteLength, 0);
        while (this.early.length && (used + rgb.byteLength > budget || this.early.length >= 16)) {
            const index = this.early.length > 1 ? 1 : 0;
            used -= this.early[index].rgb.byteLength;
            this.early.splice(index, 1);
        }
        this.early.push({ at, lastAt: at, rect, width, height, rgb });
    }
    replaySearchFrames(b, at, before = at) {
        const region = chatReadWindow(b, b.rows), rows = region.rows;
        const half = chatControlHalf(b, this.preset), pad = Math.round(10 * b.scale);
        const sw = 2 * half + 1, sh = b.bottom - b.top + 2 * pad + 1;
        for (const f of this.early) {
            const r = f.rect;
            if (f.lastAt <= this.lastSeen || at - f.lastAt > 2000 || Math.min(b.x, b.arrowX - half) < r.x || Math.min(region.y, b.top - pad) < r.y
                || Math.max(b.x + b.width, b.arrowX + half + 1) > r.x + r.width || Math.max(b.y + b.height, b.bottom + pad + 1) > r.y + r.height)
                continue;
            this.canvas.width = f.width;
            this.canvas.height = f.height;
            const restored = this.ctx.createImageData(f.width, f.height);
            const rgb = f.rgb;
            for (let i = 0, j = 0; i < restored.data.length; i += 4) {
                if (rgb instanceof Uint16Array) {
                    const value = rgb[j++];
                    const red = value >> 11, green = (value >> 5) & 63, blue = value & 31;
                    restored.data[i] = red << 3 | red >> 2;
                    restored.data[i + 1] = green << 2 | green >> 4;
                    restored.data[i + 2] = blue << 3 | blue >> 2;
                }
                else {
                    restored.data[i] = rgb[j++];
                    restored.data[i + 1] = rgb[j++];
                    restored.data[i + 2] = rgb[j++];
                }
                restored.data[i + 3] = 255;
            }
            this.ctx.putImageData(restored, 0, 0);
            const sx = f.width / r.width, sy = f.height / r.height;
            const crop = (x, y, w, h, dw, dh) => {
                this.controls.width = dw;
                this.controls.height = dh;
                this.controlsCtx.drawImage(this.canvas, (x - r.x) * sx, (y - r.y) * sy, w * sx, h * sy, 0, 0, dw, dh);
                return this.controlsCtx.getImageData(0, 0, dw, dh);
            };
            if (chatViewport(crop(b.arrowX - half, b.top - pad, sw, sh, sw, sh), b, this.preset) !== 'live')
                continue;
            const scale = b.scale >= 1.5 ? b.scale : 1;
            const pixels = crop(region.x, region.y, region.width, region.height, Math.max(1, Math.round(region.width / scale)), Math.max(rows, Math.round(region.height / scale)));
            for (const sourceAt of [f.at, f.lastAt]) {
                if (sourceAt > this.lastSeen && sourceAt < before && at - sourceAt <= 2000)
                    this.rows(pixels, rows, sourceAt, { rect: region, source: 'automatic', verified: true, newMaple: b.newMaple });
            }
        }
        if (before === at)
            this.early.length = 0;
        else
            this.early = this.early.filter(f => f.lastAt > before);
    }
    entry(at, status) {
        const order = ++this.sequence;
        return { id: this.session + '-' + order, preset: this.preset, at, order, status, type: 'unknown', text: '' };
    }
    gap(at, reason, after, afterRegion) {
        if (this.gapOpen)
            return;
        this.gapOpen = true;
        this.stats.gaps++;
        this.stats.lastGapReason = reason;
        const msg = this.entry(at, 'gap');
        const before = this.previousPixels;
        const imageExpected = Boolean(after && before && this.previousRegion?.verified && afterRegion?.verified);
        const id = this.feedback?.log('gap', at, { reason, imageExpected, beforeAt: this.previousAt,
            beforeRegion: this.previousRegion, afterRegion, region: afterRegion?.rect ?? this.stats.region }, msg.id);
        if (id && imageExpected)
            this.feedback.evidence(id, at, 3, [
                { role: 'before', at: this.previousAt, pixels: before }, { role: 'after', at, pixels: after }
            ]);
        this.publish(msg);
    }
    pixels(x, y, w, h, width = w, height = h, control = false) {
        const canvas = control ? this.controls : this.canvas;
        const context = control ? this.controlsCtx : this.ctx;
        if (canvas.width !== width)
            canvas.width = width;
        if (canvas.height !== height)
            canvas.height = height;
        context.drawImage(this.video.canvas, x, y, w, h, 0, 0, width, height);
        return context.getImageData(0, 0, width, height);
    }
    viewport(b) {
        const half = chatControlHalf(b, this.preset), pad = Math.round(10 * b.scale);
        const sw = 2 * half + 1, sh = b.bottom - b.top + 2 * pad + 1;
        const inputVisible = b.inputAnchor && inputToggleVisible(this.pixels(b.arrowX - Math.round((this.preset === 'mxdc' ? 19 : 25) * b.scale) - half, b.bottom + Math.round((this.preset === 'mxdc' ? 21 : 32) * b.scale) - half, sw, sw, sw, sw, true), this.preset, b.scale);
        return chatViewport(this.pixels(b.arrowX - half, b.top - pad, sw, sh, sw, sh, true), b, this.preset, inputVisible);
    }
    requestLocation(w, h, at) {
        if (this.locating || this.workerUnavailable || typeof Worker === 'undefined')
            return false;
        if (at - this.lastSearch < (at < this.pressureUntil ? 2000 : this.scaleAttempt < 3 ? 125 : 900))
            return true;
        const attempt = this.scaleAttempt++;
        this.lastSearch = at;
        const hints = typeof this.hints === 'function' ? this.hints() : this.hints;
        const preferred = this.overrides?.chatExpanded ?? this.overrides?.chatCompact ?? hints?.chatExpanded ?? hints?.chatCompact;
        const hud = this.hud?.();
        const scale = manualChatScale(this.preset, hud, w, h);
        const above = hudChatSearchRect(this.preset, hud, w, h);
        let area = { x: 0, y: Math.floor(h / 2), width: w, height: h - Math.floor(h / 2) };
        let nearX;
        if (attempt % 3 !== 2 && (this.lastBox || preferred)) {
            const previous = this.lastBox ?? toPixelRect(preferred, w, h);
            const x = Math.max(0, previous.x - Math.ceil(80 * scale));
            const y = Math.max(0, previous.y + previous.height - Math.ceil(430 * scale));
            area = { x, y, width: Math.min(w - x, previous.x + previous.width - x + Math.ceil(90 * scale)),
                height: Math.min(h - y, previous.y + previous.height - y + Math.ceil(90 * scale)) };
            if (this.lastBox)
                nearX = this.lastBox.arrowX - x;
        }
        else if (above && attempt % 3 !== 2)
            area = above;
        else if (attempt % 3 === 2)
            area = { x: 0, y: 0, width: w, height: h };
        if (this.preset === 'mxdc' && area.x > 0) {
            // The native transcript can extend left of the HUD or a previously clipped hint.
            if (nearX !== undefined)
                nearX += area.x;
            area = { ...area, x: 0, width: area.x + area.width };
        }
        const ratio = Math.min(1, Math.sqrt(1920 * 1080 / (area.width * area.height)));
        const nativeScale = h / 720;
        const scales = [...new Set([...(this.lastBox ? [this.lastBox.scale * ratio] : []),
                ...(this.preset === 'mxdc' && Math.abs(scale - nativeScale) < .15 ? [nativeScale * ratio] : []),
                ...(above ? [above.scale * ratio] : []), ...(this.preset === 'mxdc' ? [scale * ratio, nativeScale * ratio] : []), ratio, scale * ratio,
                ...(.5 < ratio ? [.75, 1.25, 1.5, .5, 2] : [1])])];
        try {
            const worker = this.locator ??= new Worker(new URL('../vendor/maple/chat/locate.worker.js', import.meta.url), { type: 'module' });
            const image = this.pixels(area.x, area.y, area.width, area.height, Math.round(area.width * ratio), Math.round(area.height * ratio));
            this.locating = true;
            worker.onmessage = ({ data: box }) => {
                if (this.locator !== worker)
                    return;
                clearTimeout(this.locationTimeout);
                this.locating = false;
                if (this.closed || this.box || !box || w !== this.video.videoWidth || h !== this.video.videoHeight || !this.validSize())
                    return;
                this.box = { ...box, scale: box.scale / ratio, x: area.x + Math.round(box.x / ratio), y: area.y + Math.round(box.y / ratio),
                    width: Math.round(box.width / ratio), height: Math.round(box.height / ratio), top: area.y + Math.round(box.top / ratio),
                    bottom: area.y + Math.round(box.bottom / ratio), arrowX: area.x + Math.round(box.arrowX / ratio) };
                this.pendingPanel = undefined;
                this.trace?.({ box: this.box });
                // A static shared window may have no further presentation callbacks.
                this.sample(this.sampledAt, true);
            };
            const failed = () => {
                if (this.locator !== worker)
                    return;
                clearTimeout(this.locationTimeout);
                worker.terminate();
                this.locator = undefined;
                this.locating = false;
                this.workerUnavailable = true;
            };
            worker.onerror = failed;
            this.locationTimeout = setTimeout(failed, 5000);
            worker.postMessage({ image, preset: this.preset, scales, nearX: nearX === undefined ? undefined : nearX * ratio }, [image.data.buffer]);
            return true;
        }
        catch {
            clearTimeout(this.locationTimeout);
            this.locator?.terminate();
            this.locator = undefined;
            this.locating = false;
            this.workerUnavailable = true;
            return false;
        }
    }
    sample(at, revisit = false) {
        if (this.closed || this.video.readyState < 2 || !this.validSize())
            return;
        if (!revisit)
            this.stats.frames++;
        if (this.sampledAt && at > this.sampledAt) {
            const interval = at - this.sampledAt;
            this.stats.lastSampleIntervalMs = interval;
            this.stats.longestSampleIntervalMs = Math.max(interval, this.stats.longestSampleIntervalMs);
            if (interval > 1000)
                this.feedback?.log('sample-interval', at, { interval, previousAt: this.sampledAt });
        }
        this.sampledAt = at;
        if (this.stats.frames % 80 === 1)
            this.feedback?.snapshot?.();
        const w = this.video.videoWidth, h = this.video.videoHeight;
        if (!w || !h)
            return;
        if (this.size !== w + 'x' + h) {
            this.size = w + 'x' + h;
            this.box = null;
            this.lastSearch = -Infinity;
            this.knownBoxes.clear();
            this.lastBox = undefined;
            this.switchProbe = undefined;
            this.lostAt = 0;
            this.stats.rows = 0;
            this.uncertainRows = undefined;
            this.previous = null;
            this.visible = [];
            this.lastCompact = undefined;
            this.stats.sourceSize = [w, h];
            this.stats.region = null;
            this.early.length = 0;
            this.channel = null;
            this.pendingPanel = undefined;
        }
        try {
            let viewport = this.box && this.viewport(this.box);
            if (this.box && viewport === 'missing') {
                this.lostAt ||= at;
                this.box = null;
                this.channel = null;
                viewport = null;
            }
            if (this.switchProbe && at - this.switchProbe.at > switchWindow)
                this.switchProbe = undefined;
            if (!this.box && this.switchProbe) {
                if (this.viewport(this.switchProbe.box) !== 'missing')
                    this.box = this.switchProbe.box;
                // The new controls may have disappeared before the next sample.
                else if (this.lastBox && this.viewport(this.lastBox) === 'live')
                    this.box = this.lastBox;
            }
            if (!this.box) {
                const known = this.lastBox && (this.viewport(this.lastBox) !== 'missing'
                    ? this.lastBox : this.knownBoxes.get(this.lastBox.rows !== 1));
                if (known && this.viewport(known) !== 'missing')
                    this.box = known;
                else {
                    const searching = this.locating || this.requestLocation(w, h, at);
                    if (this.manualFallback(w, h, at))
                        return;
                    this.stage('locating');
                    this.stats.lastFailure = 'layout-not-found';
                    if (searching)
                        this.rememberSearchFrame(at, w, h);
                    return;
                }
            }
            const b = this.box;
            viewport ??= this.viewport(b);
            if (viewport === 'missing') {
                this.box = null;
                this.channel = null;
                this.stage('locating');
                this.stats.lastFailure = 'layout-changed';
                this.rememberSearchFrame(at, w, h);
                return;
            }
            this.stats.firstLocatedAt ??= Date.now();
            if (this.lastBox && (this.lastBox.rows === 1) !== (b.rows === 1)) {
                const prior = this.switchProbe;
                if (!prior || prior.box.rows !== b.rows || prior.at >= at || Math.abs(prior.box.bottom - b.bottom) > 2 * b.scale) {
                    const r = chatReadWindow(b, b.rows);
                    this.switchProbe = { box: b, at, pixels: viewport === 'live' ? this.regionPixels(r, b.scale) : undefined };
                    this.lostAt ||= at;
                    this.box = null;
                    return;
                }
            }
            const probe = this.switchProbe;
            this.lastBox = b;
            this.switchProbe = undefined;
            if (viewport === 'history') {
                if (++this.historyFrames >= 2) {
                    this.stage('history');
                }
                return;
            }
            if (this.historyFrames >= 2) {
                this.previous = null;
                this.uncertainRows = undefined;
                this.channel = null;
                this.early.length = 0;
            }
            this.historyFrames = 0;
            if (probe?.pixels && probe.at > this.lastSeen && probe.at < at) {
                if (this.early.length)
                    this.replaySearchFrames(b, at, probe.at);
                const region = chatReadWindow(probe.box, probe.box.rows);
                this.rows(probe.pixels, region.rows, probe.at, { rect: region, source: 'automatic', verified: true, newMaple: probe.box.newMaple });
            }
            if (this.early.length)
                this.replaySearchFrames(b, at);
            this.knownBoxes.set(b.rows === 1, b);
            // Compare the selector outside the transcript and corroborate a repaint against the rows.
            if (b.rows > 1) {
                const label = this.pixels(b.x, b.y + b.height + Math.round((this.preset === 'gcw' ? 6 : 8) * b.scale), Math.round((this.preset === 'gcw' ? 104 : 70) * b.scale), Math.round(12 * b.scale), 36, 6, true);
                const channel = new Uint8Array(label.width * label.height);
                let changed = 0;
                for (let i = 0; i < channel.length; i++) {
                    channel[i] = label.data[i * 4] > 145 ? 1 : 0;
                    if (this.channel && channel[i] !== this.channel[i])
                        changed++;
                }
                this.channelChanged = changed > channel.length * .12;
                this.channel = channel;
            }
            // Normalize OCR work and retained bytes across different window scales.
            this.readRegion(b, b.rows, b.scale, at);
        }
        catch {
            this.box = null;
            this.stats.lastFailure = 'frame-read';
            this.stage('locating');
        }
    }
    regionPixels(r, scale) {
        const downsample = scale >= 1.5 ? scale : 1;
        return this.pixels(r.x, r.y, r.width, r.height, Math.max(1, Math.round(r.width / downsample)), Math.max(r.rows, Math.round(r.height / downsample)));
    }
    readRegion(rect, rows, scale, at, manualReason) {
        const read = chatReadWindow(rect, rows);
        this.stats.region = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
        this.stats.readRows = read.rows;
        this.stats.readRegion = read;
        this.stats.regionSource = manualReason ? 'manual' : 'automatic';
        const previousRows = this.stats.rows;
        const switched = previousRows && previousRows !== rows;
        this.stats.rows = rows;
        // Preserve native one-pixel strokes. Only very large capture surfaces need downsampling.
        const pixels = this.regionPixels(read, scale);
        const matched = this.rows(pixels, read.rows, at, { rect: read, source: this.stats.regionSource, manualReason, verified: manualReason !== 'repeated-text', newMaple: rect.newMaple });
        if (switched) {
            this.stats.transitions.push({ at, delayMs: this.lostAt ? at - this.lostAt : 0, rows, previousRows, readRows: read.rows, frameHeight: rect.height, matchedRows: matched, source: this.stats.regionSource });
            this.feedback?.log('layout-switch', at, { ...this.stats.transitions.at(-1), from: previousRows === 1 ? 'compact' : 'expanded', to: rows === 1 ? 'compact' : 'expanded' });
            if (this.stats.transitions.length > 32)
                this.stats.transitions.shift();
        }
        this.lostAt = 0;
        if (this.stats.stage !== 'ocrError' || this.queue.length)
            this.stage(this.queue.length || this.flight.length ? 'reading' : rows === 1 ? 'compact' : 'expanded', Boolean(switched));
    }
    manualFallback(w, h, at) {
        const compact = this.overrides?.chatCompact, expanded = this.overrides?.chatExpanded;
        if (!compact && !expanded)
            return false;
        const scale = manualChatScale(this.preset, this.hud?.(), w, h);
        // The compact HUD is a flat message band. The expanded input underneath its
        // transcript has a dark channel selector on the left and a white entry field.
        const scan = (rect, input) => {
            const p = toPixelRect(rect, w, h);
            const y = input ? p.y + p.height + Math.round((this.preset === 'mxdc' ? 16 : 24) * scale) : p.y + p.height * .5;
            if (y >= h)
                return false;
            const data = this.pixels(p.x, y, p.width, 1, 64, 1, true).data;
            const tail = data.subarray(60 * 4, 60 * 4 + 3);
            const white = tail.every(v => v >= 223);
            let similar = 0, darkLeft = 0;
            for (let i = 1; i < 63; i++) {
                if (tail.every((v, c) => Math.abs(data[4 * i + c] - v) <= 25))
                    similar++;
                if (i < 9 && data[4 * i] < 170)
                    darkLeft++;
            }
            return input ? white && similar >= 40 && darkLeft >= 3 : !white && tail.some(v => v > 22) && similar >= 29;
        };
        const showExpanded = expanded && scan(expanded, true);
        const showCompact = compact && scan(compact, false);
        // An input field can be wider than the transcript, leaving the scroll bar
        // and window chrome inside an old manual rectangle.
        if (expanded && this.preset === 'mxdc' && !showCompact) {
            const panel = toPixelRect(expanded, w, h);
            const total = manualChatRows(panel.height, h, this.preset, scale);
            const saved = chatReadWindow(panel, total);
            const pad = Math.ceil(20 * scale);
            const y = Math.max(0, saved.y - pad);
            const pixels = this.pixels(saved.x, y, saved.width, Math.min(h - y, saved.y - y + saved.height + pad));
            const fit = fitManualTranscript(pixels, saved.y - y, saved.height, scale, total > 18);
            if (fit && (showExpanded || fit.width < saved.width)) {
                const fullHeight = fit.rows === 8 && total > 8 ? Math.round(fit.height * total / 8) : fit.height;
                this.readRegion({ x: saved.x, y: y + fit.y + fit.height - fullHeight, width: fit.width, height: fullHeight,
                    newMaple: total > 18 ? true : undefined }, fullHeight === fit.height ? fit.rows : total, scale, at, 'measured-text');
                this.early.length = 0;
                return true;
            }
            // Keep the last confirmed rows across a transient obstruction. The
            // caller retains these search frames for replay when controls return.
            if (this.lostAt && at - this.lostAt < 200)
                return false;
        }
        if (expanded && !showExpanded && !showCompact) {
            // When the input field is covered too, require aligned text near the left
            // edge of multiple slots on two source frames before trusting this layout.
            const full = toPixelRect(expanded, w, h);
            const total = manualChatRows(full.height, h, this.preset, scale);
            const rect = chatReadWindow(full, total), count = rect.rows;
            const width = Math.round(rect.width / scale), height = Math.round(rect.height / scale);
            if (width < 32 || height < count || width * height > 250_000)
                return false;
            const pixels = this.pixels(rect.x, rect.y, rect.width, rect.height, width, height);
            const rows = readChatRows(pixels, count, this.preset);
            const plausible = (r) => r.start && r.count > 30 && r.count < .38 * r.width * r.height;
            const prior = this.pendingPanel;
            if (rows.filter(plausible).length < 2) {
                this.pendingPanel = undefined;
                return false;
            }
            this.pendingPanel = { at, pixels, rows };
            if (!prior || prior.at >= at || at - prior.at > 700 || prior.rows.length !== count)
                return false;
            const shift = chatScroll(prior.rows, rows);
            if (shift === null || !rows.some((r, i) => plausible(r) && prior.rows[i + shift] && sameChatRow(prior.rows[i + shift], r)))
                return false;
            if (prior.at > this.lastSeen)
                this.rows(prior.pixels, count, prior.at, { rect, source: 'manual', manualReason: 'repeated-text', verified: false });
            this.readRegion(full, total, scale, at, 'repeated-text');
            this.early.length = 0;
            return true;
        }
        this.pendingPanel = undefined;
        if (Boolean(showExpanded) === Boolean(showCompact))
            return false;
        const rect = toPixelRect(showExpanded ? expanded : compact, w, h);
        const count = showExpanded ? manualChatRows(rect.height, h, this.preset, scale) : 1;
        this.early.length = 0;
        this.readRegion(rect, count, scale, at, 'input-controls');
        return true;
    }
    rows(pixels, count, at, region) {
        this.stats.located++;
        if (count === 1)
            this.stats.compactFrames++;
        else
            this.stats.expandedFrames++;
        const rows = readChatRows(pixels, count, this.preset, count === 1, this.previousPixels && this.previous?.length === count ? { pixels: this.previousPixels, rows: this.previous } : undefined);
        let shift = this.previous && chatScroll(this.previous, rows, this.lastCompact);
        if (this.preset === 'mxdc' && shift === 0 && count === 1 && this.previous?.length === 1 &&
            rows[0] !== this.previous[0] && this.previousPixels &&
            region.verified && this.previousRegion?.verified && region.rect.x === this.previousRegion.rect.x &&
            region.rect.y === this.previousRegion.rect.y && !rows[0].banner && !this.previous[0].banner &&
            compactChatTextChanged(this.previousPixels, pixels, this.previous[0], rows[0]))
            shift = 1;
        if (this.channelChanged) {
            // Focusing the input can repaint the selector while the transcript scrolls normally.
            if (shift === null) {
                this.previous = null;
                this.uncertainRows = undefined;
                this.feedback?.log('channel-baseline', at, { rows: count });
            }
            this.channelChanged = false;
        }
        if (count === 1)
            this.lastCompact = rows[0];
        this.lastSeen = at;
        const pending = this.uncertainRows;
        const recovery = pending && at > pending.at && at - pending.at <= 2000 ? chatScroll(pending.rows, rows) : null;
        if (pending && this.previous && recovery !== null) {
            const aligned = shift != null && this.previous.length === count && pending.rows.length === count && shift >= recovery
                ? shift - recovery : corroboratedScroll(this.previous, pending.rows, rows, recovery);
            if (aligned !== null) {
                this.acceptRows(pending.pixels, pending.rows, pending.at, aligned, pending.region);
                shift = recovery;
            }
        }
        if (shift === null && this.previous) {
            if (!pending) {
                this.uncertainRows = { at, rows, pixels, region };
                this.feedback?.log('alignment-pending', at, { previousAt: this.previousAt, counts: rows.map(r => r.count), region: this.stats.region });
                return 0;
            }
            if (at - pending.at <= 2000 && (recovery === null || recovery === 0))
                return 0;
            this.gap(pending.at, 'unresolved-transition', pending.pixels, pending.region);
            if (recovery != null) {
                this.visible = new Array(pending.rows.length);
                this.previous = pending.rows;
                this.previousPixels = pending.pixels;
                this.previousRegion = pending.region;
                this.lastMessage = undefined;
                this.wide = false;
                shift = recovery;
            }
        }
        this.uncertainRows = undefined;
        return this.acceptRows(pixels, rows, at, shift ?? null, region);
    }
    acceptRows(pixels, rows, at, shift, region) {
        const count = rows.length;
        if (shift || shift === null)
            this.feedback?.log('alignment', at, { shift, previousAt: this.previousAt,
                overlap: shift === null ? 0 : count - shift, counts: rows.map(r => r.count), region: region.rect, source: region.source });
        if (shift === null) {
            this.trace?.({ counts: rows.map(r => r.count), previous: this.previous?.map(r => r.count) });
            this.visible = new Array(count);
            this.lastMessage = undefined;
            this.wide = false;
        }
        else {
            const sameLayout = this.previous?.length === count && Math.abs(this.previous[0].width - rows[0].width) <= 4;
            const retained = sameLayout ? this.visible.slice(shift) : new Array(count - shift);
            // On a layout switch only the matched suffix belongs to previously visible messages.
            if (!sameLayout && this.preset === 'mxdc' && this.previous) {
                for (let i = retained.length - 1, j = this.previous.length - 1; i >= 0 && j >= 0; i--, j--) {
                    if (!sameVisibleText(this.previous[j], rows[i]))
                        break;
                    retained[i] = this.visible[j];
                }
            }
            for (let i = 0; i < rows.length; i++) {
                const row = rows[i], old = retained[i];
                const start = row.cropTop ?? Math.round(i * pixels.height / count);
                const crop = () => new ImageData(pixels.data.slice(start * pixels.width * 4, (start + row.height) * pixels.width * 4), pixels.width, row.height);
                if (i < rows.length - shift) {
                    const newBadge = row.speakerBadge && !old?.speakerBadge && !old?.alternateBadge;
                    if (old && (row.blueBand && !old.banner || newBadge) &&
                        (!sameLayout || sameChatRow(this.previous[i + shift], row))) {
                        this.confirmBroadcast(old, row.speakerBadge, at);
                        if (newBadge && !old.readWithBadge) {
                            // Its coordinates belong to this frame, including after a layout switch.
                            old.alternate = crop();
                            old.alternateBadge = row.speakerBadge;
                            old.alternateAt = at;
                            old.compact = count === 1;
                            old.attempts = Math.max(1, old.attempts);
                            if (!this.queue.includes(old) && !this.flight.includes(old)) {
                                old.expiresFrom = at;
                                this.queue.push(old);
                            }
                        }
                    }
                    if (sameLayout && old && !old.alternate && at > old.message.at && (!old.verifiedRegion || region.verified)
                        && (this.queue.includes(old) || this.flight.includes(old))) {
                        old.alternate = crop();
                        old.alternateAt = at;
                        old.alternateBadge = row.speakerBadge ?? null;
                    }
                    continue;
                }
                if (row.count < 12) {
                    retained.push(undefined);
                    continue;
                }
                const msg = this.entry(at, 'reading');
                const job = {
                    message: msg, anchor: { value: msg }, image: crop(), banner: row.banner, compact: count === 1, previous: this.lastMessage,
                    verifiedRegion: region.verified, pink: row.pink, speakerBadge: row.speakerBadge, newMaple: region.newMaple,
                    expiresFrom: this.stats.firstWorkerAt === null ? null : at,
                    wraps: count > 1 && this.previous?.length === count && this.wide && !row.banner && !this.previousBanner
                        && (this.preset === 'gcw' || !row.start) && this.previousYellow === row.yellow, attempts: 0
                };
                this.lastMessage = job.anchor;
                this.previousYellow = row.yellow;
                this.previousBanner = row.banner;
                this.wide = chatTextExtent(row).right > row.width * .9;
                const rect = region.rect;
                this.feedback?.log('candidate', at, { slot: i, rows: count, region: rect, source: region.source, banner: row.banner,
                    rowBounds: [rect.y + Math.round(i * rect.height / count), rect.y + Math.round((i + 1) * rect.height / count)],
                    manualReason: region.manualReason,
                    waitingFor: this.stats.modelReadyAt === null ? 'model' : 'worker' }, msg.id);
                this.queue.push(job);
                retained.push(job);
                this.publish({ ...msg });
                this.stats.candidates++;
                this.gapOpen = false;
            }
            this.visible = retained;
        }
        this.previous = rows;
        this.previousPixels = pixels;
        this.previousRegion = region;
        this.previousAt = at;
        this.expire(at);
        this.stats.peak = Math.max(this.stats.peak, this.queue.length);
        return shift === null ? 0 : Math.min(count - shift, count);
    }
    expire(at) {
        const jobBytes = (job) => job.image.data.byteLength + (job.alternate?.data.byteLength ?? 0);
        let bytes = this.queue.reduce((sum, job) => sum + jobBytes(job), 0);
        for (const job of this.queue.slice()) {
            const overBudget = bytes > maxBytes;
            if (!overBudget && (job.expiresFrom === null || at - job.expiresFrom <= maxAge))
                continue;
            this.queue.splice(this.queue.indexOf(job), 1);
            bytes -= jobBytes(job);
            const reason = overBudget ? 'queue-byte-limit' : 'queue-expired';
            this.stats.lastFailure = reason;
            this.finishUnread(job, reason);
            this.gap(job.message.at, reason);
        }
    }
    finishUnread(job, reason) {
        if (job.message.status === 'read')
            return;
        this.feedback?.log('unreadable', Date.now(), { reason }, job.message.id);
        this.stats.unreadable++;
        job.message.status = 'unreadable';
        this.publish({ ...job.message });
    }
    offer(engine, shortTurn = false) {
        if (this.closed || this.flight.length || !engine.auxiliaryReady || !this.queue.length)
            return;
        const now = Date.now();
        this.flight = this.readyJobs(now).slice(0, shortTurn ? 1 : 4).sort((a, b) => a.message.order - b.message.order);
        if (!this.flight.length)
            return;
        for (const job of this.flight)
            this.queue.splice(this.queue.indexOf(job), 1);
        this.modelReady();
        if (this.stats.firstWorkerAt === null) {
            this.stats.firstWorkerAt = now;
            this.feedback?.log('first-worker', now, { queued: this.flight.length + this.queue.length });
        }
        for (const job of this.flight)
            job.expiresFrom ??= now;
        return this.read(this.flight, engine).finally(() => {
            for (const job of this.flight) {
                const slot = this.visible.indexOf(job);
                const awaitingBadge = this.preset === 'mxdc' && job.message.status === 'read' && !job.readWithBadge && job.anchor.value === job.message;
                if (slot >= 0 && !awaitingBadge && !this.queue.includes(job))
                    this.visible[slot] = undefined;
            }
            this.flight = [];
            if (!this.closed && this.stats.stage === 'reading' && !this.queue.length)
                this.stage(this.stats.rows === 1 ? 'compact' : 'expanded');
        });
    }
    confirmBroadcast(job, badge, at) {
        job.banner = true;
        job.pink = false;
        job.wraps = false;
        const message = job.message;
        if (message.status === 'read' && message.type !== 'megaphone' &&
            (badge || message.type === 'normal' || message.type === 'unknown')) {
            message.type = 'megaphone';
            this.publish({ ...message });
            this.feedback?.log('classification', at, { type: 'megaphone', reason: badge ? 'channel-badge' : 'blue-band' }, message.id);
        }
    }
    prepareRow(job) {
        let source = job.attempts && job.alternate ? job.alternate : job.image;
        let speaker = this.preset === 'mxdc' && !job.banner && coloredChatSpeaker(source);
        if (!speaker && !job.banner && this.preset === 'mxdc' && source !== job.image) {
            speaker = coloredChatSpeaker(job.image);
            if (speaker)
                source = job.image;
        }
        const row = readChatRows(source, 1, this.preset, job.compact, undefined, source === job.image ? job.speakerBadge ?? null : job.alternateBadge)[0];
        if (source === job.alternate)
            job.alternateBadge = row.speakerBadge ?? null;
        if (row.speakerBadge || row.blueBand && !job.banner)
            this.confirmBroadcast(job, row.speakerBadge, job.alternateAt ?? job.message.at);
        const span = chatTextExtent(row);
        const field = (input, left, right) => {
            const width = (right - left) * 3, height = source.height * 3;
            const canvas = createDrawingCanvas(width + 28, height + 20);
            const ctx = getDrawingContext2d(canvas);
            ctx.fillStyle = 'white';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(input, left, 0, right - left, source.height, 12, 10, width, height);
            return canvas;
        };
        if (speaker && !row.banner) {
            const original = createDrawingCanvas(source.width, source.height);
            getDrawingContext2d(original).putImageData(source, 0, 0);
            const authorPixels = new ImageData(new Uint8ClampedArray(speaker.separator * source.height * 4), speaker.separator, source.height);
            for (let y = 0; y < source.height; y++)
                for (let x = speaker.left; x < speaker.separator; x++) {
                    const p = 4 * (y * source.width + x), out = 4 * (y * speaker.separator + x);
                    const color = coloredChatInk(source.data[p], source.data[p + 1], source.data[p + 2]) === speaker.color ? 15 : 255;
                    authorPixels.data.fill(color, out, out + 3);
                    authorPixels.data[out + 3] = 255;
                }
            const author = createDrawingCanvas(authorPixels.width, authorPixels.height);
            getDrawingContext2d(author).putImageData(authorPixels, 0, 0);
            return { canvas: field(author, speaker.left, speaker.separator), bodyCanvas: field(original, speaker.body, speaker.right),
                source, span, scale: 3, maskedBadge: false };
        }
        let end = 0, firstY = row.height, lastY = 0;
        for (let i = 0; i < row.ink.length; i++)
            if (row.ink[i]) {
                end = Math.max(end, i % row.width);
                firstY = Math.min(firstY, Math.floor(i / row.width));
                lastY = Math.max(lastY, Math.floor(i / row.width));
            }
        const width = Math.min(source.width, end + 4);
        const badge = row.speakerBadge;
        if (job.newMaple && badge && badge.left > 0 && badge.right < end) {
            const original = createDrawingCanvas(source.width, source.height);
            getDrawingContext2d(original).putImageData(source, 0, 0);
            return { canvas: field(original, 0, badge.left), bodyCanvas: field(original, badge.right, width),
                source, span, scale: 3, maskedBadge: true };
        }
        const scale = source.height < 18 && (row.unbandedBadge || !job.banner || job.attempts) ? 3 : 2;
        const top = job.pink ? 0 : Math.max(0, Math.min(lastY, firstY) - 1);
        const height = job.pink ? source.height : Math.min(source.height - top, lastY - top + 2);
        // Leave a word boundary where the badge separated the sender from the body.
        const gap = Math.ceil(source.height * .75);
        const bodyX = badge ? 6 + (Math.min(width, badge.left) + gap) * scale : undefined;
        const contentWidth = badge ? Math.min(width, badge.left) + gap + Math.max(0, width - badge.right) : width;
        const c = createDrawingCanvas(contentWidth * scale + 12, height * scale + 12);
        const ctx = getDrawingContext2d(c);
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, c.width, c.height);
        const local = createDrawingCanvas(source.width, source.height);
        const lctx = getDrawingContext2d(local);
        if (row.unbandedBadge || !job.banner || job.attempts) {
            const clean = lctx.createImageData(source.width, source.height);
            for (let i = 0; i < row.ink.length; i++) {
                let color = row.ink[i] ? 15 : 255;
                if (job.pink) {
                    // Pink system text has full red strokes even where green and blue blend into the scenery.
                    color = 255 - Math.min(255, Math.max(0, (source.data[i * 4] - 100) * 1.7));
                }
                else if (job.attempts && !job.compact && !job.banner) {
                    const k = i * 4;
                    const light = Math.min(source.data[k], source.data[k + 1], source.data[k + 2]);
                    const background = (Math.floor(i / source.width) * source.width + source.width - 6) * 4;
                    const floor = Math.min(175, Math.min(source.data[background], source.data[background + 1], source.data[background + 2]) + 25);
                    color = Math.max(0, Math.min(255, 255 * (238 - light) / (238 - floor)));
                }
                clean.data.fill(color, i * 4, i * 4 + 3);
                clean.data[i * 4 + 3] = 255;
            }
            lctx.putImageData(clean, 0, 0);
        }
        else
            lctx.putImageData(source, 0, 0);
        if (badge) {
            const prefix = Math.min(width, badge.left);
            if (prefix > 0)
                ctx.drawImage(local, 0, top, prefix, height, 6, 6, prefix * scale, height * scale);
            if (badge.right < width)
                ctx.drawImage(local, badge.right, top, width - badge.right, height, bodyX, 6, (width - badge.right) * scale, height * scale);
        }
        else
            ctx.drawImage(local, 0, top, width, height, 6, 6, width * scale, height * scale);
        return { canvas: c, source, span, scale, maskedBadge: !!badge, bodyX };
    }
    async read(batch, engine) {
        try {
            const rows = batch.map(job => this.prepareRow(job));
            const canvases = [];
            const slots = rows.map(row => {
                const author = canvases.push(row.canvas) - 1;
                return { author, body: row.bodyCanvas ? canvases.push(row.bodyCanvas) - 1 : -1 };
            });
            const pitch = Math.max(...canvases.map(canvas => canvas.height)) + 12;
            const hasSplit = slots.some(slot => slot.body >= 0);
            const c = createDrawingCanvas(Math.max(...canvases.map(canvas => canvas.width)) + (hasSplit ? 4 : 0), pitch * canvases.length);
            const ctx = getDrawingContext2d(c);
            ctx.fillStyle = 'white';
            ctx.fillRect(0, 0, c.width, c.height);
            canvases.forEach((canvas, i) => ctx.drawImage(canvas, 0, i * pitch));
            this.stats.batches++;
            // A tall batch of short fields must preserve the resolution of a single digit.
            const detectorSide = hasSplit ? Math.max(c.width, c.height) : c.width;
            const reading = await engine.recognizeAuxiliary(ctx.getImageData(0, 0, c.width, c.height), { textRecScoreThresh: .22,
                textDetLimitType: 'max', textDetLimitSideLen: Math.min(1280, detectorSide) });
            if (this.closed)
                return;
            if (this.stats.firstOcrResultAt === null) {
                this.stats.firstOcrResultAt = Date.now();
                this.feedback?.log('first-ocr-result', this.stats.firstOcrResultAt, { items: reading?.items.length ?? 0 });
            }
            const itemsAt = (slot) => reading?.items.filter(item => {
                const y = item.polygon.reduce((sum, p) => sum + p[1], 0) / item.polygon.length;
                return Math.floor(y / pitch) === slot;
            }).sort((a, b) => (a.polygon[0]?.[0] ?? 0) - (b.polygon[0]?.[0] ?? 0)) ?? [];
            batch.forEach((job, i) => {
                const row = rows[i];
                const detected = itemsAt(slots[i].author);
                const source = { pixels: row.source, at: row.source === job.alternate ? job.alternateAt ?? job.message.at : job.message.at };
                const bodySlot = slots[i].body;
                if (bodySlot >= 0) {
                    const bodyParts = itemsAt(bodySlot);
                    const author = detected.map(part => part.text).join(' ').trim();
                    const bodyText = bodyParts.map(part => part.text).join(' ').trim();
                    const body = row.maskedBadge ? bodyText.replace(/^[:：]\s*/, '') : bodyText;
                    const partial = !/[\p{L}\p{N}]/u.test(author) || [...author].length > 24 || !/[\p{L}\p{N}]/u.test(body);
                    const confidence = detected.length && bodyParts.length ? Math.min(...[...detected, ...bodyParts].map(part => part.confidence)) : 0;
                    this.feedback?.log('ocr', Date.now(), { sourceAt: source.at, attempt: job.attempts + 1,
                        raw: author + '：' + body, confidence, partial, distinctFrame: source.at !== job.message.at }, job.message.id);
                    this.complete(job, body, confidence, partial, row.maskedBadge, author);
                    return;
                }
                if (job.alternateBadge && job.alternate !== source.pixels && !rows[i].maskedBadge) {
                    // A clearer frame arrived while this unmasked OCR was in flight.
                    this.queue.push(job);
                    return;
                }
                const { span, scale, canvas: prepared } = rows[i];
                // Only remove a detached right-edge control when the rest of the line
                // was read independently. Keep internal spaces and long messages.
                const excluded = this.preset === 'mxdc' && !job.banner && !job.compact && detected.length > 1
                    ? detected.filter(part => {
                        const left = (Math.min(...part.polygon.map(p => p[0])) - 6) / scale;
                        return left > source.pixels.width - 3 * source.pixels.height && left - span.right > 3 * source.pixels.height;
                    }) : [];
                const parts = detected.filter(part => !excluded.includes(part));
                const bodyX = rows[i].bodyX;
                const bodyStart = bodyX === undefined ? -1 : parts.findIndex(part => Math.min(...part.polygon.map(p => p[0])) >= bodyX - scale);
                let raw = parts.map(part => part.text).join(' ').trim();
                if (bodyStart > 0 && parts.slice(0, bodyStart).every(part => Math.max(...part.polygon.map(p => p[0])) < bodyX)) {
                    const sender = parts.slice(0, bodyStart).map(part => part.text).join(' ').trim();
                    const body = parts.slice(bodyStart).map(part => part.text).join(' ').trim();
                    raw = sender + '：' + body.replace(/^[:：]\s*/, '');
                }
                const confidence = parts.length ? Math.min(...parts.map(part => part.confidence)) : 0;
                const xs = parts.flatMap(part => part.polygon.map(point => (point[0] - 6) / scale));
                const ocrSpan = xs.length ? { left: Math.min(...xs), right: Math.max(...xs) } : null;
                const h = source.pixels.height;
                const inkWidth = span.right - span.left + 1;
                const partial = this.preset === 'mxdc' && !job.banner && !!ocrSpan && (ocrSpan.left - span.left > 1.5 * h || span.right - ocrSpan.right > 1.5 * h ||
                    raw.length <= 5 && inkWidth > (raw.length + 2) * h);
                const priority = !raw || partial || confidence < .6 ? 3 : !job.banner ? 1 : 0;
                const imageExpected = !!priority && job.verifiedRegion && !!this.feedback?.wantsImage(priority);
                const key = this.feedback?.log('ocr', Date.now(), { sourceAt: source.at, attempt: job.attempts + 1, raw, confidence, imageExpected,
                    inkSpan: span, ocrSpan, excludedRight: excluded.map(part => part.text), partial, distinctFrame: source.at !== job.message.at }, job.message.id);
                if (key && imageExpected && this.feedback.wantsImage(priority)) {
                    this.feedback.evidence(key, source.at, priority, [
                        { role: 'source', at: source.at, pixels: source.pixels },
                        { role: 'ocr-input', at: source.at, pixels: getDrawingContext2d(prepared).getImageData(0, 0, prepared.width, prepared.height) }
                    ]);
                }
                this.complete(job, raw, confidence, partial || excluded.length > 0 && !job.attempts, rows[i].maskedBadge);
            });
        }
        catch {
            if (!this.closed) {
                this.stats.lastFailure = 'ocr-failed';
                this.stage('ocrError');
                batch.forEach(job => this.finishUnread(job, 'ocr-failed'));
            }
        }
    }
    complete(job, raw, confidence, partial, maskedBadge = false, author) {
        if (partial || !raw || !/[\p{L}\p{N}]/u.test(raw)) {
            if (!job.attempts++ && Date.now() - (job.expiresFrom ?? Date.now()) < maxAge) {
                job.retryAfter = Date.now() + 250;
                this.queue.unshift(job);
            }
            else {
                this.stats.lastFailure = partial ? 'ocr-partial' : 'ocr-empty';
                this.stage('ocrError');
                this.finishUnread(job, this.stats.lastFailure);
            }
            return;
        }
        const parsed = author ? { type: maskedBadge ? 'megaphone' : 'normal', author, text: raw }
            : parseChat(raw, this.preset, job.banner, job.pink, maskedBadge);
        parsed.text = boundedChatText(parsed.text);
        this.feedback?.log('classification', Date.now(), { type: parsed.type, banner: job.banner, pink: job.pink,
            reason: maskedBadge ? 'channel-badge' : parsed.type === 'notice' && job.pink && !raw.includes('公告') ? 'wedding-pattern' : parsed.type }, job.message.id);
        const previous = job.previous?.value;
        const firstRead = job.message.status !== 'read';
        if (job.wraps && previous?.status === 'read' && parsed.type === 'unknown'
            && previous.text.length + 1 + parsed.text.length <= chatTextLimit && !this.isEvicted(previous)
            && !/^\s*[[【(]?\d{1,2}[:：]\d{2}/.test(raw)) {
            previous.text += ' ' + parsed.text;
            this.publish({ ...previous }, job.message.id);
            job.anchor.value = previous;
        }
        else {
            if (job.message.status !== 'read' || parsed.text.length > job.message.text.length ||
                maskedBadge && !job.readWithBadge && (parsed.author || !job.message.author)) {
                Object.assign(job.message, parsed, { author: parsed.author, status: 'read' });
                job.readWithBadge = maskedBadge;
                this.publish({ ...job.message });
            }
            if (!job.attempts && confidence < .6 && job.alternate) {
                job.attempts++;
                this.queue.push(job);
            }
        }
        if (firstRead) {
            this.stats.readable++;
            this.stats.lastLatencyMs = Date.now() - job.message.at;
        }
    }
    stop(discardPending = false) {
        clearTimeout(this.locationTimeout);
        this.closed = true;
        this.locator?.terminate();
        this.locator = undefined;
        clearInterval(this.timer);
        const pending = this.queue.splice(0).concat(this.flight);
        this.flight = [];
        if (!discardPending)
            pending.forEach(job => this.finishUnread(job, 'reader-stopped'));
        this.feedback?.snapshot?.();
        if (this.feedback)
            this.feedback.snapshot = undefined;
        this.visible = [];
        this.previous = null;
        this.previousPixels = undefined;
        this.uncertainRows = undefined;
        this.switchProbe = undefined;
        this.early.length = 0;
    }
}
