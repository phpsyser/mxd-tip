// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { compareTurns } from '../services/auxiliary-ocr.js';
import { colorItemBody, colorPercentBody, contrastItemInk, fitsSingleItem, hasPercentSuffix, readClassicBody, readWholeStack, readStackFields, resolveItemName, separateItemInk, singleItemWidth, stackFieldCrops, stackReference, suspectStackName } from './item-calibration.js';
import { hasClassicPlus, reviewClassicAmount } from './classic-amount.js';
import { trayInk, trayMotion } from './gcw-scroll.js';
import { samePixelBand } from '../core/same-pixels.js';
import { catalogGlyphScores, nameCells } from './catalog-glyphs.js';
import { confirmsCatalogLabel, hasStackUnit, shadowCrop, shortStackNameCrop } from './item-calibration.js';
import { checkDisputedUnit, matchesRepeatedName, reviewLaterLabel, reviewSingleNotice, singleRead } from './single-notice-review.js';
import { classicScroll, classicSimilarity, mixedClassicShift, repeatedClassicBottom, sameClassicLabel, sameClassicPosition, sameExperienceNotice } from './classic-tray.js';
import { createDrawingCanvas, getDrawingContext2d } from '../core/drawing-canvas.js';
import { classicPickupText, correctPickupSpelling, corroboratesGcwItem, isPickupLike, parsePickup, pickupGlyphAlternates, reviewGcwPickup, singleHanSubstitution } from './presets.js';
import { pickupSpellingCandidates } from './ocr-words.js';
import { samePickupRow } from './vision.js';
const CACHE_MAX_BYTES = 24 * 1024 * 1024;
const CACHE_MAX_AGE_MS = 4000;
const ROW_HOLD_MS = 500;
const RETRY_WINDOW_MS = 1600;
const FIRST_OCR_LIMIT_MS = 12_000;
const CATALOG_REVIEW_MS = 45_000;
const MAX_BATCH_ROWS = 3;
export class PickupTracker {
    id;
    totals;
    changed;
    trace;
    accounting;
    sink;
    catalog;
    allowFeedback;
    gcwInk;
    visible = [];
    occluded = [];
    queue = [];
    pendingClassic = null;
    uncertainScroll = null;
    lastTray;
    active = false;
    blankSince = null;
    admitted = [];
    labels = [];
    map = null;
    continuity = 0;
    context = 0;
    mapSince = -Infinity;
    mapAt = -Infinity;
    lastConfirmedMap = null;
    mapHint;
    mapRun;
    samplingMap = false;
    deferred = [];
    referencesChanged = false;
    digitSamples = 0;
    mapResultAt;
    closeMapReview(track, reason) {
        const pending = track.ambiguousItem, run = track.mapRun;
        if (!pending || !run)
            return;
        this.feedback?.catalog?.({ sequence: pending.event.sequence, name: pending.event.name, capturedAt: pending.event.capturedAt,
            candidateIds: pending.ids, status: 'ambiguous', mapEvidenceState: reason === 'continuity-lost' ? 'interrupted' : 'expired',
            recoveryDecision: reason, mapSourceAt: run.recoveredAt, mapResultAt: run.mapResultAt,
            mapEvidence: { from: run.from, through: run.through } });
        track.ambiguousItem = undefined;
    }
    endMapRun() {
        if (!this.mapRun)
            return;
        for (const { track } of this.admitted)
            if (track.mapRun === this.mapRun)
                this.closeMapReview(track, 'continuity-lost');
        this.mapRun = undefined;
    }
    breakMapContinuity() {
        this.continuity++;
        this.lastConfirmedMap = null;
        this.mapHint = undefined;
        this.endMapRun();
    }
    observeMapFrame(at, id) {
        this.samplingMap = true;
        if (id === null) {
            this.endMapRun();
            return;
        }
        if (this.mapRun?.id === id && at - this.mapRun.through <= 800)
            this.mapRun.through = at;
        else {
            this.endMapRun();
            this.mapRun = { id, from: at, through: at };
        }
        if (this.map && this.lastConfirmedMap === this.map)
            this.confirmMapRun(this.map, this.mapAt, this.mapResultAt);
    }
    confirmMapRun(map, at, resultAt) {
        const run = this.mapRun;
        if (!run || run.recoveredAt !== undefined || at < run.from || at > run.through)
            return;
        run.map = map;
        run.recoveredAt = at;
        run.mapResultAt = resultAt;
        for (const { track } of this.admitted)
            if (track.mapRun === run)
                this.retryMapLookup(track);
        for (const track of this.deferred) {
            if (track.reviewingSingle && track.mapRun === run && track.context === this.context &&
                track.singleReviewMap === null)
                this.reviewSingleTrack(track, map, at);
        }
    }
    setMap(name, at, candidate, conflict = false, resultAt = Date.now()) {
        if (at < this.mapAt) {
            if (name && (!this.mapHint || this.mapHint === name) && (!this.map || this.map === name))
                this.confirmMapRun(name, at, resultAt);
            return;
        }
        this.mapAt = at;
        const previous = this.lastConfirmedMap;
        const observed = name ?? candidate;
        if (conflict || observed && (previous && observed !== previous || this.mapHint && observed !== this.mapHint))
            this.breakMapContinuity();
        if (observed)
            this.mapHint = observed;
        if (name) {
            this.lastConfirmedMap = name;
            this.mapResultAt = resultAt;
            this.confirmMapRun(name, at, resultAt);
        }
        else if (this.map && this.mapRun?.map === this.map) {
            const { id, through } = this.mapRun;
            this.endMapRun();
            this.mapRun = { id, from: at, through };
        }
        if (name !== this.map) {
            const continuous = name && this.mapRun?.map === name ? this.mapRun : undefined;
            this.reviewDeferred(at, true, continuous);
            if (continuous)
                for (const track of [...this.queue, ...this.deferred]) {
                    if (track.mapRun === continuous && track.context === this.context)
                        track.context++;
                }
            this.context++;
            this.labels.length = 0;
            this.mapSince = at;
            this.map = name;
            if (name)
                this.catalog?.prefetch(name);
        }
    }
    sequence = 0;
    exactItems = new Map();
    verifiedLabels = [];
    placement = 0;
    lastSample = null;
    samplingIdle = false;
    trayBackground = null;
    revision = 0;
    flight = null;
    submittedTurn;
    constructor(id, totals, changed, trace, accounting, sink, catalog, allowFeedback = () => true) {
        this.id = id;
        this.totals = totals;
        this.changed = changed;
        this.trace = trace;
        this.accounting = accounting;
        this.sink = sink;
        this.catalog = catalog;
        this.allowFeedback = allowFeedback;
    }
    get feedback() { return this.allowFeedback() ? this.sink : undefined; }
    samplingPaused(at) {
        this.breakMapContinuity();
        this.samplingIdle = true;
        this.trace?.({ kind: 'continuity', at, action: 'no fresh sample', intervalMs: this.lastSample === null ? undefined : at - this.lastSample });
    }
    baseline(rows, at) {
        this.active = true;
        if (this.feedback && rows.length === 6 && rows.every(row => row.classic))
            this.lastTray = rows;
        this.blankSince = rows.length === 6 && rows.every(row => row.classic?.type === 'other') ? at : null;
        this.visible = rows.map(row => this.makeTrack(row, at, true));
        this.trace?.({ kind: 'continuity', at, action: 'baseline', itemSlots: itemSlots(rows) });
    }
    sample(rows, capturedAt, trayPixels) {
        if (this.lastSample !== null && capturedAt <= this.lastSample)
            return;
        if (trayPixels && rows.length === 6 && rows.every(row => row.classic?.type === 'other')
            && (!this.trayBackground || this.blankSince !== null && capturedAt - this.blankSince >= 1500))
            this.trayBackground = trayPixels;
        const resumed = this.samplingIdle;
        const intervalMs = this.lastSample === null ? undefined : capturedAt - this.lastSample;
        this.samplingIdle = false;
        this.accounting?.cover(resumed ? capturedAt : this.lastSample ?? capturedAt, capturedAt);
        this.lastSample = capturedAt;
        this.expire(capturedAt);
        const priorInk = this.gcwInk;
        this.gcwInk = this.id === 'gcw' && trayPixels && rows.length ? trayInk(trayPixels) : undefined;
        if (!this.totals.initialized) {
            this.totals.initialized = true;
            this.changed();
        }
        if (!this.active) {
            this.baseline(rows, capturedAt);
            return;
        }
        const previous = this.visible;
        if (rows.length === 6 && rows.every(row => row.classic) && previous.length === 6 && previous.every(track => track.row.classic)) {
            const current = rows.map(row => row.classic);
            const lastTray = this.lastTray;
            if (this.feedback)
                this.lastTray = rows;
            this.settleScroll(resumed && !this.uncertainScroll?.batch ? undefined : current, capturedAt);
            const pending = this.pendingClassic;
            this.pendingClassic = null;
            if (pending && (!resumed || capturedAt - pending.at <= CACHE_MAX_AGE_MS)) {
                const before = pending.rows.map(row => row.classic);
                const moved = classicScroll(before, current);
                const oldSlot = 5 - moved;
                const bottom = before[5].label;
                const sameBottom = oldSlot >= 0 && current[oldSlot]?.label;
                const upper = before[4], nextUpper = current[oldSlot - 1];
                const sameUpper = !upper.label ? (!pending.weakUpper || nextUpper && sameClassicPosition(upper, nextUpper))
                    : nextUpper?.label && sameClassicLabel(upper.label, nextUpper.label, .65);
                const confirmed = capturedAt > pending.at && bottom && sameBottom && sameClassicLabel(bottom, sameBottom, .65) && sameUpper;
                if (pending.resumedBottom) {
                    if (!confirmed) {
                        this.visible = rows.map(row => this.makeTrack(row, capturedAt, true));
                        this.blankSince = current.every(row => row.type === 'other') ? capturedAt : null;
                        this.trace?.({ kind: 'continuity', at: capturedAt, action: 'unconfirmed baseline', itemSlots: itemSlots(rows) });
                        return;
                    }
                    this.visible = pending.rows.map((row, i) => this.makeTrack(row, pending.at, i !== 5, i === 5));
                    this.blankSince = null;
                    this.trace?.({ kind: 'continuity', at: pending.at, action: 'confirmed new bottom', itemSlots: itemSlots(pending.rows) });
                }
                else if (confirmed)
                    this.alignClassic(pending.rows, pending.at, 1);
            }
            const before = this.visible.map(track => track.row.classic);
            let shift = classicScroll(before, current);
            // A stopped or fading tray cannot prove that a cluster of newly legible rows is new.
            let newRows = 0;
            for (const row of current.slice().reverse()) {
                if (!row.closed || row.type !== 'item' && row.type !== 'currency')
                    break;
                newRows++;
            }
            const experience = current[current.length - newRows - 1];
            const batch = shift === 6 && intervalMs !== undefined && intervalMs <= CACHE_MAX_AGE_MS
                && before[5].type === 'experience' && before.every(row => row.type === 'other' || row.type === 'experience')
                && newRows > 1 && experience?.type === 'experience' && before[5].experienceMask === experience.experienceMask;
            if (batch) {
                this.uncertainScroll = { rows, at: capturedAt, before: [], batch: newRows };
                return;
            }
            if (shift === 0 && current.slice(0, -1).some((row, i) => row.type === 'currency' && row.closed
                && before[i].type === 'experience')) {
                shift = this.supportedClassicShift(before, current, true) ?? shift;
            }
            if (resumed) {
                const fresh = current[5], lastItem = this.visible[5].lastItem;
                // When the upper prefix has already faded, the bottom alone can prove one replacement.
                const differentWidth = lastItem?.closed && lastItem.itemSpan !== undefined && fresh.itemSpan !== undefined
                    && Math.abs(lastItem.itemSpan - fresh.itemSpan) > 10;
                const verifyBottom = fresh.type === 'item' && fresh.closed && !sameClassicPosition(before[5], fresh)
                    && (differentWidth || this.blankSince !== null && current.slice(0, 5).every(row => row.type === 'other'));
                const moved = shift > 0 && shift < 6 && (mixedClassicShift(before, current) === shift || before.slice(shift).some((old, index) => old.type !== 'other' && classicSimilarity(old, current[index]) > .77 && !sameClassicPosition(before[index], current[index])));
                const stationary = !moved && current.every((row, i) => row.type === 'other' || sameClassicPosition(before[i], row));
                const action = stationary ? 'held or faded' : moved ? 'aligned insertion' : verifyBottom ? 'verify new bottom' : 'unaligned baseline';
                this.trace?.({ kind: 'continuity', at: capturedAt, intervalMs, action, itemSlots: itemSlots(rows) });
                if (stationary || moved)
                    this.alignClassic(rows, capturedAt, stationary ? 0 : shift, true);
                else if (verifyBottom)
                    this.pendingClassic = { rows, at: capturedAt, weakUpper: false, resumedBottom: true };
                else {
                    this.visible = rows.map(row => this.makeTrack(row, capturedAt, true));
                    this.blankSince = current.every(row => row.type === 'other') ? capturedAt : null;
                }
                return;
            }
            const bottomTrack = this.visible[5];
            if (shift === 6 && before[4].type === 'other' && current[5].type === 'item' && current[5].closed
                && bottomTrack.lastItem?.label && capturedAt - bottomTrack.lastItemAt < 5500) {
                const moved = current[4];
                if (moved.label && sameClassicLabel(bottomTrack.lastItem.label, moved.label, .62))
                    shift = 1;
            }
            const first = this.blankSince !== null && current.slice(0, 5).every(row => row.type === 'other')
                && (!bottomTrack.sequence || capturedAt - this.blankSince >= 220);
            const weakUpper = shift === 1 && before[5].type === 'item' && before[4].type === 'other'
                && current[4].type === 'other' && current[4].itemSpan === undefined;
            // Identical items in the apparent insertion area need an independent
            // scroll anchor. They may be old notices revealed by a contrast change.
            const needsAnchor = shift > 0 && shift < 6 && current.slice(6 - shift).some((row, i) => {
                if (row.type !== 'item' || !row.closed || !row.label)
                    return false;
                const slot = 6 - shift + i;
                return this.visible.slice(slot).some(track => track.sequence && track.lastItem?.label &&
                    capturedAt - track.lastItemAt <= ROW_HOLD_MS && sameClassicLabel(track.lastItem.label, row.label, .78));
            }) && this.supportedClassicShift(before, current, true) !== shift;
            if (current[5].closed && current[5].label && (weakUpper || first && shift !== 1 || shift <= 1 && repeatedClassicBottom(before, current))) {
                // Keep one source frame so a passing flash cannot turn a stationary line into a pickup.
                this.pendingClassic = { rows, at: capturedAt, weakUpper };
            }
            else if (needsAnchor || shift === 6 && before.some(row => row.type !== 'other') && current.some(row => row.type !== 'other')
                && (before.some(row => row.type !== 'other' && row.type !== 'experience') || current.some(row => row.type !== 'other' && row.type !== 'experience'))) {
                this.uncertainScroll = { rows, at: capturedAt,
                    before: lastTray?.map((row, i) => ({ ...feedbackFrame(row, this.visible[5].lastAt), sequence: this.visible[i].sequence || undefined })) ?? [] };
            }
            else {
                this.alignClassic(rows, capturedAt, shift);
            }
            return;
        }
        this.settleScroll();
        this.pendingClassic = null;
        const recent = [...previous, ...this.occluded];
        const fixedRows = rows.at(-1)?.linesBelow !== undefined;
        if (!rows.length)
            this.blankSince ??= capturedAt;
        const cleared = this.blankSince !== null && capturedAt - this.blankSince >= ROW_HOLD_MS;
        const offsets = new Set([0]);
        const tolerance = Math.max(2, (rows.at(-1)?.height ?? 8) * .27);
        const comparable = new Map();
        for (const row of rows) {
            const matches = previous.filter(track => samePickupRow(track.row, row));
            comparable.set(row, matches);
            for (const track of matches) {
                const shift = row.y - track.row.y;
                if (shift < -tolerance)
                    offsets.add(shift);
            }
        }
        let bestShift = 0, bestScore = -Infinity;
        for (const shift of offsets) {
            let last = -Infinity, score = 0, matches = 0;
            const matched = new Set();
            for (const row of rows) {
                const options = comparable.get(row);
                const match = options.find(track => track.row.y > last && Math.abs(track.row.y + shift - row.y) <= tolerance);
                if (match) {
                    matches++;
                    score += fixedRows && options.length === 1 ? 2 : 1;
                    last = match.row.y;
                    matched.add(match);
                }
            }
            if (fixedRows && matches > 0) {
                // A proposed shift must also explain occupied slots that overlap in both frames.
                for (const track of previous) {
                    if (!matched.has(track) && rows.some(row => Math.abs(track.row.y + shift - row.y) <= tolerance))
                        score--;
                }
                if (shift !== 0)
                    score -= .25;
            }
            if (score > bestScore) {
                bestScore = score;
                bestShift = shift;
            }
        }
        // Resolve near-identical amounts with the movement of the entire tray.
        // Prefer the original matcher when the tray was interrupted or ambiguous.
        const motion = fixedRows && this.gcwInk && !resumed && intervalMs !== undefined && intervalMs <= ROW_HOLD_MS
            ? trayMotion(priorInk, this.gcwInk) : undefined;
        if (motion && this.gcwInk)
            bestShift = -this.gcwInk.pitch * motion.shift;
        const appendedAfter = bestShift < -tolerance
            ? Math.max(-Infinity, ...previous.filter(track => rows.some(row => comparable.get(row)?.includes(track)
                && Math.abs(track.row.y + bestShift - row.y) <= tolerance)).map(track => track.row.y + bestShift))
            : Infinity;
        // A fixed tray moves all its occupied slots by the same distance. Two
        // independently matching rows can bridge a fading third row in GCW.
        const anchoredScroll = this.id === 'gcw' && fixedRows && rows.filter(row => {
            const matches = comparable.get(row);
            return matches.length === 1 && Math.abs(matches[0].row.y + bestShift - row.y) <= tolerance;
        }).length >= 2;
        const used = new Set();
        let lastMatchedY = -Infinity;
        this.visible = rows.map(row => {
            const slot = row.linesBelow;
            const aligned = motion && slot !== undefined && (motion.scores[slot] ?? 0) >= .50
                ? previous.find(t => t.row.linesBelow === slot - motion.shift && !used.has(t) && t.row.y > lastMatchedY)
                : undefined;
            let track = aligned ?? comparable.get(row)?.find(candidate => !used.has(candidate) && candidate.row.y > lastMatchedY
                && Math.abs(candidate.row.y + bestShift - row.y) <= tolerance);
            if (track)
                lastMatchedY = track.row.y;
            if (!track && (!fixedRows || row.y <= appendedAfter + tolerance)) {
                track = this.occluded.find(candidate => !used.has(candidate) && capturedAt - candidate.lastAt <= ROW_HOLD_MS
                    && Math.abs(candidate.row.y + bestShift - row.y) <= tolerance && samePickupRow(candidate.row, row));
            }
            if (!track && anchoredScroll) {
                track = previous.find(candidate => !used.has(candidate) && candidate.row.y > lastMatchedY
                    && Math.abs(candidate.row.y + bestShift - row.y) <= tolerance);
                if (track)
                    lastMatchedY = track.row.y;
            }
            if (!track && fixedRows && bestShift === 0) {
                const sameSlot = previous.find(candidate => !used.has(candidate) && candidate.row.y > lastMatchedY
                    && candidate.row.linesBelow === row.linesBelow);
                // A uniquely matched row below this slot still occupies its old position.
                // A new notification couldn't replace a higher row without moving that anchor.
                const keepsPosition = sameSlot && rows.some(lower => {
                    if (lower.y <= row.y + tolerance)
                        return false;
                    const matches = comparable.get(lower);
                    return matches.length === 1 && matches[0].row.linesBelow === lower.linesBelow;
                });
                if (sameSlot && keepsPosition) {
                    used.add(sameSlot);
                    lastMatchedY = sameSlot.row.y;
                    sameSlot.lastAt = capturedAt;
                    return sameSlot;
                }
            }
            if (!track) {
                // In the fixed tray, only the slots that scrolling exposed can contain a new repeated pickup.
                const inNewSlots = row.linesBelow === undefined || row.linesBelow * row.height < -bestShift - tolerance;
                const inserted = !!motion && row.linesBelow !== undefined && row.linesBelow < motion.shift;
                return this.makeTrack(row, capturedAt, false, cleared || inserted || inNewSlots && row.y > appendedAfter + tolerance);
            }
            used.add(track);
            track.row = signature(row);
            track.lastAt = capturedAt;
            track.sightings++;
            this.retainView(track, row, capturedAt);
            return track;
        });
        if (fixedRows) {
            for (const [index, track] of this.visible.entries()) {
                for (const above of this.visible.slice(0, index)) {
                    if (above.row.linesBelow === track.row.linesBelow)
                        continue;
                    if (!track.repeatedOnScreen && samePickupRow(above.row, track.row))
                        track.repeatedOnScreen = true;
                    if (!track.sequence || !above.sequence)
                        continue;
                    const peers = track.coVisibleWith ??= new Set();
                    peers.add(above.sequence);
                    if (peers.size > 24)
                        peers.delete(peers.values().next().value);
                }
            }
        }
        if (rows.length)
            this.blankSince = null;
        this.occluded = recent.filter(track => !used.has(track) && capturedAt - track.lastAt <= ROW_HOLD_MS)
            .sort((a, b) => a.lastAt - b.lastAt).slice(-18);
        if (fixedRows && bestShift !== 0) {
            for (const track of this.occluded)
                track.row = { ...track.row, y: track.row.y + bestShift };
        }
        this.enforceBudget(capturedAt);
        this.trace?.({ kind: 'frame', at: capturedAt, rows: rows.length, shift: bestShift, queued: this.queue.length, fixedRows });
    }
    alignClassic(rows, capturedAt, shift, resumed = false, preserveOverlap = false, confirmedAt) {
        const previous = this.visible;
        const beforeAt = previous[5].lastAt;
        const proven = !resumed && shift > 0 && shift < rows.length && rows.slice(-shift).some(r => r.classic?.type === 'item') &&
            (confirmedAt !== undefined || this.supportedClassicShift(previous.map(t => t.row.classic), rows.map(r => r.classic), true) === shift);
        this.blankSince = rows.every(row => row.classic.type === 'other') ? this.blankSince ?? capturedAt : null;
        this.visible = rows.map((row, index) => {
            const track = previous[index + shift];
            if (!track) {
                const inserted = this.makeTrack(row, capturedAt, false, true);
                if (proven && row.classic?.type === 'item' && beforeAt < capturedAt) {
                    inserted.insertionFrames = confirmedAt === undefined ? [beforeAt, capturedAt] : [beforeAt, capturedAt, confirmedAt];
                }
                return inserted;
            }
            // The third frame proved the displacement. The unreadable middle frame
            // cannot replace a known row or vote for the amount in an inherited slot.
            const movedItem = proven && track.insertion && track.sequence > 0 && row.classic?.type === 'item' &&
                track.row.classic?.type === 'item' && row.classic.closed && track.row.classic.closed &&
                row.classic.label && track.row.classic.label && sameClassicLabel(track.row.classic.label, row.classic.label, .65);
            if (movedItem && beforeAt < capturedAt)
                track.insertionFrames ??= [beforeAt, capturedAt];
            if (preserveOverlap && !movedItem)
                return track;
            if (!resumed && !track.sequence && (track.row.classic.type === 'other' || track.row.classic.type === 'experience') && row.classic.type !== 'other' && row.classic.type !== 'experience' && (track.insertion || !track.row.classic.profile.some(value => Math.abs(value) > 15))) {
                return this.makeTrack(row, capturedAt, false, true);
            }
            track.lastAt = capturedAt;
            track.sightings++;
            if (!resumed && row.classic.type !== 'other' && row.classic.type !== 'unread' && track.row.classic.type !== 'other' && track.row.classic.type !== 'unread'
                && Math.abs(row.classic.start - track.row.classic.start) > 3
                && !(row.classic.type === 'item' && track.row.classic.type === 'item' && sameClassicPosition(track.row.classic, row.classic))) {
                return this.makeTrack(row, capturedAt, false);
            }
            track.row = signature(row);
            this.voteAmount(track, row, capturedAt);
            if (row.classic.label) {
                track.lastItem = row.classic;
                track.lastItemAt = capturedAt;
            }
            if (row.classic.type !== 'other' && row.classic.type !== 'experience')
                this.retainView(track, row, capturedAt);
            return track;
        });
        this.enforceBudget(capturedAt);
        this.trace?.({ kind: 'frame', at: capturedAt, rows: rows.filter(row => row.classic.type !== 'other').length,
            shift: -shift, queued: this.queue.length, fixedRows: true });
    }
    supportedClassicShift(from, to, requirePair = false) {
        const supported = [], corroborated = [];
        for (let shift = 0; shift < from.length; shift++) {
            let anchored = false, firstAmount, independentRow = false, conflict = false;
            let experience, distinctExperience = false, pickupAnchor = false;
            let firstItem, distinctItems = false;
            for (let i = shift; i < from.length; i++) {
                const row = from[i], after = to[i - shift];
                if (row.type === 'other' || row.type === 'unread' || after.type === 'other' || after.type === 'unread')
                    continue;
                if (row.type !== after.type || row.amount && after.amount && row.amount !== after.amount) {
                    conflict = true;
                    continue;
                }
                if (row.type === 'experience' && row.experienceMask !== undefined && after.experienceMask !== undefined) {
                    if (!sameExperienceNotice(row, after)) {
                        conflict = true;
                        continue;
                    }
                    if (experience && !sameExperienceNotice(experience, row))
                        distinctExperience = true;
                    experience ??= row;
                }
                else {
                    if (row.type === 'item' && row.closed && after.closed && row.itemSpan !== undefined && after.itemSpan !== undefined &&
                        Math.abs(row.itemSpan - after.itemSpan) > 5) {
                        conflict = true;
                        continue;
                    }
                    const similarity = classicSimilarity(row, after);
                    const movedCoin = shift > 0 && row.type === 'currency' && after.amount && row.closed && after.closed
                        && to[i].type === 'unread' && similarity >= .86;
                    if (similarity <= .88 && !movedCoin)
                        continue;
                    if (row.type === 'item' && row.label && after.label && sameClassicLabel(row.label, after.label, .70)) {
                        if (firstItem?.itemSpan !== undefined && row.itemSpan !== undefined && Math.abs(firstItem.itemSpan - row.itemSpan) > 5)
                            distinctItems = true;
                        if (shift === 1 && i === 5 && movedCategoryPair(from, to))
                            distinctItems = true;
                        firstItem ??= row;
                    }
                    pickupAnchor ||= row.type === 'item' || !!(row.amount && row.amount === after.amount) || !!movedCoin;
                }
                anchored = true;
                if (row.type !== 'currency')
                    independentRow = true;
                else if (row.amount && row.amount === after.amount) {
                    if (firstAmount !== undefined && firstAmount !== row.amount)
                        independentRow = true;
                    firstAmount = row.amount;
                }
            }
            if (anchored)
                supported.push(shift);
            // A repeated item alone can match several slots. Its neighboring coin
            // and another moving row can establish a unique whole-tray displacement.
            if (!conflict && (firstAmount !== undefined && independentRow || distinctExperience || distinctItems || experience && pickupAnchor))
                corroborated.push(shift);
        }
        if (corroborated.length === 1)
            return corroborated[0];
        // Scenery can obscure individual digits while four consecutive notices
        // still identify the displacement of the old bottom item unambiguously.
        if (!corroborated.length && from[5]?.type === 'item' && to[5]?.type === 'item') {
            const moves = [1, 2].filter(shift => {
                const overlap = from.slice(shift);
                const moved = to[5 - shift];
                if (!from[5].closed || !moved.closed || classicSimilarity(from[5], moved) < .80)
                    return false;
                if (!overlap.some((row, i) => from[i].type !== 'other' && from[i].type !== row.type))
                    return false;
                return overlap.some(row => row.type === 'experience') && overlap.every((row, i) => {
                    const next = to[i];
                    if (row.type !== next.type || row.type === 'other' || row.type === 'unread')
                        return false;
                    if (row.type === 'item' && (row.itemSpan === undefined || next.itemSpan === undefined ||
                        Math.abs(row.itemSpan - next.itemSpan) > 5))
                        return false;
                    if (row.type === 'currency' && row.amount && next.amount)
                        return row.amount === next.amount;
                    return classicSimilarity(row, next) >= .66;
                });
            });
            if (moves.length === 1)
                return moves[0];
        }
        return !requirePair && supported.length === 1 ? supported[0] : null;
    }
    settleScroll(next, nextAt) {
        const pending = this.uncertainScroll;
        if (!pending)
            return;
        this.uncertainScroll = null;
        const old = this.visible.map(t => t.row.classic), middle = pending.rows.map(r => r.classic);
        const batch = pending.batch;
        if (batch && next && nextAt !== undefined && nextAt - pending.at <= CACHE_MAX_AGE_MS) {
            const matches = [];
            for (let shift = 0; shift <= batch - 2; shift++) {
                const retained = middle.slice(-batch, middle.length - shift);
                if (retained.every((row, i) => {
                    const after = next[middle.length - batch - shift + i];
                    if (!after)
                        return false;
                    return row.type === after.type && after.closed && classicSimilarity(row, after) >= .63;
                }))
                    matches.push(shift);
            }
            if (matches.length === 1) {
                this.alignClassic(pending.rows, pending.at, batch, false, true, nextAt);
                return;
            }
        }
        const upperItems = middle.slice(0, 5).some(row => row.type === 'item' && row.closed);
        const total = next && this.supportedClassicShift(old, next, upperItems), later = next && this.supportedClassicShift(middle, next, upperItems);
        if (total != null && later != null && total >= later) {
            this.alignClassic(pending.rows, pending.at, total - later, false, true, upperItems && later > 0 ? nextAt : undefined);
            return;
        }
        const startedAt = this.visible[5].lastAt;
        const direct = this.supportedClassicShift(old, middle, upperItems);
        const plausiblePickup = direct === null && (this.visible.some(t => t.pickup || t.digitVote ||
            t.row.classic?.type === 'item' && t.row.classic.closed) || pending.rows.some(row => row.classic?.closed && (row.classic.type === 'item' || row.classic.amount || hasClassicPlus(row))));
        if (plausiblePickup) {
            this.totals.gap({ startedAt, endedAt: pending.at, reason: 'ambiguous' });
            if (this.feedback)
                this.reportIssue('ambiguous', startedAt, pending.at, pending.at, undefined, undefined, [...pending.before, ...pending.rows.map(row => feedbackFrame(row, pending.at))]);
        }
        else if (direct === null)
            this.trace?.({ kind: 'continuity', at: pending.at, action: 'unaligned background' });
        if (direct !== null)
            this.alignClassic(pending.rows, pending.at, direct, false, true);
        else {
            // shortcut: an old row that scrolls away while an identical new row arrives at the same count stays baseline, upgrade when another anchor can separate them
            const fresh = new Set(freshClassicSlots(old, middle));
            this.visible = pending.rows.map((row, i) => this.makeTrack(row, pending.at, !fresh.has(i), fresh.has(i)));
            this.blankSince = null;
        }
    }
    tick(now) { this.reviewDeferred(now); this.expire(now); }
    ocrTurn(track) {
        // Retained source crops survive a busy Worker under the normal byte and event caps.
        const pairedFirstRead = !track.attempts && (track.best?.classic?.type === 'item'
            || this.id === 'mxdc' && track.best?.classic?.type === 'currency' && track.alternate?.row.classic?.type === 'currency'
            || this.id === 'gcw' && track.row.linesBelow !== undefined && !!track.alternate);
        const limit = pairedFirstRead ? FIRST_OCR_LIMIT_MS : track.sightings > 1 || track.suspicious
            ? (this.id === 'mxdc' ? 5500 : CACHE_MAX_AGE_MS) : track.row.linesBelow === undefined ? 1800 : CACHE_MAX_AGE_MS;
        return { at: track.firstAt, deadline: Math.max(track.firstAt + limit, track.retryUntil ?? -Infinity), retry: track.attempts > 0 };
    }
    canRead(track, now, finishing = false) {
        if (track.state !== 'pending' || !track.best || track.bestAt === track.lastAttemptAt)
            return false;
        const needsContrast = (track.best.classic?.nameContrast ?? 1) < .15 && now - track.lastAt < ROW_HOLD_MS;
        return finishing || now - track.firstAt >= (needsContrast ? 2300 : 140);
    }
    nextOcr(now) {
        if (this.flight)
            return null;
        let next = null;
        for (const track of this.queue) {
            if (!this.canRead(track, now))
                continue;
            const turn = this.ocrTurn(track);
            if (!next || compareTurns(turn, next, now) < 0)
                next = turn;
        }
        return next;
    }
    waitingForPickupOcr(now) {
        return !this.flight && this.queue.some(track => this.canRead(track, now) &&
            (track.best?.classic?.type === 'item' || track.best?.classic?.type === 'currency') &&
            (now - track.firstAt >= RETRY_WINDOW_MS || this.ocrTurn(track).deadline - now <= 1000));
    }
    get keepsSecondFrame() { return this.id === 'gcw' || this.id === 'mxdc'; }
    offer(engine, now, options) {
        for (const track of this.queue) {
            const label = track.best?.classic?.label;
            if (track.state !== 'pending' || !label || track.singleReads?.length)
                continue;
            const alternative = track.alternate?.row.classic?.label;
            const matches = this.labels.filter(ref => (track.map ? ref.map === track.map : !!track.mapRun && ref.continuity === track.continuity)
                && ref.pickup.kind === 'item' && ref.pickup.quantity === 1 && (sameClassicLabel(ref.image, label) || alternative &&
                sameClassicLabel(ref.image, label, .62) && sameClassicLabel(ref.image, alternative, .62)));
            const match = matches[0];
            if (match && matches.every(ref => ref.name === match.name)) {
                // A template identifies the text; this event's own width and closing bracket establish its count.
                const row = track.best.classic;
                if (row.itemSpan === undefined || Math.abs(row.itemSpan - singleItemWidth(match.name)) > 5)
                    continue;
                if (match.name.endsWith('%') && !(row.closed && alternative && track.alternate?.row.classic?.closed
                    && sameClassicLabel(match.image, label) && sameClassicLabel(match.image, alternative)))
                    continue;
                track.pickup = { kind: 'item', name: match.name, truncated: false,
                    quantity: row.closed || track.alternate?.row.classic?.closed ? 1 : null };
                track.nameDecision = { source: 'template', templateSequence: match.sequence };
                track.corroborated = true;
                track.state = 'done';
                if (this.feedback && (++match.uses % 32 === 0 || track.pickup.quantity === null) && track.best) {
                    track.feedbackFrames = [feedbackFrame(track.best, track.bestAt)];
                }
                this.releaseEvidence(track);
            }
        }
        this.reviewDeferred(now);
        this.expire(now);
        if (this.flight || !engine.auxiliaryReady)
            return false;
        const splitRetry = this.id === 'mxdc' && this.queue.some(t => t.state === 'pending' && t.attempts === 1 && (t.best?.classic?.type === 'item' || t.currencyConflict));
        // Two views with three crops each still fit the detector's 960-pixel input.
        const maxRows = splitRetry ? 2 : this.id === 'artale' ? MAX_BATCH_ROWS : 6;
        const batch = this.queue.filter(track => this.canRead(track, now, options?.finishing))
            .sort((a, b) => (this.id === 'mxdc' ? compareTurns(this.ocrTurn(a), this.ocrTurn(b), now) : 0)
            || Number(b.best?.classic?.type === 'item') - Number(a.best?.classic?.type === 'item')
            || (this.id === 'gcw' ? Number(!!b.alternate) - Number(!!a.alternate) : 0)
            || Number(Boolean(b.tentative)) - Number(Boolean(a.tentative))
            || Number(b.insertion && b.row.linesBelow !== undefined) - Number(a.insertion && a.row.linesBelow !== undefined)
            || Math.min(b.sightings, 3) - Math.min(a.sightings, 3) || a.sequence - b.sequence)
            .slice(0, options?.shortTurn ? 1 : maxRows)
            .sort((a, b) => a.sequence - b.sequence);
        if (!batch.length)
            return false;
        // The timed batch may exclude a weak older crop or resolve it from a template.
        this.submittedTurn = batch.map(track => this.ocrTurn(track)).sort((a, b) => compareTurns(a, b, now))[0];
        const rows = batch.map(track => track.best);
        const capturedTimes = batch.map(track => track.bestAt);
        const pairedRows = batch.map((track, index) => {
            const alternate = track.alternate;
            if (!this.keepsSecondFrame || rows[index].linesBelow === undefined || !alternate || alternate.at === track.bestAt)
                return -1;
            capturedTimes.push(alternate.at);
            return rows.push(alternate.row) - 1;
        });
        const ocrRows = rows.slice();
        const percentOffsets = new Map();
        const fieldOffsets = new Map();
        const shortOffsets = new Map();
        const bodyOffsets = new Map();
        const amountOffsets = new Map();
        for (const [i, track] of batch.entries()) {
            for (const index of [i, pairedRows[i]]) {
                if (index < 0)
                    continue;
                const row = rows[index];
                if (track.attempts === 1 && track.shortStackDigits && pairedRows[i] >= 0) {
                    const crop = shortStackNameCrop(row, track.shortStackDigits);
                    if (crop)
                        shortOffsets.set(index, ocrRows.push(crop) - 1);
                }
                const single = row.classic?.type === 'item' && !track.percentReview && !hasPercentSuffix(row.classic)
                    && (track.hints?.some(h => fitsSingleItem(row.classic, h.name.length)) ||
                        track.itemViews?.some(v => v.item.quantity === 1 && fitsSingleItem(row.classic, v.item.name.length)));
                if (track.attempts === 1 && single && !track.stackName && pairedRows[i] >= 0) {
                    const color = colorItemBody(row);
                    const scale = row.classic.scale;
                    bodyOffsets.set(index, ocrRows.length);
                    ocrRows.push(color, shadowCrop(row, Math.round((58 + (row.classic.itemPrefixExtra ?? 0)) * scale), row.pixels.width - Math.round(7 * scale)));
                }
                else if (track.attempts === 1 && this.id === 'mxdc' && pairedRows[i] >= 0 && !track.stackName) {
                    const fields = stackFieldCrops(row);
                    if (fields) {
                        fieldOffsets.set(index, ocrRows.length);
                        ocrRows.push(...fields);
                    }
                }
                if (track.currencyConflict && row.classic?.type === 'currency' && hasClassicPlus(row)) {
                    const scale = row.classic.scale;
                    const left = Math.round(66 * scale), right = row.pixels.width - Math.round(6 * scale);
                    if (right > left) {
                        amountOffsets.set(index, ocrRows.push(shadowCrop(row, left, right)) - 1);
                        ocrRows.push(shadowCrop(row, left, right, true));
                    }
                }
                if (track.stackName)
                    ocrRows[index] = stackTail(row, track.stackName);
                else if (track.attempts && row.classic?.type === 'item' && row.classic.closed
                    && (track.percentReview || hasPercentSuffix(row.classic))) {
                    const separated = separateItemInk(row, this.trayBackground);
                    const body = separated === row ? contrastItemInk(row, 'percent') : separated;
                    if (body.reviewBody === 'percent') {
                        // A stable background and an unreadable whole suffix are best reviewed at native batch scale.
                        if (separated !== row && !track.itemViews?.some(v => v.item.name.endsWith('%'))) {
                            ocrRows[index] = body;
                            percentOffsets.set(index, { color: -1, enhanced: index });
                        }
                        else {
                            const color = ocrRows.push(colorPercentBody(row)) - 1;
                            percentOffsets.set(index, { color, enhanced: ocrRows.push(body) - 1 });
                        }
                    }
                }
                else if (!bodyOffsets.has(index) && track.attempts && row.classic?.type === 'item' && row.classic.closed && track.itemViews?.some(v => v.item.name !== track.itemViews[0].item.name && (v.item.quantity ?? 1) === 1 && fitsSingleItem(row.classic, v.item.name.length))) {
                    ocrRows[index] = index === i ? colorItemBody(row) : contrastItemInk(row);
                }
            }
        }
        let image;
        try {
            image = pickupBatchImage(ocrRows, this.id, rows.length);
        }
        catch {
            for (const track of batch)
                this.discard(track, now, 'unreadable');
            this.commit();
            return false;
        }
        const revision = this.revision;
        const startedAt = performance.now();
        for (const [index, track] of batch.entries()) {
            track.state = 'reading';
            track.lastAttemptAt = track.bestAt;
            const paired = pairedRows[index] !== -1;
            const retry = paired ? track.reserve : track.alternate;
            track.best = retry?.row ?? null;
            track.bestAt = retry?.at ?? 0;
            track.alternate = paired ? null : track.reserve;
            track.reserve = null;
            track.attempts++;
            if (this.feedback)
                track.feedbackFrames = [index, pairedRows[index]].filter(ri => ri >= 0).map(ri => feedbackFrame(rows[ri], capturedTimes[ri]));
        }
        if (this.feedback) {
            let held = 0;
            // Discard older debug previews before they can consume the live recognition budget.
            for (const track of [...this.deferred, ...this.queue].reverse()) {
                const bytes = track.feedbackFrames?.reduce((n, f) => n + f.pixels.data.byteLength, 0) ?? 0;
                if (held + bytes > 2 * 1024 * 1024)
                    track.feedbackFrames = undefined;
                else
                    held += bytes;
            }
        }
        this.flight = engine.recognizeAuxiliary(image.pixels, {
            textDetLimitSideLen: 960, textDetLimitType: 'max', textRecScoreThresh: .45,
        }).then(reading => {
            if (revision !== this.revision)
                return;
            if (options?.sourceIsCurrent?.() === false) {
                this.reset(Date.now(), 'capture');
                return;
            }
            this.trace?.({ kind: 'ocr', sequences: batch.map(track => track.sequence), at: now, rows: rows.length, texts: reading?.items.map(item => item.text) ?? [],
                sources: rows.map((row, index) => [capturedTimes[index], row.linesBelow]) });
            for (const [index, track] of batch.entries()) {
                if (track.state !== 'reading')
                    continue;
                const line = readLine(reading, image.bounds[index]);
                const exact = line && this.readCandidate(line.text, rows[index], track.map, track.stackName, ocrRows[index]?.reviewBody);
                const pickup = exact ?? (line && this.id === 'gcw' ? reviewGcwPickup(line.text) : null);
                const directThreshold = pickup?.kind === 'mesos' ? (this.id === 'worlds' ? .9 : .94) : .97;
                const fixedRows = rows[index].linesBelow !== undefined;
                const needsSpellingConfirmation = !this.catalog && exact?.kind === 'item' && pickupSpellingCandidates(exact.name).length > 0;
                const needsConfirmation = exact?.kind === 'item' && (this.id === 'gcw' || fixedRows || needsSpellingConfirmation);
                const confirmationFloor = rows[index].classic?.type === 'item' ? .66 : needsConfirmation && this.id === 'mxdc' ? .90 : .75;
                const pairedIndex = pairedRows[index];
                const secondLine = pairedIndex < 0 ? null : readLine(reading, image.bounds[pairedIndex]);
                let secondPickup = secondLine && secondLine.score >= confirmationFloor
                    ? this.readCandidate(secondLine.text, rows[pairedIndex], track.map, track.stackName, ocrRows[pairedIndex]?.reviewBody) ?? (this.id === 'gcw' ? reviewGcwPickup(secondLine.text) : null) : null;
                const sources = [index, pairedIndex].filter(ri => ri >= 0);
                if (this.id === 'mxdc' && !pickup && !secondPickup && !track.tentative && !track.itemViews?.length && !track.digitVote) {
                    for (const ri of sources) {
                        const result = ri === index ? line : secondLine;
                        if (!result || ocrRows[ri] !== rows[ri] || result.score < .75 || !isExperienceNotice(result.text))
                            continue;
                        const text = result.text.normalize('NFKC').replace(/\s+/gu, ''), at = capturedTimes[ri];
                        const clearFullLine = result.score >= .90
                            && !track.suspicious && !track.lastItem && !track.otherTentative && !track.currencyConflict
                            && !track.uncertainDigits && !track.stackName && !track.hints?.length
                            && track.row.classic?.type !== 'item' && track.row.classic?.type !== 'currency'
                            && sources.every(source => {
                                const type = rows[source].classic?.type;
                                const paired = source === index ? line : secondLine;
                                return type !== 'item' && type !== 'currency' && (!paired || !isPickupLike(paired.text));
                            });
                        if (clearFullLine || track.experienceRead?.text === text && track.experienceRead.at !== at) {
                            track.state = 'done';
                            this.releaseEvidence(track);
                            break;
                        }
                        track.experienceRead = { text, at };
                    }
                    if (track.state === 'done')
                        continue;
                }
                if (this.id === 'mxdc' && sources.some(ri => {
                    const visual = rows[ri]?.classic;
                    const item = ri === index ? pickup : secondPickup;
                    const text = (ri === index ? line : secondLine)?.text.normalize('NFKC');
                    // Check the source text or pixels for a percent glyph. A percent added
                    // by the parser can use ordinary confirmation when the glyph is absent.
                    return visual?.type === 'item' && (hasPercentSuffix(visual) || visual.closed && /[\dA-Z]\d%\)+$/u.test(text ?? '') ||
                        text?.includes('%') && item?.kind === 'item' && item.quantity === 1 && /\d%$/u.test(item.name));
                }))
                    track.percentReview = true;
                if (track.percentReview) {
                    const held = track.percentViews ??= [];
                    for (const ri of sources) {
                        const row = rows[ri].classic, at = capturedTimes[ri];
                        if (row?.type === 'item' && row.closed && row.label && !held.some(v => v.at === at))
                            held.push({ row, at });
                    }
                }
                const agreesWithDigits = exact?.kind === 'mesos' && rows[index].classic?.type === 'currency'
                    && (exact.amount === rows[index].classic?.amount || exact.amount === track.digitVote);
                const strongSingleRead = exact && line && !needsConfirmation
                    && line.score >= (agreesWithDigits ? .65 : this.id === 'gcw' && fixedRows ? .96 : directThreshold);
                let primary = pickup && line && line.score >= confirmationFloor ? pickup : null;
                const earlier = [track.tentative, track.otherTentative];
                if (this.id === 'gcw') {
                    if (!primary && line && line.score >= confirmationFloor) {
                        primary = [secondPickup, ...earlier].find(candidate => corroboratesGcwItem(line.text, candidate)) ?? null;
                    }
                    else if (!secondPickup && secondLine && secondLine.score >= confirmationFloor
                        && corroboratesGcwItem(secondLine.text, primary))
                        secondPickup = primary;
                }
                if (this.id === 'gcw' && fixedRows) {
                    // A retry can supply the exact name and quantity after an earlier
                    // frame misread only the separator. Apply the same check in either order.
                    for (const [candidate, i] of [[primary, index], [secondPickup, pairedIndex]]) {
                        if (candidate?.kind === 'item' && track.gcwReviewLines?.some(previous => previous.at !== capturedTimes[i] && corroboratesGcwItem(previous.text, candidate)))
                            earlier.push(candidate);
                    }
                    if (track.attempts === 1) {
                        for (const [raw, i] of [[line, index], [secondLine, pairedIndex]]) {
                            if (raw && raw.score >= confirmationFloor && raw.text.length <= 128 && isPickupLike(raw.text))
                                (track.gcwReviewLines ??= []).push({ at: capturedTimes[i], text: raw.text });
                        }
                    }
                    else
                        track.gcwReviewLines = undefined;
                }
                const reviewed = [primary, secondPickup].find((value, i) => {
                    const row = rows[i === 0 ? index : pairedIndex]?.classic;
                    if (!row?.label || value?.kind !== 'item' || !row.closed)
                        return false;
                    return this.labels.some(reference => reference.map === track.map && samePickup(reference.pickup, value)
                        && sameClassicLabel(reference.image, row.label, .47));
                });
                const requiresSpellingVote = !this.catalog && [primary, secondPickup, track.tentative].some(candidate => candidate?.kind === 'item' && pickupSpellingCandidates(candidate.name).length > 0);
                const corroborated = [primary, secondPickup].find(candidate => candidate && earlier.some(prior => samePickup(prior, candidate))
                    && !(requiresSpellingVote && candidate.kind === 'item' && pickupSpellingCandidates(candidate.name).length > 0))
                    ?? (primary && samePickup(secondPickup, primary) ? primary : null)
                    ?? (primary && secondPickup && !samePickup(primary, secondPickup) ? null : reviewed ?? null);
                const disagrees = primary && (secondPickup || track.tentative) && !corroborated;
                if (this.id === 'mxdc') {
                    for (const [ri, reading] of [[index, line], [pairedIndex, secondLine]]) {
                        const row = rows[ri]?.classic;
                        if (!row || !reading || reading.score < .66)
                            continue;
                        if (ocrRows[ri]?.reviewBody)
                            continue;
                        const wholeText = classicPickupText(reading.text, row.itemPrefixExtra);
                        const hintName = /^(?:\p{Script=Han}{2}物品)\((\p{Script=Han}{3,24})\)$/u.exec(wholeText)?.[1];
                        const hint = hintName && correctPickupSpelling(hintName);
                        if (!corroborated && hint && row.type === 'item' && row.closed && fitsSingleItem(row, hint.length) && !track.percentReview) {
                            const held = track.hints ??= [], at = capturedTimes[ri];
                            const previous = held.find(v => v.at === at);
                            if (previous && previous.name !== hint)
                                previous.alternatives.push(hint);
                            else if (!previous && held.length < 4) {
                                const cells = nameCells(rows[ri], hint.length);
                                if (cells)
                                    held.push({ at, name: hint, alternatives: [], cells });
                            }
                        }
                        const wholeStack = readWholeStack(reading.text, row);
                        const fixed = ri === index ? exact : secondPickup;
                        const strict = wholeStack ?? parsePickup('mxdc', reading.text) ?? (fixed?.kind === 'item' && /^(?:获取|获得)物品\p{Script=Han}+[）)]$/u.test(reading.text) ? fixed : null);
                        // If OCR omits the closing bracket, only a full read from another frame can confirm the item.
                        const openSingle = /^(?:获取|获得)物品\(\p{Script=Han}+$/u.test(wholeText);
                        const body = readClassicBody(openSingle ? wholeText + ')' : reading.text, row);
                        const item = strict ?? body;
                        if (item?.kind !== 'item')
                            continue;
                        const views = track.itemViews ??= [];
                        const at = capturedTimes[ri];
                        let view = views.find(view => view.at === at);
                        if (!view) {
                            view = { at, row, wholeStack: !!wholeStack, bodyVerified: samePickup(body, item), bodyOnly: !strict, item: { ...item,
                                    quantity: item.quantity === 1 && !row.closed ? null : item.quantity } };
                            views.push(view);
                        }
                        if (strict?.kind === 'item' && !track.percentReview && !track.stackName && reading.score >= .80 &&
                            strict.quantity === 1 && row.type === 'item' && row.closed && fitsSingleItem(row, strict.name.length) &&
                            /^(?:获取|获得)物品\(\p{Script=Han}{2,24}\)$/u.test(wholeText) &&
                            !hasStackUnit(rows[ri])) {
                            if (view.wholeSingle === undefined)
                                view.wholeSingle = strict.name;
                            else if (view.wholeSingle !== strict.name)
                                view.wholeSingle = null;
                        }
                    }
                }
                const retryNameLength = primary?.kind === 'item' ? primary.name.length : 0;
                const verifiedRetry = primary?.kind === 'item' && primary.quantity === 1 && !primary.truncated && samePickup(secondPickup, primary)
                    && earlier.some(prior => samePickup(prior, primary)) && pairedIndex >= 0 && [index, pairedIndex].every(ri => ocrRows[ri] !== rows[ri] && rows[ri]?.classic?.closed && fitsSingleItem(rows[ri].classic, retryNameLength));
                const visualName = track.itemViews && resolveItemName(track.itemViews, track.map, this.labels);
                const corrected = visualName === undefined && verifiedRetry && primary?.kind === 'item' ? primary : visualName;
                if (corrected)
                    this.trace?.({ kind: 'calibration', at: now, sequence: track.sequence, map: track.map, name: corrected.name, reason: 'event' });
                if (!track.stackName && track.map && !corroborated && this.id === 'mxdc') {
                    for (const [ri, text] of [[index, line], [pairedIndex, secondLine]]) {
                        const visual = rows[ri]?.classic;
                        if (!visual || !text || text.score < confirmationFloor)
                            continue;
                        const stem = suspectStackName(visual, parsePickup('mxdc', text.text));
                        if (stem)
                            track.stackName = stackReference(visual, stem, track.map, this.labels) ?? undefined;
                        if (track.stackName)
                            break;
                    }
                }
                const views = track.itemViews ?? [];
                const bodyOnly = views.find(view => view.bodyOnly);
                const agreedBody = bodyOnly && views.some(v => !v.bodyOnly || !track.hints?.some(h => h.at === v.at)) && views.every(view => samePickup(view.item, bodyOnly.item)) &&
                    views.some(view => view.at !== bodyOnly.at && view.bodyVerified) ? bodyOnly.item : null;
                // Without a catalog, the intact name on a separate source frame can confirm a spelling candidate.
                const currentSpellingRead = primary ?? secondPickup;
                const currentSpellingIndex = primary ? index : pairedIndex;
                const currentSpelling = !this.catalog && !track.percentReview && !track.singleQuantityConflict && currentSpellingRead
                    && currentSpellingIndex >= 0 && capturedTimes[currentSpellingIndex] !== track.tentativeAt
                    && track.tentative && track.tentativeAt !== undefined && (track.tentativeConfidence ?? 0) >= .90
                    && (primary ? (line?.score ?? 0) : (secondLine?.score ?? 0)) >= .90
                    ? agreePickupSpelling(track.tentative, currentSpellingRead) : null;
                const pairedSpelling = pairedIndex >= 0 && capturedTimes[pairedIndex] !== capturedTimes[index]
                    && (line?.score ?? 0) >= .90 && (secondLine?.score ?? 0) >= .90
                    ? agreePickupSpelling(primary, secondPickup) : null;
                const spelling = !this.catalog && !track.percentReview && !track.singleQuantityConflict
                    ? pairedSpelling ?? currentSpelling : null;
                let accepted = corrected !== undefined ? corrected : corroborated ?? agreedBody ?? (strongSingleRead && !disagrees ? exact : null);
                if (spelling && !accepted)
                    accepted = spelling;
                const localAmounts = new Map();
                let localAmountConfirmed = false;
                const gcwNames = this.id === 'gcw' && this.catalog && pairedIndex >= 0 && capturedTimes[index] !== capturedTimes[pairedIndex] &&
                    primary?.kind === 'item' && secondPickup?.kind === 'item' && !primary.truncated && !secondPickup.truncated &&
                    primary.quantity !== null && primary.quantity === secondPickup.quantity && primary.name.length >= 3 &&
                    primary.name.length === secondPickup.name.length && [...primary.name].filter((ch, i) => ch !== secondPickup.name[i]).length === 1 &&
                    samePickupRow(rows[index], rows[pairedIndex]) ? [primary, secondPickup] : null;
                // Two reads for each spelling are a tie, regardless of the worker's return order.
                if (gcwNames && gcwNames.every(v => earlier.some(previous => samePickup(previous, v))))
                    accepted = null;
                if (pairedIndex >= 0 && rows[index]?.classic?.type === 'currency' && rows[pairedIndex]?.classic?.type === 'currency') {
                    for (const [signed, unsigned, ri, other] of [[line, secondLine, index, pairedIndex], [secondLine, line, pairedIndex, index]]) {
                        const amount = signed && /^(?:获取|获得)金币\(\+(\d+)\)$/u.exec(signed.text.normalize('NFKC'))?.[1];
                        const otherDigits = unsigned && /^(?:获取|获得)金币\((\d+)\)$/u.exec(unsigned.text.normalize('NFKC'))?.[1];
                        if (!amount || otherDigits !== '1' + amount)
                            continue;
                        track.currencyConflict = true;
                        const value = Number(amount);
                        accepted = signed.score >= confirmationFloor && rows[ri].classic.closed && rows[other].classic.closed
                            && [ri, other].every(i => trackableDigitCount(rows[i], amount.length))
                            && [ri, other].some(i => rows[i].classic.amount === value)
                            && [ri, other].some(i => hasClassicPlus(rows[i]))
                            && [ri, other].every(i => rows[i].classic.amount == null || rows[i].classic.amount === value)
                            ? { kind: 'mesos', amount: value } : null;
                        break;
                    }
                    if (!accepted && !track.currencyConflict && line && secondLine && Math.min(line.score, secondLine.score) >= .75) {
                        // Two damaged prefixes can agree on the complete amount. Require a
                        // physical plus and native digit count on both frames before recovery.
                        // Snow can flip the OCR sign to '-' while the physical plus glyph is intact.
                        const digits = [line, secondLine].map(v => /^(?:\p{Script=Han}取|获得)金[币市带]\(?[+\-]?(\d+)\)?$/u.exec(v.text.normalize('NFKC'))?.[1]);
                        const amount = Number(digits[0]);
                        if (amount > 0 && digits[0] === digits[1] && [index, pairedIndex].every(i => trackableDigitCount(rows[i], digits[0].length) && hasClassicPlus(rows[i])
                            && (rows[i].classic.amount == null || rows[i].classic.amount === amount)))
                            accepted = { kind: 'mesos', amount };
                    }
                    if (this.id === 'mxdc' && !accepted && capturedTimes[index] !== capturedTimes[pairedIndex] &&
                        (rows[index].linesBelow !== rows[pairedIndex].linesBelow || !samePixelBand(rows[index].pixels, rows[pairedIndex].pixels))) {
                        for (const ri of [index, pairedIndex]) {
                            const vote = reviewClassicAmount(rows[ri]);
                            if (vote)
                                localAmounts.set(ri, vote);
                        }
                        const amount = localAmounts.get(index)?.amount;
                        if (amount && localAmounts.get(pairedIndex)?.amount === amount &&
                            [index, pairedIndex].every(ri => {
                                const v = rows[ri].classic.amount;
                                const full = ri === index ? line : secondLine;
                                const digits = full?.text.normalize('NFKC').match(/\d+/gu)?.join('');
                                return (v == null || v === amount) && (!digits || !trackableDigitCount(rows[ri], digits.length) || Number(digits) === amount);
                            })) {
                            accepted = { kind: 'mesos', amount };
                            localAmountConfirmed = true;
                        }
                        if (!accepted && line && secondLine && Math.min(line.score, secondLine.score) >= confirmationFloor) {
                            // A damaged prefix can leave an intact signed amount. Both reads must
                            // agree with the tray geometry, plus at least one independent glyph read.
                            const texts = [line, secondLine].map(result => result.text.normalize('NFKC'));
                            const signed = texts.map(text => /^\p{Script=Han}{2,5}\(?[+\-]([1-9]\d{0,8})\)$/u.exec(text)?.[1]);
                            const digits = signed[0];
                            if (digits && digits === signed[1] && texts.some(text => /^(?:获取|获得)|金[币市]/u.test(text)) &&
                                !texts.some(text => /经验|物品|道具/u.test(text))
                                && sources.every(ri => rows[ri].classic.closed && trackableDigitCount(rows[ri], digits.length)
                                    && hasClassicPlus(rows[ri]))) {
                                const values = sources.flatMap(ri => [rows[ri].classic.amount, localAmounts.get(ri)?.amount]).filter(value => value != null);
                                if (localAmounts.size && values.length && values.every(value => value === Number(digits))) {
                                    accepted = { kind: 'mesos', amount: Number(digits) };
                                    localAmountConfirmed = true;
                                }
                            }
                        }
                    }
                }
                const splitTexts = new Map();
                const bodyNames = new Map();
                let verifiedSingle = false;
                let categorySingle = false;
                if (bodyOffsets.has(index) && bodyOffsets.has(pairedIndex)) {
                    const categoryVotes = [];
                    const votes = sources.map(ri => {
                        const offset = bodyOffsets.get(ri);
                        const texts = [offset, offset + 1].map(j => readLine(reading, image.bounds[j]));
                        splitTexts.set(ri, { nameText: texts[0]?.text, enhancedNameText: texts[1]?.text });
                        if (texts[0] && texts[0].score >= confirmationFloor)
                            bodyNames.set(ri, texts[0].text);
                        const hint = track.hints?.find(h => h.at === capturedTimes[ri]);
                        if (hint) {
                            for (const v of texts) {
                                const name = v?.text.normalize('NFKC').replace(/^[（(]|[）)]$/gu, '');
                                if (v && v.score >= .60 && name?.length === hint.name.length && /^\p{Script=Han}+$/u.test(name))
                                    hint.alternatives.push(correctPickupSpelling(name));
                            }
                        }
                        return texts.flatMap((v, crop) => {
                            const item = v && v.score >= .82 ? this.readCandidate(v.text, rows[ri], track.map, undefined, 'single') : null;
                            const visual = rows[ri].classic;
                            const full = ri === index ? line : secondLine;
                            if (crop === 0 && item?.kind === 'item' && visual.itemPrefixExtra && visual.closed && fitsSingleItem(visual, item.name.length)
                                && full && full.score >= .80
                                && /^获得物品[(【]?\p{Script=Han}+[)】]?$/u.test(classicPickupText(full.text, visual.itemPrefixExtra))
                                && (samePickup(parsePickup('mxdc', full.text), item)
                                    || samePickup(parsePickup('mxdc', '获取物品(' + item.name + ')'), item))
                                && !hasStackUnit(rows[ri])) {
                                categoryVotes.push({ at: capturedTimes[ri], item });
                            }
                            return item && item.kind === 'item' ? [{ item, crop, at: capturedTimes[ri] }] : [];
                        });
                    });
                    const names = new Set(votes.flat().map(v => v.item.name));
                    const result = votes[0]?.map(v => v.item).find(v => votes[1]?.some(other => samePickup(v, other.item)));
                    // Prefer two independent shadow-crop reads over a snowy color-body conflict.
                    const shadow = votes.map(list => list.filter(v => v.crop === 1));
                    const shadowAgreed = shadow[0]?.find(v => shadow[1]?.some(other => samePickup(v.item, other.item)
                        && v.at !== other.at && fitsSingleItem(rows[index].classic, v.item.name.length)))?.item;
                    const categoryItem = confirmCategorySingle(categoryVotes);
                    if (categoryItem || result && names.size === 1 && track.itemViews?.some(v => samePickup(v.item, result))
                        || shadowAgreed) {
                        accepted = categoryItem ?? (result && names.size === 1 ? result : null) ?? shadowAgreed;
                        categorySingle = !!categoryItem;
                        verifiedSingle = true;
                        track.nameDecision = { source: 'body' };
                    }
                }
                if (amountOffsets.size && track.currencyConflict && !localAmountConfirmed) {
                    const amounts = sources.map(ri => {
                        const offset = amountOffsets.get(ri);
                        const tails = offset === undefined ? [] : [offset, offset + 1].map(i => readLine(reading, image.bounds[i]));
                        splitTexts.set(ri, { tailText: tails.map(v => v?.text).join(' / ') });
                        const full = ri === index ? line : secondLine;
                        const signed = full && full.score >= .75 && /金[币市]\(\+([1-9]\d*)\)$/u.exec(full.text.normalize('NFKC'))?.[1];
                        const digits = tails.flatMap(t => t && t.score >= .66 && /^[1-9]\d{0,8}$/u.test(t.text) ? [t.text] : []);
                        const values = [...digits, signed || undefined, track.signedAmounts?.get(capturedTimes[ri])?.toString()]
                            .filter((v) => !!v && trackableDigitCount(rows[ri], v.length));
                        return offset !== undefined && values.length && values.every(v => v === values[0]) ? Number(values[0]) : null;
                    });
                    const strong = sources.some(ri => {
                        if (track.signedAmounts?.get(capturedTimes[ri]) === amounts[0])
                            return true;
                        const offset = amountOffsets.get(ri);
                        return offset !== undefined && [offset, offset + 1].some(i => {
                            const result = readLine(reading, image.bounds[i]);
                            return result && result.text === String(amounts[0]) && result.score >= .9;
                        });
                    });
                    accepted = strong && amounts.length === 2 && amounts[0] && amounts[0] === amounts[1]
                        ? { kind: 'mesos', amount: amounts[0] } : null;
                }
                const fields = sources.map(ri => {
                    const offset = fieldOffsets.get(ri);
                    if (offset === undefined)
                        return null;
                    const body = readLine(reading, image.bounds[offset]), tail = readLine(reading, image.bounds[offset + 1]);
                    if (this.feedback)
                        splitTexts.set(ri, { nameText: body?.text.slice(0, 160), tailText: tail?.text.slice(0, 160) });
                    const whole = ri === index ? line : secondLine;
                    return readStackFields(body && body.score >= confirmationFloor ? body.text : '', tail && tail.score >= confirmationFloor ? tail.text : '', rows[ri].classic, whole && whole.score >= confirmationFloor ? whole.text : '');
                });
                const [a, b] = fields;
                let confirmedFields = false;
                if (a?.name && b?.name === a.name && capturedTimes[index] !== capturedTimes[pairedIndex] &&
                    corrected !== null && (!accepted || (accepted.kind === 'item' && accepted.name === a.name))) {
                    const amounts = [primary, secondPickup, ...earlier, accepted].flatMap(v => v?.kind === 'item' && v.name === a.name && v.quantity !== null ? [v.quantity] : []);
                    const bothRead = a.quantity !== null && b.quantity !== null;
                    if (bothRead || (a.unit && b.unit && a.digits !== b.digits)) {
                        const quantity = bothRead && a.quantity === b.quantity && amounts.every(n => n === a.quantity) ? a.quantity : null;
                        accepted = { kind: 'item', name: a.name, quantity, truncated: false };
                        confirmedFields = true;
                    }
                }
                const stackVotes = views.filter(v => v.wholeStack);
                const first = stackVotes[0];
                if (first && stackVotes.length >= 2 && stackVotes.every(v => v.item.name === first.item.name)) {
                    const agrees = stackVotes.every(v => v.item.quantity === first.item.quantity)
                        && fields.every(f => f?.quantity == null || f.quantity === first.item.quantity);
                    accepted = { ...first.item, quantity: agrees ? first.item.quantity : null };
                    confirmedFields = true;
                }
                let verifiedTemplate = false;
                if (track.percentReview) {
                    const bodyVotes = [];
                    for (const ri of sources) {
                        const offsets = percentOffsets.get(ri);
                        if (!offsets)
                            continue;
                        for (const kind of ['color', 'enhanced']) {
                            if (offsets[kind] < 0)
                                continue;
                            const line = readLine(reading, image.bounds[offsets[kind]]);
                            if (!line)
                                continue;
                            if (this.feedback)
                                splitTexts.set(ri, { ...splitTexts.get(ri),
                                    [kind === 'color' ? 'nameText' : 'enhancedNameText']: line.text.slice(0, 160) });
                            if (line.score < confirmationFloor)
                                continue;
                            const item = this.readCandidate(line.text, rows[ri], track.map, undefined, 'percent');
                            if (item)
                                bodyVotes.push({ item, at: capturedTimes[ri], enhanced: kind === 'enhanced' });
                        }
                    }
                    const matches = bodyVotes.filter(b => views.some(v => v.at !== b.at && samePickup(v.item, b.item)));
                    verifiedTemplate = matches.length > 0 && matches.every(b => samePickup(b.item, matches[0].item));
                    const enhanced = bodyVotes.filter(b => b.enhanced);
                    const bothEnhanced = enhanced.length === 2 && enhanced[0].at !== enhanced[1].at
                        && samePickup(enhanced[0].item, enhanced[1].item);
                    // With no legible whole percentage, two independent enhanced bodies can settle just this event.
                    const colors = bodyVotes.filter(b => !b.enhanced);
                    const unanimousBodies = bothEnhanced && colors.length === 2 && colors.every(b => samePickup(b.item, enhanced[0].item));
                    const contested = bothEnhanced && verifiedTemplate && !samePickup(enhanced[0].item, matches[0].item)
                        && colors.some(b => samePickup(b.item, enhanced[0].item));
                    if (contested)
                        verifiedTemplate = false;
                    const independentBodies = unanimousBodies || bothEnhanced && !views.some(v => v.item.name.endsWith('%') && v.item.quantity === 1);
                    accepted = verifiedTemplate ? matches[0].item : independentBodies ? enhanced[0].item : null;
                    if (accepted)
                        track.nameDecision = { source: 'body' };
                }
                if (accepted?.kind === 'item' && !track.nameDecision && (corrected || agreedBody || confirmedFields && !first)) {
                    track.nameDecision = { source: 'body' };
                }
                const shortReads = new Map();
                if (this.id === 'mxdc' && this.catalog && !track.percentReview) {
                    for (const ri of sources) {
                        const text = (ri === index ? line : secondLine)?.text.normalize('NFKC').replace(/\s+/gu, '');
                        const hint = text?.match(/[(【]+\p{Script=Han}{2}([1-9]\d{0,6})个[)】]+/u);
                        const digits = hint?.[1]?.length ?? track.shortStackDigits;
                        if (!digits)
                            continue;
                        const offset = shortOffsets.get(ri);
                        const crop = offset === undefined ? shortStackNameCrop(rows[ri], digits) : ocrRows[offset];
                        if (!crop)
                            continue;
                        track.shortStackDigits = digits;
                        const cells = nameCells(rows[ri], 2, true);
                        if (!cells)
                            continue;
                        const sourceAt = capturedTimes[ri];
                        const read = offset === undefined ? null : readLine(reading, image.bounds[offset]);
                        const nameText = read?.text.normalize('NFKC').trim();
                        if (nameText)
                            shortReads.set(ri, nameText);
                        const view = { sourceAt, cells, nameText: read && read.score >= .82 && nameText && /^\p{Script=Han}{2}$/u.test(nameText) ? correctPickupSpelling(nameText) : undefined };
                        track.shortViews = [...(track.shortViews ?? []).filter(v => v.sourceAt !== sourceAt), view].slice(-2);
                        if (this.feedback)
                            track.shortFrames = [...(track.shortFrames ?? []).filter(f => f.sourceAt !== sourceAt), feedbackFrame(crop, sourceAt)].slice(-2);
                    }
                }
                if (this.id === 'mxdc' && this.catalog && sources.some(ri => rows[ri].classic?.type === 'item' &&
                    /(?:\d+\s*个|[%％])/u.test((ri === index ? line : secondLine)?.text ?? '')))
                    track.singleQuantityConflict = true;
                if (this.id === 'mxdc' && this.catalog && !track.percentReview && !track.stackName && !track.shortStackDigits && !track.singleQuantityConflict &&
                    !views.some(v => v.wholeStack || (v.item.quantity ?? 1) > 1)) {
                    const units = !accepted && track.tentative && !track.otherTentative ? [] : undefined;
                    let retry;
                    for (const ri of sources) {
                        const result = ri === index ? line : secondLine;
                        if (!result || result.score < confirmationFloor || ocrRows[ri]?.reviewBody)
                            continue;
                        const read = singleRead(rows[ri], capturedTimes[ri], result.text, bodyNames.get(ri), units);
                        if (!read)
                            continue;
                        const reads = track.singleReads ??= [];
                        const previous = reads.find(r => r.at === read.at && r.observed === read.observed);
                        if (previous) {
                            previous.body ??= read.body;
                            previous.whole ||= read.whole;
                        }
                        else if (reads.length < 8) {
                            reads.push(read);
                            retry = read;
                        }
                    }
                    const prior = track.tentative;
                    if (units?.[0] && retry && prior?.kind === 'item' && prior.quantity === 1 && !prior.truncated &&
                        track.tentativeAt !== undefined && (track.tentativeConfidence ?? 0) >= .80 &&
                        views.some(v => v.at === track.tentativeAt && !v.bodyOnly && v.item.name === prior.name) &&
                        !fields.some(f => f?.unit || f?.digits || f?.bodyDigits) &&
                        !sources.some(ri => /[\d%％]/u.test(splitTexts.get(ri)?.enhancedNameText ?? ''))) {
                        checkDisputedUnit(retry, units[0], prior.name, track.tentativeAt);
                    }
                    const acceptedName = accepted?.kind === 'item' ? accepted.name : undefined;
                    if (acceptedName && !categorySingle && !spelling && track.singleReads?.some(r => r.whole && r.observed !== acceptedName))
                        accepted = null;
                }
                else
                    track.singleReads = undefined;
                const reason = accepted ? undefined : corrected === null || track.percentReview && track.attempts >= 2 ? 'name conflict' : !pickup ? 'unparsed' : !primary ? 'low confidence' : 'no corroborating view';
                if (this.feedback)
                    (track.reviews ??= []).push({ at: now, reason,
                        ...(rows[index]?.classic?.type === 'currency' && { queueAgeMs: Math.max(0, now - track.firstAt) }), sources: sources.map((ri, i) => {
                            const result = i === 0 ? line : secondLine, candidate = i === 0 ? primary : secondPickup;
                            const row = rows[ri], currency = row.classic?.type === 'currency';
                            return { sourceAt: capturedTimes[ri], slot: row.linesBelow, text: result?.text.slice(0, 160) ?? null, ...splitTexts.get(ri), shortNameText: shortReads.get(ri),
                                name: fields[i]?.name ?? (candidate?.kind === 'item' ? candidate.name : undefined),
                                digits: fields[i]?.digits ?? (currency ? result?.text.match(/\d+/gu)?.join('') : candidate?.kind === 'item' && candidate.quantity !== null ? String(candidate.quantity) : undefined),
                                ...(currency ? { glyphAmount: row.classic.amount, plusGlyph: hasClassicPlus(row),
                                    localAmount: localAmounts.get(ri)?.amount, digitRect: localAmounts.get(ri)?.rect } : {}),
                                unit: fields[i]?.unit, closed: rows[ri]?.classic?.closed, confidence: result?.score };
                        }) });
                this.trace?.({ kind: 'review', at: now, sequence: track.sequence, text: line?.text ?? null,
                    alternate: secondLine?.text ?? null, parsed: Boolean(pickup || secondPickup), accepted: Boolean(accepted), confidence: line?.score, requiredConfidence: confirmationFloor,
                    fields: this.id !== 'mxdc' ? undefined : sources.map((ri, i) => {
                        const field = fields[i], candidate = i === 0 ? primary : secondPickup;
                        const text = i === 0 ? line?.text : secondLine?.text;
                        return { sourceAt: capturedTimes[ri], split: Boolean(field), closed: rows[ri]?.classic?.closed ?? false,
                            name: field ? Boolean(field.name) : candidate?.kind === 'item',
                            bodyDigits: field?.bodyDigits, digits: field ? field.digits : text?.match(/(\d+)\s*个/u)?.[1] ?? null,
                            unit: field ? field.unit : /个\s*[）)]*\s*$/u.test(text ?? '') };
                    }),
                    reason });
                if (accepted) {
                    if (accepted.kind === 'item' && accepted.quantity === 1 && !accepted.truncated) {
                        const matchingViews = views.filter(v => samePickup(v.item, accepted) && v.row.closed && v.row.label &&
                            v.row.itemSpan !== undefined && Math.abs(v.row.itemSpan - singleItemWidth(accepted.name)) <= 5);
                        if (track.percentReview ? verifiedTemplate : corroborated && corrected === undefined && matchingViews.length >= 2) {
                            track.templateRows = matchingViews.slice(-2).map(v => v.row);
                        }
                    }
                    track.pickup = accepted;
                    track.corroborated = Boolean(corroborated || spelling || agreedBody || confirmedFields || verifiedSingle || localAmountConfirmed);
                    const evidenceIndex = samePickup(primary, accepted) ? index : pairedIndex;
                    const evidenceAt = capturedTimes[evidenceIndex];
                    const evidenceSlot = rows[evidenceIndex]?.linesBelow;
                    if ((corroborated || spelling || categorySingle || confirmedFields || localAmountConfirmed) && evidenceAt !== undefined && evidenceSlot !== undefined) {
                        track.confirmedSlot = { at: evidenceAt, below: evidenceSlot };
                    }
                    if (this.id === 'gcw' && fixedRows) {
                        track.pickupAt = evidenceAt;
                    }
                    track.state = 'done';
                }
                else if (track.attempts === 1 && sources.length === 2 && sources.every(ri => rows[ri]?.classic?.type === 'currency' && hasClassicPlus(rows[ri]))
                    && line?.text.match(/\d+/u)?.[0] !== secondLine?.text.match(/\d+/u)?.[0]) {
                    // Both source frames were already acquired. Re-read their digit regions even if the row has scrolled off.
                    track.currencyConflict = track.suspicious = true;
                    track.signedAmounts = new Map();
                    for (const ri of sources) {
                        const full = ri === index ? line : secondLine;
                        const signed = full && full.score >= .75 && /金[币市]\(\+([1-9]\d*)\)$/u.exec(full.text.normalize('NFKC'))?.[1];
                        if (signed && trackableDigitCount(rows[ri], signed.length))
                            track.signedAmounts.set(capturedTimes[ri], Number(signed));
                    }
                    track.best = rows[pairedIndex];
                    track.bestAt = capturedTimes[pairedIndex];
                    track.alternate = { row: rows[index], at: capturedTimes[index] };
                    track.state = 'pending';
                    track.retryUntil = now + (performance.now() - startedAt) + RETRY_WINDOW_MS;
                }
                else if (gcwNames && track.attempts >= 2) {
                    const review = {};
                    track.gcwReview = review;
                    this.deferItem(track, now);
                    void Promise.all(gcwNames.map(v => this.catalog.lookup(v.name, track.map))).then(matches => {
                        if (!this.deferred.includes(track))
                            return;
                        const exact = matches.findIndex(m => m.exact);
                        if (exact < 0 || matches[1 - exact]?.exact || !matches[exact]?.name || matches[1 - exact]?.name !== matches[exact].name)
                            return;
                        review.confirmed = { ...gcwNames[exact], name: matches[exact].name };
                        this.reviewDeferred(this.lastSample ?? now);
                    }).catch(() => { });
                }
                else if ((corrected === null || track.singleReads?.length || track.percentViews?.length || (track.hints?.length ?? 0) >= 2) && track.attempts >= 2) {
                    this.deferItem(track, now);
                }
                else if (track.currencyConflict || corrected === null || bodyOnly || track.stackName || pickup || secondPickup || !line || isPickupLike(line.text) || track.tentative || rows[index].classic?.type === 'item') {
                    track.suspicious = Boolean(rows[index].classic?.type === 'item' || bodyOnly || pickup || secondPickup || (line && isPickupLike(line.text))) || track.suspicious;
                    if (track.attempts === 1) {
                        track.tentative = primary ?? secondPickup ?? undefined;
                        const tentativeIndex = primary ? index : secondPickup ? pairedIndex : -1;
                        track.tentativeAt = tentativeIndex >= 0 ? capturedTimes[tentativeIndex] : undefined;
                        track.tentativeConfidence = primary ? line?.score : secondLine?.score;
                        if (primary && secondPickup && !samePickup(primary, secondPickup))
                            track.otherTentative = secondPickup;
                    }
                    if (track.attempts >= 2) {
                        const candidates = [primary, secondPickup, track.tentative, track.otherTentative]
                            .filter((value) => value?.kind === 'item');
                        const first = candidates[0];
                        if (rows[index].classic?.type === 'item' && first && candidates.every(value => value.name === first.name && value.truncated === first.truncated)
                            && !track.percentReview && candidates.some(value => value.quantity !== first.quantity)) {
                            track.pickup = { ...first, quantity: null };
                            track.state = 'done';
                        }
                        else if (track.stackName && !candidates.some(value => value.name !== track.stackName)) {
                            track.pickup = { kind: 'item', name: track.stackName, truncated: false, quantity: null };
                            track.state = 'done';
                        }
                        else if (track.suspicious)
                            this.discard(track, now, disagrees || track.otherTentative ? 'ambiguous' : 'unreadable');
                        else
                            track.state = 'done';
                    }
                    else {
                        track.state = 'pending';
                        if (!track.best && sources.length === 2 && (track.hints?.length ?? 0) >= 2) {
                            track.best = rows[pairedIndex];
                            track.bestAt = capturedTimes[pairedIndex];
                            track.alternate = { row: rows[index], at: capturedTimes[index] };
                        }
                        if (track.suspicious && track.best) {
                            track.retryUntil = now + (performance.now() - startedAt) + RETRY_WINDOW_MS;
                        }
                    }
                }
                else
                    track.state = 'done';
                if (track.state === 'done') {
                    track.gcwReviewLines = undefined;
                    this.releaseEvidence(track);
                }
            }
            this.commit();
        }).catch(() => {
            if (revision !== this.revision)
                return;
            for (const track of batch)
                if (track.state === 'reading')
                    this.discard(track, now, 'unreadable');
            this.commit();
        }).finally(() => { this.flight = null; });
        return true;
    }
    readCandidate(text, row, map, stackName, reviewBody) {
        if (stackName) {
            const digits = /^\s*(\d+)\s*个[）)]*\s*$/u.exec(text)?.[1];
            const quantity = Number(digits);
            const expected = 61 + stackName.length * 12 + 15 + (digits?.length ?? 0) * 7;
            if (!row.classic?.closed || row.classic.itemSpan === undefined || Math.abs(row.classic.itemSpan - expected) > 5
                || !Number.isSafeInteger(quantity) || quantity < 1)
                return null;
            return { kind: 'item', name: stackName, quantity, truncated: false };
        }
        let pickup = parsePickup(this.id, text);
        const visual = row.classic;
        if (visual?.type === 'item' && !reviewBody) {
            const stack = readWholeStack(text, visual);
            if (stack)
                return stack;
        }
        if (visual && reviewBody) {
            const body = text.normalize('NFKC').trim().replace(/^\(/u, '');
            const name = reviewBody === 'percent' ? body.replace(/%\)?$/u, '').replace(/(\p{Script=Han})\)(?=\p{Script=Han})/u, '$1') : body.replace(/\)$/u, '');
            if (reviewBody === 'single' ? !/^\p{Script=Han}+$/u.test(name) : !/^\p{Script=Han}+\d{1,3}$/u.test(name))
                return null;
            return readClassicBody('获取物品(' + name + (reviewBody === 'percent' ? '%' : '') + ')', visual);
        }
        if (visual && hasPercentSuffix(visual) && !/[%％]/u.test(text)) {
            return null;
        }
        if (visual && this.id === 'mxdc' && /[％%][)）]{1,2}$/u.test(text) && /^(?:获取|获得)物品/u.test(text)) {
            const body = readClassicBody(text, visual);
            if (body)
                return body;
            if (pickup?.kind === 'item' && pickup.quantity === 1)
                return { ...pickup, quantity: null };
        }
        if (visual && suspectStackName(visual, pickup))
            return null;
        if (!pickup && visual?.type === 'item' && visual.closed && /\d+个[）)]{2}$/u.test(text)) {
            pickup = parsePickup(this.id, text.slice(0, -1));
        }
        // An intact fixed-width item can have OCR bracket substitutions on both source frames.
        if (!pickup && this.id === 'mxdc' && visual?.type === 'item' && visual.closed) {
            const name = /^(?:获取|获得)物品[《【(（]?(\p{Script=Han}+)[》】)）]$/u.exec(text.trim())?.[1];
            if (name && fitsSingleItem(visual, name.length))
                pickup = { kind: 'item', name: correctPickupSpelling(name), truncated: false, quantity: 1 };
        }
        if (visual?.type === 'item' && visual.itemSpan !== undefined && pickup?.kind === 'item' && pickup.quantity
            && /\d+\s*个[）)]+$/u.test(text) && /^\p{Script=Han}+$/u.test(pickup.name)) {
            const expected = 76 + pickup.name.length * 12 + String(pickup.quantity).length * 7;
            if (Math.abs(visual.itemSpan - expected - 12) <= 5) {
                const full = stackReference(visual, pickup.name, map, this.labels);
                return full ? { ...pickup, name: full } : null;
            }
        }
        if (!visual)
            return pickup;
        if (visual.type === 'currency' && !pickup) {
            const numbers = text.normalize('NFKC').match(/\d+/gu);
            const digits = numbers?.length === 1 ? numbers[0] : '';
            const amount = Number(digits);
            const wording = text.normalize('NFKC').replace(/\s+/gu, '');
            const intactDigits = /^(?:获取|获得)金[币市][(【]?[+t](\d+)[)】]+$/u.exec(wording);
            if (amount > 0 && Number.isSafeInteger(amount) && /金[币市]/u.test(wording)
                && (amount === visual.amount || intactDigits && visual.closed && trackableDigitCount(row, digits.length))) {
                return { kind: 'mesos', amount };
            }
        }
        if (!pickup)
            return null;
        if (visual.type === 'unread' && pickup.kind === 'item' && pickup.quantity === 1)
            return { ...pickup, quantity: null };
        if (pickup.kind === 'item' && row.classic.type === 'item' && pickup.quantity === 1 && /^\p{Script=Han}+$/u.test(pickup.name)) {
            const nativeWidth = row.pixels.width / row.classic.scale - 4 - (row.classic.itemPrefixExtra ?? 0);
            // Normalize the width to the classic prefix before checking the name.
            if (Math.abs(nativeWidth - (61 + [...pickup.name].length * 12)) > 8)
                return null;
        }
        if (pickup.kind === 'item' && pickup.quantity === 1 && !row.classic.closed)
            return { ...pickup, quantity: null };
        return pickup;
    }
    waitForCurrent() { return this.flight ?? Promise.resolve(); }
    async waitForCatalog(finishAt) {
        if (finishAt !== undefined) {
            for (const track of this.queue) {
                if (track.state === 'pending' && track.singleReads?.length)
                    this.deferItem(track, finishAt);
            }
            this.commit();
        }
        await Promise.all([...this.deferred, ...this.admitted.map(entry => entry.track)].map(track => track.catalogPending));
    }
    gap(reason, startedAt, endedAt) {
        this.reportIssue(reason, startedAt, endedAt, endedAt);
        this.totals.gap({ reason, startedAt, endedAt });
        this.changed();
    }
    cancellation = 0;
    cancelPending() {
        this.cancellation++;
        this.queue.length = 0;
        this.deferred.length = 0;
        this.admitted.length = 0;
        this.uncertainScroll = null;
        this.reset(Date.now(), 'capture');
    }
    reset(at, reason) {
        this.trace?.({ kind: 'continuity', at, action: 'reset: ' + (reason ?? 'end') });
        this.revision++;
        this.reanchor();
        for (const track of this.queue) {
            if (track.state !== 'done')
                this.discard(track, at, reason ?? (track.attempts ? 'unreadable' : 'ocr-wait'));
        }
        this.commit();
        this.reviewDeferred(at, true);
        this.context++;
        this.labels.length = 0;
        if (reason === 'capture') {
            this.map = null;
            this.mapSince = this.mapAt = -Infinity;
        }
        this.admitted.length = 0;
    }
    reanchor(at) {
        this.breakMapContinuity();
        if (at !== undefined)
            this.trace?.({ kind: 'continuity', at, action: 'location changed' });
        this.samplingIdle = false;
        this.trayBackground = null;
        this.gcwInk = undefined;
        this.lastSample = null;
        // A changed crop breaks row alignment. Its already captured pixels still belong to this source.
        this.settleScroll();
        this.placement++;
        if (!this.map) {
            this.context++;
            for (let i = this.labels.length - 1; i >= 0; i--)
                if (!this.labels[i].map)
                    this.labels.splice(i, 1);
        }
        this.lastTray = undefined;
        this.pendingClassic = null;
        this.active = false;
        this.visible = [];
        this.occluded = [];
        this.blankSince = null;
    }
    makeTrack(row, at, baseline, insertion = false) {
        baseline ||= row.classic?.type === 'other' || row.classic?.type === 'experience';
        const track = { continuity: this.continuity, context: this.context, map: at >= this.mapSince ? this.map : null, row: signature(row), lastAt: at, firstAt: at, best: baseline ? null : row, bestAt: at,
            insertion, firstSlot: row.linesBelow, lastAttemptAt: -Infinity, alternate: null, reserve: null, attempts: 0, sightings: 1, placement: this.placement,
            sequence: baseline ? 0 : ++this.sequence, state: baseline ? 'done' : 'pending' };
        if (!baseline && this.samplingMap) {
            const run = this.mapRun;
            if (run && run.from <= at && at <= run.through)
                track.mapRun = run;
            // Live OCR may already have confirmed a map whose name strip cannot be sampled.
            // Retroactive attribution always requires the pickup and OCR to share a visible run.
            track.catalogMap = track.mapRun?.map ?? (!run && this.lastConfirmedMap === track.map ? track.map : null);
        }
        if (row.classic?.label) {
            track.lastItem = row.classic;
            track.lastItemAt = at;
        }
        if (!baseline) {
            this.trace?.({ kind: 'candidate', at, sequence: track.sequence, visualType: row.classic?.type, slot: row.linesBelow });
            this.queue.push(track);
            this.voteAmount(track, row, at);
        }
        return track;
    }
    voteAmount(track, row, at) {
        if (row.classic?.type !== 'currency' || track.state === 'done')
            return;
        const amount = row.classic.amount;
        if (!amount) {
            track.uncertainDigits = true;
            return;
        }
        if (track.digitVote !== amount) {
            if (track.digitVote !== undefined)
                track.uncertainDigits = true;
            track.digitVote = amount;
            track.digitSlot = row.linesBelow;
            track.digitAt = at;
            return;
        }
        // After a weak or conflicting read, the same stationary pixels cannot settle the digit.
        if (track.digitAt !== at && (!track.uncertainDigits || row.linesBelow !== track.digitSlot)) {
            track.pickup = { kind: 'mesos', amount };
            if (this.feedback && this.digitSamples++ % 128 === 0)
                track.feedbackFrames = [feedbackFrame(row, at)];
            track.corroborated = true;
            track.state = 'done';
            this.releaseEvidence(track);
        }
        track.digitAt = at;
    }
    retainView(track, row, capturedAt) {
        if (track.state !== 'done' && capturedAt !== track.lastAttemptAt) {
            const disputedEnglish = this.id === 'gcw' && this.catalog && track.otherTentative?.kind === 'item';
            const keepAlternate = this.keepsSecondFrame && (track.attempts === 0 || track.attempts === 1 && (row.classic || disputedEnglish || this.id === 'gcw' && row.linesBelow !== undefined));
            if (!track.best || this.preferView(row, track.best)) {
                if (keepAlternate && track.best) {
                    this.retainAlternate(track, { row: track.best, at: track.bestAt });
                }
                track.best = row;
                track.bestAt = capturedAt;
            }
            else if (keepAlternate) {
                this.retainAlternate(track, { row, at: capturedAt });
            }
        }
    }
    preferView(candidate, current) {
        if (this.id === 'mxdc' && (candidate.classic?.type === 'currency' || current.classic?.type === 'currency') &&
            [candidate, current].every(row => row.classic?.type === 'currency' || row.classic?.type === 'unread')) {
            const rank = (row) => row.classic?.type === 'currency' ? 1 + Number(row.classic.closed) + Number(row.classic.amount != null) : 0;
            const difference = rank(candidate) - rank(current);
            if (difference)
                return difference > 0;
        }
        return candidate.quality > current.quality;
    }
    retainAlternate(track, view) {
        const alternate = track.alternate;
        if (!alternate || this.preferView(view.row, alternate.row)) {
            track.alternate = view;
            if (alternate)
                track.reserve = alternate;
        }
        else if (!track.reserve || this.preferView(view.row, track.reserve.row))
            track.reserve = view;
    }
    discard(track, at, reason) {
        this.trace?.({ kind: 'discard', at, firstAt: track.firstAt, attempts: track.attempts, sequence: track.sequence, reason });
        this.reportIssue(reason, track.firstAt, Math.max(track.firstAt, Math.min(track.lastAt, at)), at, track);
        track.hints = undefined;
        track.singleReads = undefined;
        track.state = 'done';
        this.releaseEvidence(track);
        this.totals.gap({ reason, startedAt: track.firstAt, endedAt: Math.max(track.firstAt, Math.min(track.lastAt, at)) });
    }
    releaseEvidence(track) {
        track.best = null;
        track.alternate = null;
        track.reserve = null;
    }
    reportIssue(reason, startedAt, endedAt, decidedAt, track, item, context) {
        if (!this.feedback)
            return;
        const reviews = track?.reviews ?? [];
        const counts = [...new Set(reviews.flatMap(review => review.sources.flatMap(s => s.digits && (!item || s.name === item) ? [s.digits] : [])))];
        const last = reviews.at(-1);
        let detail = last?.reason;
        if (track?.currencyConflict || counts.length > 1 && item)
            detail = 'digits conflict';
        else if (last?.sources.length && last.sources.every(s => s.closed === false))
            detail = 'right edge';
        else if (last?.sources.length && last.sources.every(s => s.tailText && /\d/u.test(s.tailText) && s.unit === false))
            detail = 'unit missing';
        const issue = { id: crypto.randomUUID(), sequence: track?.sequence ?? null, reason, startedAt, endedAt,
            decidedAt, attempts: track?.attempts ?? 0, detail, item, counts,
            ...(track?.best?.classic?.type === 'currency' && reason === 'ocr-wait' && { queueAgeMs: decidedAt - track.firstAt }) };
        this.totals.issue(issue);
        const frames = context ?? track?.feedbackFrames ?? (track?.best ? [feedbackFrame(track.best, track.bestAt),
            ...(track.best.classic?.type === 'currency' && track.alternate && track.alternate.at !== track.bestAt
                ? [feedbackFrame(track.alternate.row, track.alternate.at)] : [])] : []);
        this.feedback({ issue, reviews, frames });
        if (track) {
            track.feedbackFrames = undefined;
            track.reviews = undefined;
        }
        return issue.id;
    }
    deferItem(track, at) {
        if (!track.gcwReview && !track.singleReads?.length && !track.itemViews?.length && !track.percentViews?.length && !track.hints?.length) {
            this.discard(track, at, 'ambiguous');
            return;
        }
        track.state = 'done';
        this.releaseEvidence(track);
        this.trace?.({ kind: 'calibration', at, sequence: track.sequence, map: track.map, name: null, reason: 'deferred' });
        this.deferred.push(track);
        this.totals.reserve(track.sequence);
        if (track.singleReads?.length && this.catalog) {
            const map = track.mapRun?.map ?? (track.catalogMap === undefined ? track.map : track.catalogMap);
            this.reviewSingleTrack(track, map, at);
            this.reviewDeferred(at);
            return;
        }
        const hints = track.hints ?? [];
        const views = track.itemViews ?? [];
        const wholeVotes = new Map();
        const readings = new Map(hints.map(v => [v.at, new Set([v.name, ...v.alternatives])]));
        if (!track.stackName && !views.some(v => v.wholeStack || (v.item.quantity ?? 1) > 1)) {
            for (const { at, wholeSingle } of views) {
                if (!wholeSingle)
                    continue;
                const times = wholeVotes.get(wholeSingle) ?? [];
                times.push(at); // itemViews contains one entry per source frame.
                wholeVotes.set(wholeSingle, times);
                if (!readings.has(at))
                    readings.set(at, new Set());
                readings.get(at).add(wholeSingle);
            }
        }
        const repeated = [...wholeVotes].filter(([, times]) => times.length >= 2);
        if ((hints.length >= 2 || repeated.length) && !track.percentReview && this.catalog?.singleCandidates) {
            const groups = Array.from(readings.values(), group => [...group]);
            const names = groups.flat();
            track.catalogPending = this.catalog.singleCandidates(groups, track.map).then(candidates => {
                if (!this.deferred.includes(track) || track.context !== this.context)
                    return;
                const agreed = repeated.length === 1 && candidates.length === 1 && candidates[0].name === repeated[0][0];
                const matches = candidates.length > 32 ? [] : candidates.filter(c => {
                    if (agreed)
                        return true;
                    if (views.some(v => v.item.name === c.name) && this.labels.some(ref => ref.map === track.map && ref.name === c.name &&
                        new Set(views.filter(v => confirmsCatalogLabel(v, ref)).map(v => v.at)).size >= 2))
                        return true;
                    if (repeated.length > 1)
                        return false;
                    return hints.filter(h => {
                        if (h.name.length !== c.name.length)
                            return false;
                        const scores = catalogGlyphScores(h.cells, c.name);
                        const everyCell = scores.every((score, i) => score >= (names.some(n => n[i] === c.name[i]) ? .32 : .54));
                        return everyCell && scores.reduce((sum, score) => sum + score, 0) / scores.length >= .59;
                    }).length >= 2;
                });
                const match = matches.length === 1 ? matches[0] : undefined;
                this.feedback?.catalog?.({ sequence: track.sequence, name: names[0], map: track.map,
                    canonical: match?.name, itemId: match?.id, candidateIds: candidates.map(c => c.id),
                    sourceTimes: agreed ? repeated[0][1] : [...readings.keys()],
                    wholeReadConflict: repeated.length > 1 ? repeated.map(([name]) => name) : undefined,
                    disputedCells: match && [...match.name].flatMap((c, i) => names.some(n => n[i] !== c) ? [i] : []),
                    status: match ? 'matched' : candidates.length ? 'needs-glyph' : 'not-found' });
                if (!match)
                    return;
                track.catalogName = match.name;
                track.catalogItem = { preset: 'mxdc', id: match.id, sellPrice: match.sellPrice ?? null };
                this.reviewDeferred(this.lastSample ?? at);
            }).catch(() => this.feedback?.catalog?.({ sequence: track.sequence, name: names[0], map: track.map, status: 'lookup-failed' }));
        }
        this.reviewDeferred(at);
    }
    reviewSingleTrack(track, map, at) {
        const reads = track.singleReads, catalog = this.catalog;
        track.reviewingSingle = true;
        track.waitingForLabel = false;
        track.singleReviewMap = map;
        // A preceding exact item lookup can supply the reference for a single-frame insertion.
        const pending = this.admitted.flatMap(entry => entry.track.sequence < track.sequence && entry.track.catalogPending &&
            entry.pickup.kind === 'item' && entry.pickup.name.startsWith(reads[0].observed.slice(0, -1)) ? [entry.track.catalogPending] : []);
        track.catalogPending = Promise.all(pending).then(() => !this.deferred.includes(track) ? { reason: 'lookup-failed' } : reviewSingleNotice(reads, catalog, map, this.exactItems, this.verifiedLabels.filter(ref => ref.continuity === track.continuity && (!map || ref.map === map)), track.sequence, !!track.insertionFrames && track.placement === this.placement))
            .catch(() => ({ reason: 'lookup-failed' })).then(result => {
            if (!this.deferred.includes(track) || track.context !== this.context || track.placement !== this.placement || track.continuity !== this.continuity ||
                track.singleReviewMap !== map || (map && track.catalogMap === null && track.mapRun !== this.mapRun))
                return;
            const matched = result.item && result.name;
            this.feedback?.catalog?.({ sequence: track.sequence, name: reads[0].observed, map, capturedAt: track.firstAt,
                sourceTimes: result.sourceTimes ?? [...new Set(reads.map(r => r.at))], insertionFrames: track.insertionFrames, noticeReview: result.reason,
                candidateIds: result.candidateIds, disputedCells: result.disputedCells,
                canonical: matched, itemId: result.item?.id, referenceSequence: result.referenceSequence, failedNames: result.failedNames,
                status: matched ? 'matched' : result.reason === 'lookup-failed' ? 'lookup-failed' : 'needs-glyph' });
            if (matched) {
                track.catalogName = matched;
                track.catalogItem = result.item;
                track.corroborated = true;
                if (result.item && (result.reason === 'map-and-frames' || result.reason === 'whole-and-body'
                    || result.reason === 'anchored-single' || result.reason === 'later-label')) {
                    const complete = reads.filter(r => r.whole && r.observed === matched);
                    // Keep null-map templates only while the same continuous mapRun is open.
                    if (map || track.mapRun && track.mapRun === this.mapRun) {
                        this.rememberVerifiedFrames(track, map ?? track.mapRun?.map ?? track.map, matched, result.item, complete);
                    }
                }
                this.reviewDeferred(this.lastSample ?? at);
            }
            else if ((map || track.mapRun === this.mapRun || track.insertionFrames && (result.failedNames?.length || result.exactCandidateId))
                && result.reason !== 'conflicting-names' && reads.some(r => r.row?.label)) {
                track.waitingForLabel = true;
                track.exactCandidateId = result.exactCandidateId;
                track.failedNames = result.failedNames;
                this.referencesChanged = true;
                this.reviewDeferred(this.lastSample ?? at);
            }
            else if (map || !track.mapRun || track.mapRun !== this.mapRun) {
                this.deferred.splice(this.deferred.indexOf(track), 1);
                this.discard(track, this.lastSample ?? at, 'ambiguous');
                this.totals.cancelReservation(track.sequence);
                this.changed();
            }
        });
    }
    reviewDeferred(at, finishing = false, continuingRun) {
        // Rows retain only signatures here. Include all retained labels and profiles in the budget.
        const checkNames = this.referencesChanged || finishing;
        this.referencesChanged = false;
        let bytes = 0;
        for (let i = this.deferred.length - 1; i >= 0; i--) {
            const track = this.deferred[i];
            const views = track.itemViews ?? [];
            const size = [...views, ...track.percentViews ?? []].reduce((n, v) => n + v.row.profile.byteLength + (v.row.label?.byteLength ?? 0), 0)
                + (track.singleReads?.reduce((sum, r) => sum + (r.row?.profile.byteLength ?? 0) + (r.row?.label?.byteLength ?? 0), 0) ?? 0)
                + (track.hints?.reduce((sum, h) => sum + h.cells.byteLength, 0) ?? 0)
                + (track.feedbackFrames?.reduce((sum, frame) => sum + frame.pixels.data.byteLength, 0) ?? 0)
                + (track.row.classic?.profile.byteLength ?? 0) + (track.row.classic?.label?.byteLength ?? 0);
            const expired = track.context !== this.context || track.reviewingSingle && track.placement !== this.placement ||
                at - track.firstAt > CATALOG_REVIEW_MS || this.deferred.length - i > 128 || size + bytes > 2 * 1024 * 1024;
            if (track.settled) {
                const saved = track.settled;
                const refs = saved.suggested && checkNames && !expired ? this.labels.filter(ref => ref.map === track.map &&
                    ref.name === saved.suggested && ref.sequence !== track.sequence) : [];
                const fixed = refs.length ? resolveItemName(views, track.map, refs) : null;
                if (fixed && fixed.name === saved.suggested && this.totals.resolveItem(saved.event, fixed.name, saved.catalogItem)) {
                    const event = { ...saved.event, name: fixed.name };
                    this.feedback?.accepted?.(event, saved.ordinal, track.reviews ?? [], saved.issueId, { source: 'recovered', decidedAt: at, templateSequence: refs[0]?.sequence }, undefined, track.firstSlot, 'recovered');
                    if (saved.catalogItem) {
                        this.feedback?.catalog?.({ sequence: event.sequence, name: saved.event.name, canonical: event.name, itemId: saved.catalogItem.id, status: 'matched' });
                    }
                    else
                        this.enrich(event, track.map);
                    this.changed();
                }
                else if (!expired && !finishing) {
                    bytes += size;
                    continue;
                }
                this.deferred.splice(i, 1);
                track.settled = undefined;
                track.reviews = undefined;
                continue;
            }
            let resolved = !expired && track.gcwReview ? track.gcwReview.confirmed : !expired && checkNames && !track.percentReview && !track.reviewingSingle ? resolveItemName(views, track.map, this.labels) : null;
            if (!expired && checkNames && track.waitingForLabel && track.singleReads && track.continuity === this.continuity) {
                const reads = track.singleReads;
                const requireRepeatedGlyphs = !!track.insertionFrames && (!track.singleReviewMap || !!track.failedNames?.length);
                const refs = this.verifiedLabels.filter(ref => {
                    if (ref.sequence === track.sequence || ref.continuity !== track.continuity || ref.at === undefined ||
                        Math.abs(ref.at - track.firstAt) > CATALOG_REVIEW_MS)
                        return false;
                    if (requireRepeatedGlyphs) {
                        if (track.mapRun && track.mapRun !== this.mapRun || track.singleReviewMap && ref.map && ref.map !== track.singleReviewMap)
                            return false;
                        return (ref.item.id === track.exactCandidateId || !!track.failedNames?.includes(ref.name)) && matchesRepeatedName(reads, ref);
                    }
                    return (ref.map === track.singleReviewMap || !track.singleReviewMap && !ref.map)
                        && (!track.exactCandidateId || ref.item.id === track.exactCandidateId) &&
                        reviewLaterLabel(reads, ref);
                });
                const ref = refs[0];
                if (ref && (!track.exactCandidateId || ref.item.id === track.exactCandidateId) && refs.every(other => other.item.id === ref.item.id)) {
                    track.catalogName = ref.name;
                    track.catalogItem = ref.item;
                    track.corroborated = true;
                    this.feedback?.catalog?.({ sequence: track.sequence, capturedAt: track.firstAt, name: reads[0].observed,
                        map: track.singleReviewMap, canonical: ref.name, itemId: ref.item.id, referenceSequence: ref.sequence, sourceTimes: [...new Set(reads.map(r => r.at))],
                        correctionEvidence: 'session-exact', noticeReview: requireRepeatedGlyphs ? 'repeated-name-glyphs' : 'later-label', status: 'matched' });
                }
            }
            if (!expired && track.catalogName) {
                resolved = { kind: 'item', name: track.catalogName, quantity: 1, truncated: false };
                track.nameDecision = { source: 'catalog', decidedAt: at };
            }
            if (!expired && checkNames && track.percentReview && track.percentViews) {
                const old = track.percentViews;
                const matches = this.labels.filter(ref => ref.map === track.map && ref.name.endsWith('%')
                    && old.filter(({ row }) => row.itemSpan !== undefined && Math.abs(row.itemSpan - singleItemWidth(ref.name)) <= 5
                        && row.label && sameClassicLabel(row.label, ref.image)).length >= 2);
                const ref = matches[0];
                if (ref && matches.every(candidate => candidate.name === ref.name)) {
                    resolved = { kind: 'item', name: ref.name, quantity: 1, truncated: false };
                    track.nameDecision = { source: 'recovered', templateSequence: ref.sequence, decidedAt: at };
                }
            }
            if (!resolved && !expired && (!finishing || continuingRun && track.reviewingSingle && track.mapRun === continuingRun)) {
                bytes += size;
                continue;
            }
            this.deferred.splice(i, 1);
            this.trace?.({ kind: 'calibration', at, sequence: track.sequence, map: track.map, name: resolved?.name ?? null, reason: resolved ? 'map' : 'unresolved' });
            if (resolved) {
                track.nameDecision ??= { source: 'recovered', decidedAt: at,
                    templateSequence: this.labels.find(ref => ref.map === track.map && ref.name === resolved.name)?.sequence };
                this.accept(track, resolved);
            }
            else {
                if (track.reviewingSingle && track.singleReads?.length)
                    this.feedback?.catalog?.({
                        sequence: track.sequence, name: track.singleReads[0].observed, map: track.map, noticeReview: 'insufficient-evidence',
                        sourceTimes: [...new Set(track.singleReads.map(r => r.at))], insertionFrames: track.insertionFrames, status: 'needs-glyph',
                    });
                this.discard(track, at, 'ambiguous');
            }
            this.totals.cancelReservation(track.sequence);
            this.changed();
        }
    }
    expire(at) {
        for (const track of this.queue) {
            // The bounded cache limits the wait for inference. A submitted batch is
            // already owned by the OCR engine and is covered by its timeout.
            if (track.state !== 'pending')
                continue;
            const evidenceExpired = at > this.ocrTurn(track).deadline;
            const noSecondView = track.attempts > 0 && !track.best && at - track.lastAt > ROW_HOLD_MS;
            if (!evidenceExpired && !noSecondView)
                continue;
            if (track.singleReads?.length || track.percentViews?.length || (track.hints?.length ?? 0) >= 2 || track.itemViews && resolveItemName(track.itemViews, track.map, this.labels) === null)
                this.deferItem(track, at);
            else if (!track.attempts)
                this.discard(track, at, 'ocr-wait');
            else if (track.suspicious)
                this.discard(track, at, 'unreadable');
            else {
                track.state = 'done';
                this.releaseEvidence(track);
            }
        }
        this.commit();
    }
    enforceBudget(at) {
        // Only pending evidence holds pixels. Visible tracks keep the glyph signatures.
        const bytesOf = (track) => (track.best?.pixels.data.byteLength ?? 0) + (track.alternate?.row.pixels.data.byteLength ?? 0)
            + (track.reserve?.row.pixels.data.byteLength ?? 0);
        let bytes = this.queue.reduce((sum, track) => sum + bytesOf(track), 0);
        let unresolved = this.queue.filter(track => track.state !== 'done').length;
        for (const track of this.queue) {
            if (bytes <= CACHE_MAX_BYTES && unresolved <= 256)
                break;
            if (track.state === 'done')
                continue;
            bytes -= bytesOf(track);
            unresolved--;
            this.discard(track, at, 'overflow');
        }
        this.commit();
    }
    accept(track, pickup) {
        if (pickup.kind === 'item' && pickup.quantity === 1 && !track.catalogItem) {
            const exact = track.singleReads?.filter(r => r.whole && r.observed === pickup.name && r.row?.label);
            if (exact && new Set(exact.map(r => r.at)).size >= 2)
                track.confirmedReads = exact.slice(-2);
        }
        track.singleReads = undefined;
        const oldestPending = Math.min(track.firstAt, this.queue[0]?.firstAt ?? track.firstAt);
        while (this.admitted.length && oldestPending - this.admitted[0].track.lastAt > CATALOG_REVIEW_MS) {
            this.closeMapReview(this.admitted.shift().track, 'expired');
        }
        const fixedGcw = this.id === 'gcw' && track.row.linesBelow !== undefined;
        const duplicate = this.admitted.find(previous => {
            if (previous.track.placement !== track.placement || track.firstAt - previous.track.lastAt > CACHE_MAX_AGE_MS)
                return false;
            const couldHaveScrolled = track.row.linesBelow !== undefined && previous.track.row.linesBelow !== undefined
                && track.row.linesBelow > previous.track.row.linesBelow;
            const near = Math.abs(track.row.y - previous.track.row.y) <= Math.max(track.row.height, previous.track.row.height) * 2;
            if (previous.track.sequence > track.sequence && previous.track.coVisibleWith?.has(track.sequence))
                return false;
            if (fixedGcw && !track.insertion && (couldHaveScrolled || near)
                && pickup.kind === 'item' && pickup.truncated && previous.pickup.kind === 'item' && previous.pickup.truncated
                && pickup.quantity === previous.pickup.quantity && pickup.name.length < previous.pickup.name.length
                && previous.pickup.name.endsWith(pickup.name))
                return true;
            // A broken track can be re-read with the word separator missing.
            // Require upward movement and the same uninterrupted tray, and keep
            // the independent insertion and co-visibility checks below.
            const spacingOnly = fixedGcw && couldHaveScrolled && !track.insertion && !track.repeatedOnScreen
                && previous.track.continuity === track.continuity && track.firstAt - previous.track.lastAt <= ROW_HOLD_MS
                && pickup.kind === 'item' && previous.pickup.kind === 'item' && pickup.quantity === previous.pickup.quantity
                && pickup.truncated === previous.pickup.truncated && pickup.name.replaceAll(' ', '') === previous.pickup.name.replaceAll(' ', '');
            if (!spacingOnly && !samePickup(previous.pickup, pickup))
                return false;
            if (track.row.classic && track.insertion && previous.track.insertion && track.firstAt === previous.track.firstAt)
                return false;
            if (track.row.linesBelow !== undefined && track.firstAt === previous.track.firstAt
                && (!track.corroborated || !previous.track.corroborated))
                return true;
            const later = track.confirmedSlot, earlier = previous.track.confirmedSlot;
            // A fixed notification only moves upward. A later confirmed row below it is a distinct event.
            if (later && earlier && later.at > earlier.at && later.below < earlier.below)
                return false;
            if (track.coVisibleWith?.has(previous.track.sequence) || previous.track.coVisibleWith?.has(track.sequence))
                return false;
            if (track.corroborated && previous.aliases?.some(alias => track.coVisibleWith?.has(alias)))
                return false;
            if (fixedGcw && !track.insertion && !track.repeatedOnScreen && track.firstAt - previous.track.lastAt <= ROW_HOLD_MS)
                return true;
            return !track.insertion && (couldHaveScrolled || near);
        });
        this.trace?.({ kind: 'pickup', at: track.pickupAt ?? track.firstAt, firstAt: track.firstAt, lastAt: track.lastAt,
            slot: track.row.linesBelow, sequence: track.sequence, insertion: track.insertion, corroborated: track.corroborated === true,
            peers: [...(track.coVisibleWith ?? [])], rejected: Boolean(duplicate), pickup });
        if (duplicate) {
            // A confirmed old row can still prove that another equal row was visible beside it.
            if (track.corroborated && samePickup(duplicate.pickup, pickup)) {
                const aliases = duplicate.aliases ??= [];
                aliases.push(track.sequence);
                if (aliases.length > 12)
                    aliases.shift();
            }
            const earlier = duplicate.track.confirmedSlot, later = track.confirmedSlot;
            if (!earlier || !later || earlier.at !== later.at || earlier.below !== later.below) {
                this.reportIssue('ambiguous', track.firstAt, track.lastAt, track.lastAt, track);
                this.totals.gap({ reason: 'ambiguous', startedAt: track.firstAt, endedAt: track.lastAt });
            }
            return;
        }
        const issueId = pickup.kind === 'item' && pickup.quantity === null ? this.reportIssue('quantity', track.firstAt, track.lastAt, Math.max(track.lastAt, track.reviews?.at(-1)?.at ?? 0), track, pickup.name) : undefined;
        const reviews = track.reviews ?? [];
        let templateFrame;
        if (pickup.kind === 'item' && track.templateRows?.length && track.context === this.context) {
            for (const row of track.templateRows) {
                this.labels.push({ sequence: track.sequence, map: track.map, continuity: track.continuity, row, name: pickup.name, image: row.label, pickup, uses: 0 });
                if (this.labels.length > 64)
                    this.labels.shift();
            }
            this.referencesChanged = true;
            templateFrame = track.feedbackFrames?.[0];
            track.templateRows = undefined;
        }
        if (track.nameDecision?.source === 'template' || track.currencyConflict || pickup.kind === 'mesos' && !track.attempts)
            templateFrame = track.feedbackFrames?.[0];
        track.feedbackFrames = undefined;
        track.reviews = undefined;
        this.admitted.push({ track, pickup });
        if (this.admitted.length > 128)
            this.closeMapReview(this.admitted.shift().track, 'capacity');
        const capturedAt = track.pickupAt ?? track.firstAt;
        const event = { ...pickup, sequence: track.sequence, capturedAt };
        track.hints = undefined;
        const shortStack = event.kind === 'item' && event.name.length === 2 && event.quantity !== null && !event.truncated && !!track.shortViews?.length;
        const ordinal = this.totals.add(event, shortStack);
        if (ordinal !== undefined && event.kind === 'mesos')
            this.accounting?.acceptedPickup(capturedAt, event.amount);
        if (ordinal !== undefined)
            this.feedback?.accepted?.(event, ordinal, reviews, issueId, pickup.kind === 'item' ? track.nameDecision ?? { source: 'whole-line' } : undefined, templateFrame, track.firstSlot, track.nameDecision?.source === 'recovered' ? 'recovered' : track.nameDecision?.source === 'template' ? 'template' : track.attempts ? 'ocr' : 'digits');
        if (ordinal !== undefined && event.kind === 'item' && !event.truncated && this.catalog) {
            if (track.catalogItem && track.catalogName === event.name) {
                this.totals.resolveItem(event, event.name, track.catalogItem);
                return;
            }
            if (track.map && track.itemViews?.length && event.quantity === 1 && !track.percentReview && track.nameDecision?.source !== 'recovered') {
                track.settled = { event, ordinal, issueId };
                track.reviews = reviews;
                this.deferred.push(track);
                this.reviewDeferred(this.lastSample ?? capturedAt);
            }
            const catalogMap = track.catalogMap === undefined ? track.map : track.catalogMap;
            if (!catalogMap && track.mapRun && track.mapRun === this.mapRun)
                track.ambiguousItem = { event, ordinal, reviews, issueId };
            track.catalogPending = this.enrich(event, catalogMap, { ordinal, reviews, issueId, slot: track.firstSlot, template: track.nameDecision?.source === 'template' }, track);
            this.retryMapLookup(track);
        }
    }
    rememberExactItem(event, match, track) {
        const source = track?.nameDecision?.source;
        if (this.id !== 'mxdc' || !track || (source && source !== 'whole-line' && source !== 'body')
            || !match.exact || !match.item || match.name !== event.name || !/^\p{Script=Han}{4,}$/u.test(event.name))
            return;
        if (source === 'body' && !track.confirmedReads?.length && !track.itemViews?.some(view => view.wholeSingle === event.name))
            return;
        const prior = this.exactItems.get(match.item.id);
        if (!prior || event.sequence < prior.sequence)
            this.exactItems.set(match.item.id, { name: event.name, sequence: event.sequence });
        if (event.quantity !== 1)
            return;
        const views = track.itemViews?.filter(v => v.wholeSingle === event.name && v.row.label) ?? [];
        this.rememberVerifiedFrames(track, track.mapRun?.map ?? track.map, event.name, match.item, track.confirmedReads ?? views);
        track.confirmedReads = undefined;
    }
    rememberVerifiedFrames(track, map, name, item, views) {
        if (track.context !== this.context || track.continuity !== this.continuity ||
            this.verifiedLabels.some(label => label.sequence === track.sequence))
            return;
        if (new Set(views.map(v => v.at)).size < 2)
            return;
        for (const view of views.filter(v => v.row?.label).slice(-2)) {
            this.verifiedLabels.push({ name, map, sequence: track.sequence, continuity: track.continuity, at: track.firstAt, item, row: view.row });
            if (this.verifiedLabels.length > 64)
                this.verifiedLabels.shift();
            this.referencesChanged = true;
        }
    }
    enrich(event, map, log, trackForMap) {
        const revision = this.revision;
        const cancellation = this.cancellation;
        const mapTimes = map && trackForMap?.mapRun?.map === map
            ? { mapSourceAt: trackForMap.mapRun.recoveredAt, mapResultAt: trackForMap.mapRun.mapResultAt }
            : undefined;
        const shortViews = event.name.length === 2 ? trackForMap?.shortViews : undefined;
        const localRefs = trackForMap ? this.verifiedLabels.filter(ref => ref.sequence < event.sequence &&
            ref.continuity === trackForMap.continuity && (!map || ref.map === map)
            && singleHanSubstitution(event.name, ref.name, 4)) : [];
        const lookup = localRefs.length ? this.catalog?.lookup(event.name, map, shortViews, new Set(localRefs.map(ref => ref.item.id))) :
            shortViews ? this.catalog?.lookup(event.name, map, shortViews) : this.catalog?.lookup(event.name, map);
        return lookup?.catch(() => ({ name: null, status: 'lookup-failed' })).then(match => {
            if (cancellation !== this.cancellation)
                return;
            if (shortViews && (revision !== this.revision || trackForMap?.context !== this.context))
                return;
            if (shortViews && log && !match.item && !match.displayIcon && trackForMap?.shortFrames?.length) {
                this.feedback?.uncertainName?.(event.sequence, log.reviews, trackForMap.shortFrames);
            }
            if (trackForMap)
                trackForMap.shortFrames = undefined;
            this.rememberExactItem(event, match, trackForMap);
            const reference = match.correctionEvidence === 'session-exact' ? localRefs.find(ref => ref.item.id === match.item?.id) :
                match.candidate && this.exactItems.get(match.candidate.id);
            if (match.status === 'needs-glyph' && reference && reference.sequence < event.sequence &&
                reference.name === match.name && singleHanSubstitution(event.name, reference.name)) {
                match = { ...match, item: match.candidate, status: 'verified-alias', correctionEvidence: 'session-exact' };
            }
            let name = event.name;
            const mapMatch = match.status === 'map-confirmed' ? match.candidate : undefined;
            const item = match.item ?? mapMatch;
            const transposedCoin = this.id === 'mxdc' && name === '枫叶会商币' && match.name === '枫叶商会币';
            const canRename = revision === this.revision && (transposedCoin
                ? log && (log.template || new Set(log.reviews.flatMap(r => r.sources.filter(s => s.name === name).map(s => s.sourceAt))).size >= 2)
                : match.status === 'map-confirmed' || match.status === 'verified-alias' || this.id === 'gcw' && match.exact);
            if (match.name && (match.name === name ? item || match.displayIcon : canRename) && this.totals.resolveItem(event, match.name, item, match.displayIcon)) {
                if (log && match.name !== name) {
                    name = match.name;
                    this.feedback?.accepted?.({ ...event, name }, log.ordinal, log.reviews, log.issueId, { source: 'catalog', decidedAt: this.lastSample ?? event.capturedAt }, undefined, log.slot, 'ocr');
                }
                this.changed();
            }
            this.feedback?.catalog?.({ sequence: event.sequence, name: event.name, map, ...mapTimes, canonical: match.name ?? undefined, itemId: (item ?? match.candidate)?.id,
                correctionEvidence: match.correctionEvidence, referenceSequence: match.correctionEvidence === 'session-exact' ? reference?.sequence : undefined,
                candidateIds: match.candidateIds, sourceTimes: shortViews?.map(v => v.sourceAt), queries: match.queries, iconComparison: match.iconComparison, failure: match.failure, capturedAt: event.capturedAt,
                displayIconId: match.displayIcon?.id, mapEvidence: trackForMap?.mapRun && { from: trackForMap.mapRun.from, through: trackForMap.mapRun.through },
                mapEvidenceState: map ? 'confirmed' : !trackForMap?.mapRun ? 'unavailable' : trackForMap.mapRun === this.mapRun ? 'captured' : 'interrupted',
                status: match.status ?? (match.item ? 'matched' : match.name ? 'needs-glyph' : 'not-found') });
            if (trackForMap?.ambiguousItem) {
                if (item && item.sellPrice !== null)
                    trackForMap.ambiguousItem = undefined;
                else if (item)
                    trackForMap.ambiguousItem.ids = [item.id];
                else if (match.exact && match.candidateIds?.length)
                    trackForMap.ambiguousItem.ids = match.candidateIds;
            }
            const i = this.deferred.findIndex(t => t.sequence === event.sequence && t.settled);
            if (i < 0)
                return;
            const track = this.deferred[i];
            if (match.name && match.name !== name) {
                track.settled.suggested = match.name;
                track.settled.catalogItem = match.candidate;
                for (let j = this.labels.length - 1; j >= 0; j--) {
                    if (this.labels[j].name === event.name && this.labels[j].map === map)
                        this.labels.splice(j, 1);
                }
                this.referencesChanged = true;
                this.reviewDeferred(this.lastSample ?? event.capturedAt);
            }
            else {
                this.deferred.splice(i, 1);
                track.reviews = undefined;
                track.settled = undefined;
            }
        }).catch(() => this.feedback?.catalog?.({ sequence: event.sequence, name: event.name, map, status: 'lookup-failed' }));
    }
    retryMapLookup(track) {
        const gap = track.mapRun, pending = track.ambiguousItem;
        if (!gap?.map || gap.recoveredAt === undefined || !pending || !this.catalog)
            return;
        track.ambiguousItem = undefined;
        const { event, ids } = pending;
        const current = () => gap === this.mapRun &&
            Math.max(this.mapAt, gap.through, this.lastSample ?? 0) - event.capturedAt <= CATALOG_REVIEW_MS &&
            this.admitted.some(entry => entry.track === track);
        const diagnostic = { sequence: event.sequence, name: event.name, map: gap.map, capturedAt: event.capturedAt,
            recoveredMapAt: gap.recoveredAt, mapSourceAt: gap.recoveredAt, mapResultAt: gap.mapResultAt, candidateIds: ids, mapEvidence: { from: gap.from, through: gap.through } };
        // The OCR source may precede the pickup even when its result arrived later.
        if (event.capturedAt < gap.from || event.capturedAt > gap.through) {
            this.feedback?.catalog?.({ ...diagnostic, status: 'ambiguous', recoveryDecision: 'outside-map-run' });
            return;
        }
        if (!current()) {
            this.feedback?.catalog?.({ ...diagnostic, status: 'ambiguous', mapEvidenceState: 'expired', recoveryDecision: 'expired' });
            return;
        }
        const lookup = track.shortViews?.length ? this.catalog.lookup(event.name, gap.map, track.shortViews) : this.catalog.lookup(event.name, gap.map);
        const cancellation = this.cancellation;
        const work = lookup.then(match => {
            if (cancellation !== this.cancellation)
                return;
            if (!current()) {
                this.feedback?.catalog?.({ ...diagnostic, status: 'ambiguous', mapEvidenceState: this.mapRun === gap ? 'expired' : 'interrupted',
                    recoveryDecision: this.mapRun === gap ? 'expired' : 'continuity-lost' });
                return;
            }
            const item = match.item;
            // A map may confirm a full-name glyph correction after the initial lookup.
            const corrected = this.id === 'mxdc' && !!match.name && (match.correctionEvidence === 'map-drop' || pickupGlyphAlternates(event.name).includes(match.name) ||
                !!track.shortViews?.length && match.shortNameVerified === true);
            if (match.status !== 'map-confirmed' || !(match.exact && match.name === event.name || corrected) || !item || (ids && !ids.includes(item.id))) {
                this.feedback?.catalog?.({ ...diagnostic, status: match.status === 'lookup-failed' ? match.status : 'ambiguous',
                    recoveryDecision: match.failure ? 'lookup-failed' : 'no-unique-map-match', queries: match.queries, failure: match.failure });
                return;
            }
            this.rememberExactItem(event, match, track);
            if (this.totals.resolveItem(event, match.name, item)) {
                if (corrected)
                    this.feedback?.accepted?.({ ...event, name: match.name }, pending.ordinal, pending.reviews, pending.issueId, { source: 'catalog', decidedAt: this.lastSample ?? event.capturedAt }, undefined, track.firstSlot, 'ocr');
                this.changed();
            }
            this.feedback?.catalog?.({ ...diagnostic, queries: match.queries, status: 'map-confirmed', mapEvidenceState: 'confirmed', recoveryDecision: 'matched', correctionEvidence: match.correctionEvidence, canonical: match.name, itemId: item.id });
        }).catch(() => { if (current())
            this.feedback?.catalog?.({ ...diagnostic, status: 'lookup-failed', recoveryDecision: 'lookup-failed' }); });
        track.catalogPending = Promise.all([track.catalogPending, work]).then(() => { });
        return work;
    }
    independentOfPending(track, earlier) {
        if (!track.pickup || !track.corroborated)
            return false;
        if (track.placement !== earlier.placement || track.coVisibleWith?.has(earlier.sequence)
            || earlier.coVisibleWith?.has(track.sequence))
            return true;
        const kind = earlier.pickup?.kind ?? (earlier.row.classic?.type === 'item' ? 'item'
            : earlier.row.classic?.type === 'currency' ? 'mesos' : undefined);
        return kind !== undefined && kind !== track.pickup.kind;
    }
    commit() {
        const blocked = [];
        let count = 0;
        for (const track of this.queue) {
            if (track.state !== 'done' || (track.pickup && !blocked.every(t => this.independentOfPending(track, t)))) {
                blocked.push(track);
                continue;
            }
            if (track.pickup) {
                for (const pending of blocked)
                    this.totals.reserve(pending.sequence);
                this.accept(track, track.pickup);
            }
            if (!this.deferred.includes(track)) {
                this.totals.cancelReservation(track.sequence);
                track.feedbackFrames = undefined;
                track.reviews = undefined;
            }
            count++;
        }
        if (count) {
            this.queue.splice(0, this.queue.length, ...blocked);
            this.changed();
        }
    }
}
// A,B -> A,B,B can move even when all names have the same width. Both old
// labels must move intact, and A and B must remain distinct in both frames.
function movedCategoryPair(from, to) {
    const label = (row) => row.type === 'item' && row.itemPrefixExtra && row.closed ? row.label : undefined;
    const a = label(from[4]), b = label(from[5]);
    const movedA = label(to[3]), movedB = label(to[4]), fresh = label(to[5]);
    if (!a || !b || !movedA || !movedB || !fresh)
        return false;
    return sameClassicLabel(a, movedA, .88) && sameClassicLabel(b, movedB, .88) && sameClassicLabel(b, fresh)
        && !sameClassicLabel(a, b, .65) && !sameClassicLabel(movedA, movedB, .65);
}
function closedNotice(row) {
    return row.closed && (row.type === 'item' || row.type === 'currency');
}
function sameNotice(a, b) {
    if (a.type !== b.type)
        return false;
    if (a.type === 'item' && a.label && b.label)
        return sameClassicLabel(a.label, b.label, .70);
    if (a.amount && b.amount)
        return a.amount === b.amount;
    return classicSimilarity(a, b) >= .70;
}
function freshClassicSlots(previous, current) {
    const used = [];
    const fresh = [];
    for (let i = 0; i < current.length; i++) {
        const row = current[i];
        if (!closedNotice(row))
            continue;
        const match = previous.findIndex((prior, index) => !used[index] && closedNotice(prior) && sameNotice(prior, row));
        if (match < 0)
            fresh.push(i);
        else
            used[match] = true;
    }
    return fresh;
}
function itemSlots(rows) {
    return rows.flatMap(row => row.classic?.type === 'item' && row.linesBelow !== undefined ? [row.linesBelow] : []);
}
export function isExperienceNotice(text) {
    const compact = text.normalize('NFKC').replace(/\s+/gu, '');
    if (/物品|道具|金币|卡片/u.test(compact))
        return false;
    if (/经验/u.test(compact) && /[+\-]?\d{1,8}/u.test(compact))
        return true;
    if (/(?:奖励|业励)/u.test(compact) && /[+\-]?\d{1,4}/u.test(compact))
        return true;
    return /^(?:获得经验值?|得到经验值|组队加经验)\(\+\d+\)$/u.test(compact);
}
function feedbackFrame(row, sourceAt) {
    return { sourceAt, pixels: row.pixels, slot: row.linesBelow, rect: row.sourceRect, intervalMs: row.intervalMs };
}
function signature({ y, height, glyphs, strokes, linesBelow, classic }) { return { y, height, glyphs, strokes, linesBelow, classic }; }
function trackableDigitCount(row, digits) {
    if (!row.classic || digits < 1 || digits > 9)
        return false;
    const span = (row.pixels.width - Math.ceil(4 * row.classic.scale)) / row.classic.scale;
    return Math.abs(span - (69 + 7 * digits)) <= 2.3;
}
function samePickup(a, b) {
    return a?.kind === 'mesos' && b.kind === 'mesos' ? a.amount === b.amount
        : a?.kind === 'item' && b.kind === 'item' && a.name === b.name && a.quantity === b.quantity && a.truncated === b.truncated;
}
export function confirmCategorySingle(votes) {
    const first = votes[0]?.item;
    return first?.kind === 'item' && first.quantity === 1 && !first.truncated
        && new Set(votes.map(vote => vote.at)).size >= 2 && votes.every(vote => samePickup(vote.item, first)) ? first : null;
}
export function agreePickupSpelling(a, b) {
    if (a?.kind !== 'item' || b?.kind !== 'item' || a.truncated || b.truncated
        || a.quantity !== b.quantity || a.name === b.name)
        return null;
    const aMatches = correctPickupSpelling(a.name) === b.name || pickupSpellingCandidates(a.name).includes(b.name);
    const bMatches = correctPickupSpelling(b.name) === a.name || pickupSpellingCandidates(b.name).includes(a.name);
    return aMatches === bMatches ? null : aMatches ? b : a;
}
function stackTail(row, name) {
    const pixels = row.pixels;
    const visual = row.classic;
    const left = Math.min(pixels.width - 1, Math.round((56 + (visual.itemPrefixExtra ?? 0) + name.length * 12) * visual.scale));
    const width = pixels.width - left;
    const data = new Uint8ClampedArray(width * pixels.height * 4);
    for (let y = 0; y < pixels.height; y++) {
        const end = (y + 1) * pixels.width * 4;
        data.set(pixels.data.subarray(end - width * 4, end), y * width * 4);
    }
    return { ...row, pixels: new ImageData(data, width, pixels.height) };
}
function pickupBatchImage(rows, id, fullRows) {
    const typicalHeight = [...rows].sort((a, b) => a.height - b.height)[Math.floor(rows.length / 2)].height;
    const targetHeight = id === 'mxdc' ? 30 : 24;
    const scale = Math.min(id === 'worlds' ? 1.5 : Math.max(1, targetHeight / typicalHeight), 730 / Math.max(...rows.map(row => row.pixels.width)));
    const padding = 9;
    const scaleOf = (row, index) => row.reviewBody || index >= fullRows ? Math.min(730 / row.pixels.width, 3) : scale;
    const width = Math.ceil(Math.max(...rows.map((row, i) => row.pixels.width * scaleOf(row, i)))) + padding * 2;
    const height = rows.reduce((sum, row, i) => sum + Math.ceil(row.pixels.height * scaleOf(row, i)) + padding * 2, 0);
    const canvas = createDrawingCanvas(width, height), context = getDrawingContext2d(canvas, { willReadFrequently: true });
    context.fillStyle = "#161616";
    context.fillRect(0, 0, width, height);
    const bounds = [];
    let y = 0;
    for (const [i, row] of rows.entries()) {
        const input = createDrawingCanvas(row.pixels.width, row.pixels.height);
        getDrawingContext2d(input).putImageData(row.pixels, 0, 0);
        const rowHeight = Math.ceil(row.pixels.height * scaleOf(row, i));
        const rowWidth = Math.ceil(row.pixels.width * scaleOf(row, i));
        context.drawImage(input, padding, y + padding, rowWidth, rowHeight);
        bounds.push({ top: y, bottom: y + rowHeight + padding * 2 });
        y += rowHeight + padding * 2;
    }
    return { pixels: context.getImageData(0, 0, width, height), bounds };
}
function readLine(reading, bounds) {
    const items = (reading?.items ?? []).flatMap(item => {
        if (!item.polygon.length)
            return [];
        const centerY = item.polygon.reduce((sum, point) => sum + point[1], 0) / item.polygon.length;
        return centerY >= bounds.top && centerY < bounds.bottom ? [{ item, left: Math.min(...item.polygon.map(point => point[0])) }] : [];
    }).sort((a, b) => a.left - b.left);
    return items.length ? { text: items.map(({ item }) => item.text).join(' '), score: Math.min(...items.map(({ item }) => item.confidence)) } : null;
}
