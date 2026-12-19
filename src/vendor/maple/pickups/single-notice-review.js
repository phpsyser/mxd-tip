// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { fitsSingleItem, hasPercentSuffix, hasStackUnit, matchesNameCells, visibleNameCells } from './item-calibration.js';
import { classicPickupText, correctPickupSpelling, singleHanSubstitution } from './presets.js';
export function singleRead(row, at, text, body, unitReads) {
    const visual = row.classic;
    if (visual?.type !== 'item' || !visual.closed || visual.itemSpan === undefined)
        return;
    const length = Math.round((visual.itemSpan - 61) / 12);
    if (length < 4 || length > 24 || !fitsSingleItem(visual, length))
        return;
    // The tray already located an item prefix and its closing stroke. Pale text
    // can lose the opening bracket or turn the closing shadow into a second mark.
    const match = /^\p{Script=Han}{1,3}物品[(【]*(\p{Script=Han}{2,24})([)】\]!]+1?)?$/u.exec(classicPickupText(text, visual.itemPrefixExtra));
    if (!match || match[1].length > length || match[1].length < length - 2 || hasPercentSuffix(visual))
        return;
    const observed = correctPickupSpelling(match[1]), whole = !!match[2] && observed.length === length;
    const read = { at, row: visual, length, observed, whole, spellingCorrected: observed !== match[1],
        body: body && correctPickupSpelling(body.normalize('NFKC').trim().replace(/^[(【]+|[)】]+$/gu, '')) };
    if (!hasStackUnit(row))
        return read;
    // Never let a possible stack vote in ordinary single-item or template review.
    unitReads?.push(read);
}
function differences(a, b) {
    return [...a].flatMap((ch, i) => ch === b[i] ? [] : [i]);
}
// Only whole-line OCR from independent captures can supply letters. A crop of
// the same frame cannot provide the missing vote or resolve a quantity conflict.
function complementaryEvidence(reads, drops) {
    const frames = new Map();
    for (const read of reads) {
        if (read.disputedUnit || /[\d%％×]/u.test(read.body ?? ''))
            return;
        if (!read.whole)
            continue;
        if (read.spellingCorrected || read.observed.length !== read.length ||
            frames.has(read.at) && frames.get(read.at) !== read.observed)
            return;
        frames.set(read.at, read.observed);
    }
    const names = [...new Set(frames.values())];
    if (frames.size < 3 || names.length < 2)
        return;
    const candidates = drops.flatMap(({ id, name }) => {
        if (!names.every(text => singleHanSubstitution(text, name, 4)))
            return [];
        // With one substitution per name, different error positions guarantee
        // that every character was read correctly in at least one source frame.
        const cells = new Set(names.flatMap(text => differences(name, text)));
        return cells.size >= 2 ? [{ id, name, cells: [...cells].sort((a, b) => a - b) }] : [];
    });
    if (candidates.length)
        return { candidates, names, sourceTimes: [...frames.keys()] };
}
// A final Han character can resemble 个. Require a prior intact name and two
// independent retry frames that agree on every cell, including the disputed one.
export function checkDisputedUnit(clean, unit, name, wholeAt) {
    if (!clean.row || !unit.row || clean.length !== name.length || unit.length !== name.length ||
        wholeAt >= Math.min(clean.at, unit.at) || clean.at === unit.at ||
        !/^\p{Script=Han}+$/u.test(name) || name.endsWith('个'))
        return;
    const prefix = name.slice(0, -1);
    if (clean.observed !== prefix && unit.observed !== prefix)
        return;
    if ([clean, unit].some(r => r.observed.length !== prefix.length || differences(prefix, r.observed).length > 1 ||
        /[\d%]/u.test(r.body ?? '')))
        return;
    const cells = [...name].map((_, i) => i);
    if (visibleNameCells(unit.row, name, cells) && matchesNameCells(clean.row, { name, map: null, row: unit.row }, cells)) {
        clean.disputedUnit = { name, wholeAt, unitAt: unit.at };
    }
}
function fullName(read, name) {
    return read.body === name || read.observed === name && (read.whole ||
        !!read.row?.closed && fitsSingleItem(read.row, name.length));
}
function supportsName(read, name, exact, map) {
    if ([read.observed, read.body].some(text => text?.length === name.length && differences(text, name).length <= 1))
        return true;
    // A missing last character needs an independent view of its actual strokes.
    return read.observed === name.slice(0, -1) && !!read.row && exact.some(other => other.at !== read.at && other.row &&
        matchesNameCells(read.row, { map, name, row: other.row }, [name.length - 1]));
}
export function reviewLaterLabel(reads, ref) {
    if (reads.some(r => r.length !== ref.name.length))
        return false;
    const exact = reads.filter(r => fullName(r, ref.name));
    const cells = [...ref.name].map((_, i) => i);
    // One intact OCR result must not disable the two-frame glyph check when
    // a second OCR result drops multiple characters.
    if (new Set(reads.filter(r => r.row && matchesNameCells(r.row, ref, cells)).map(r => r.at)).size >= 2)
        return true;
    if (!exact.length)
        return false;
    // Session-continuous glyph recovery still works while map-name OCR is briefly unavailable.
    const votes = reads.filter(r => supportsName(r, ref.name, exact, ref.map ?? ''));
    const positions = [...new Set(votes.flatMap(r => differences(ref.name, r.observed)))];
    return new Set(votes.map(r => r.at)).size >= 2 && votes.some(r => r.row &&
        matchesNameCells(r.row, ref, positions.length ? positions : cells));
}
// During a catalog outage, require the name and its disputed strokes on the same two source frames.
export function matchesRepeatedName(reads, ref) {
    if (reads.some(read => read.length !== ref.name.length))
        return false;
    const disputed = new Set();
    for (const read of reads) {
        for (const text of [read.observed, read.body]) {
            if (text?.length !== ref.name.length)
                continue;
            for (const index of differences(ref.name, text))
                disputed.add(index);
        }
    }
    const cells = disputed.size ? [...disputed] : [...ref.name].map((_, index) => index);
    const votes = reads.filter(read => read.whole && read.observed === ref.name && read.row &&
        matchesNameCells(read.row, ref, cells));
    return new Set(votes.map(read => read.at)).size >= 2;
}
export async function reviewSingleNotice(reads, catalog, map, known, labels, sequence, insertion) {
    const insufficient = { reason: 'insufficient-evidence' };
    const conflict = { reason: 'conflicting-names' };
    const length = reads[0]?.length;
    if (!length || reads.some(r => r.length !== length))
        return insufficient;
    const refs = labels.filter(r => r.sequence < sequence);
    const lookups = new Map();
    const failedNames = new Set();
    async function lookupName(name) {
        const cached = lookups.get(name);
        if (cached)
            return cached;
        const match = await catalog.lookup(name, null).catch(() => ({ name: null, status: 'lookup-failed' }));
        lookups.set(name, match);
        if (match.failure || match.status === 'lookup-failed')
            failedNames.add(name);
        return match;
    }
    const drops = map && catalog.mapItems ? await catalog.mapItems(map).catch(() => []) : [];
    if (map && drops.length) {
        const near = drops.filter(drop => drop.name.length === length && reads.some(r => [r.observed, r.body].some(text => text?.length === length && differences(text, drop.name).length <= 2)));
        const retry = reads.find(read => read.disputedUnit);
        if (retry?.disputedUnit) {
            const { name, wholeAt, unitAt } = retry.disputedUnit;
            const candidates = drops.filter(drop => drop.name.length === length && differences(name, drop.name).length <= 2);
            const winner = candidates[0];
            if (candidates.length === 1 && winner?.name === name && near.every(drop => drop.id === winner.id)
                && !reads.some(r => r.whole && r.observed !== name)) {
                const match = await catalog.lookup(name, map).catch(() => null);
                if (match?.exact && match.name === name && match.item?.id === winner.id && !match.failure &&
                    match.status !== 'ambiguous' && match.status !== 'lookup-failed') {
                    return { reason: 'map-and-frames', name, item: match.item, sourceTimes: [wholeAt, retry.at, unitAt] };
                }
            }
        }
        const winners = new Map();
        let ambiguousMapName = false;
        for (const drop of near) {
            const { name } = drop;
            const exact = reads.filter(r => fullName(r, name));
            if (!exact.length)
                continue;
            const disputed = [...new Set(near.filter(other => other.id !== drop.id)
                    .flatMap(other => differences(name, other.name)))];
            const votes = reads.filter(r => supportsName(r, name, exact, map));
            if (new Set(votes.map(r => r.at)).size < 2)
                continue;
            if (disputed.length) {
                const independent = new Set(exact.map(read => read.at)).size >= 2 &&
                    exact.some(read => read.row && visibleNameCells(read.row, name, disputed));
                const reference = votes.some(read => read.row && refs.some(ref => ref.item.id === drop.id &&
                    matchesNameCells(read.row, ref, disputed)));
                const distinguished = near.filter(other => other.id !== drop.id).every(other => differences(name, other.name).some(i => new Set(votes.filter(r => r.row && visibleNameCells(r.row, name, [i]) && (r.observed[i] === name[i] || r.body?.[i] === name[i]))
                    .map(r => r.at)).size >= 2));
                if (!independent && !reference && !distinguished) {
                    ambiguousMapName = true;
                    continue;
                }
            }
            if (near.some(other => other.id !== drop.id && (other.name === name ||
                reads.some(r => (r.whole && r.observed === other.name) || r.body === other.name)))) {
                ambiguousMapName = true;
                continue;
            }
            winners.set(drop.id, drop);
        }
        if (winners.size === 1) {
            const winner = [...winners.values()][0];
            const match = await catalog.lookup(winner.name, map).catch(() => null);
            // Repeated intact names can also identify an off-map drop.
            const alternatives = new Set(reads.filter(r => r.whole && r.observed !== winner.name).map(r => r.observed));
            for (const alternative of alternatives) {
                const full = reads.filter(r => (r.whole && r.observed === alternative) || r.body === alternative);
                if (new Set(full.map(r => r.at)).size < 2)
                    continue;
                const other = await lookupName(alternative);
                if (other.exact || other.status === 'ambiguous')
                    return conflict;
            }
            if (!failedNames.size && match?.exact && match.item?.id === winner.id)
                return { reason: 'map-and-frames', name: winner.name, item: match.item };
        }
        if (winners.size > 1 || ambiguousMapName)
            return conflict;
    }
    const votesByName = new Map();
    for (const read of reads) {
        if (read.observed.length !== length)
            continue;
        const votes = votesByName.get(read.observed) ?? new Set();
        if (read.whole)
            votes.add(read.at);
        votesByName.set(read.observed, votes);
    }
    const names = [...votesByName.entries()].sort((a, b) => b[1].size - a[1].size).map(([name]) => name);
    const real = new Map();
    for (const name of names) {
        const match = await lookupName(name);
        if (match.status === 'ambiguous')
            return conflict;
        if (match.exact && match.item && match.name === name)
            real.set(match.item.id, { name, item: match.item });
    }
    if (failedNames.size) {
        if (real.size > 1)
            return conflict;
        return { reason: 'lookup-failed', failedNames: [...failedNames], exactCandidateId: real.keys().next().value };
    }
    for (const { name, item } of real.values()) {
        const votes = reads.filter(r => r.whole && r.observed === name);
        if (reads.some(r => r.whole && [...name].filter((ch, i) => r.observed[i] !== ch).length > 1))
            return conflict;
        if (real.size > 1) {
            if ([...real.keys()].some(id => !refs.some(ref => ref.item.id === id)))
                return conflict;
            const disputed = [...name].flatMap((ch, i) => [...real.values()].some(v => v.name[i] !== ch) ? [i] : []);
            const matches = [...real.values()].filter(v => refs.some(ref => ref.item.id === v.item.id &&
                new Set(reads.filter(r => r.row && matchesNameCells(r.row, ref, disputed)).map(r => r.at)).size >= 2));
            if (matches.length !== 1 || matches[0].item.id !== item.id)
                continue;
        }
        if (new Set(votes.map(r => r.at)).size >= 2 && reads.some(r => r.body === name))
            return { reason: 'whole-and-body', name, item };
        if (insertion && real.size === 1 && names.length === 1) {
            const ref = refs.find(ref => ref.item.id === item.id && reads.some(r => r.observed === name && r.row && matchesNameCells(r.row, ref, [...name].map((_, i) => i))));
            if (ref)
                return { reason: 'anchored-single', name, item, referenceSequence: ref.sequence };
        }
    }
    if (real.size > 1)
        return conflict;
    if (real.size === 1)
        return { ...insufficient, exactCandidateId: [...real.keys()][0] };
    if (map && insertion && drops.length && reads.length >= 3) {
        const evidence = complementaryEvidence(reads, drops);
        if (evidence) {
            const { candidates, names, sourceTimes } = evidence;
            const candidateIds = [...new Set(candidates.map(c => c.id))];
            const { id, name, cells: disputedCells } = candidates[0];
            if (candidateIds.length !== 1 || candidates.some(c => c.name !== name))
                return { ...conflict, candidateIds, sourceTimes };
            // Reuse the complete off-map lookups above. A different real item or
            // another catalog correction must never be overwritten by map evidence.
            for (const original of names) {
                const other = lookups.get(original);
                if (!other || other.exact || other.status !== 'not-found' &&
                    !(other.status === 'needs-glyph' && other.name === name && other.candidate?.id === id))
                    return insufficient;
            }
            const detail = { candidateIds, disputedCells, sourceTimes };
            const match = await catalog.lookup(name, map).catch(() => null);
            if (!match || match.failure || match.status === 'lookup-failed')
                return { ...detail, reason: 'lookup-failed' };
            if (!match.exact || match.status === 'ambiguous' || match.name !== name || match.item?.id !== id)
                return { ...detail, ...conflict };
            return { ...detail, reason: 'complementary-frames', name, item: match.item };
        }
    }
    // A short notice can lose its first glyph against a bright background. Check
    // both the missing cell and the independently read suffix before expanding it.
    if (map && drops.length && catalog.fragmentItems && reads.every(r => r.observed.length < length)) {
        const suffixes = [...new Set(reads.filter(r => r.observed.length === length - 1).map(r => r.observed))];
        const candidates = drops.filter(drop => drop.name.length === length && suffixes.includes(drop.name.slice(1)));
        if (candidates.length > 1)
            return conflict;
        const candidate = candidates[0];
        if (candidate) {
            const { name, id } = candidate, suffix = name.slice(1);
            const paired = reads.some(a => a.observed === suffix && a.row && visibleNameCells(a.row, name, [0]) && reads.some(b => b.at !== a.at && b.row &&
                b.observed.length >= length - 2 && suffix.includes(b.observed) &&
                matchesNameCells(b.row, { name, map, row: a.row }, [0])));
            if (paired) {
                const items = (await catalog.fragmentItems(suffix)).filter(item => item.name === suffix ||
                    item.name.length === length && item.name.includes(suffix));
                if (items.some(item => item.id !== id || item.name !== name))
                    return conflict;
                if (items.length) {
                    const match = await catalog.lookup(name, map);
                    if (match.exact && match.item?.id === id)
                        return { reason: 'map-and-frames', name, item: match.item };
                }
            }
        }
    }
    const prefix = reads[0].observed.slice(0, length - 1);
    if (!reads.every(r => r.observed.startsWith(prefix)) || reads.some(r => r.whole))
        return insufficient;
    const candidates = new Map();
    for (const [id, prior] of known)
        if (prior.sequence < sequence && prior.name.length === length && prior.name.startsWith(prefix))
            candidates.set(id, prior.name);
    if (map && catalog.singlePrefixDrops)
        for (const row of await catalog.singlePrefixDrops(prefix, map))
            candidates.set(row.id, row.name);
    if (candidates.size !== 1)
        return candidates.size ? conflict : insufficient;
    const [id, name] = [...candidates][0];
    const ref = refs.find(ref => ref.item.id === id && reads.some(r => r.row && matchesNameCells(r.row, ref, [length - 1])));
    if (!ref)
        return insufficient;
    const match = await catalog.lookup(name, map);
    if (match.failure || match.status === 'lookup-failed')
        return { reason: 'lookup-failed' };
    return match.exact && match.item?.id === id && match.name === name
        ? { reason: 'last-character', name, item: match.item, referenceSequence: ref.sequence } : insufficient;
}
