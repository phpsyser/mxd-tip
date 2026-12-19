// Original fj.need.run catalog matching; transport uses the local static snapshot.
import { pickupGlyphAlternates, singleHanSubstitution } from '../vendor/maple/pickups/presets.js';
import { pickupSpellingCandidates } from '../vendor/maple/pickups/ocr-words.js';
import { matchShortStack } from '../vendor/maple/pickups/catalog-glyphs.js';
import { mapDrops, search, catalogItem, ambiguousItems, failureOf } from './pickup-data';
const keyName = (name) => name.normalize('NFKC').replace(/[’‘]/g, "'").trim().toLowerCase();
function oneLetter(a, b) {
    return a.length >= 3 && a.length === b.length && [...a].filter((ch, i) => ch !== b[i]).length === 1;
}
export function pickupCatalog(preset) {
    return {
        mapItems: map => mapDrops(preset, map),
        async fragmentItems(fragment) {
            const page = await search(preset, fragment);
            return page.complete ? page.rows : [];
        },
        async singlePrefixDrops(prefix, map) {
            return (await mapDrops(preset, map)).filter(row => row.name.length === prefix.length + 1 && row.name.startsWith(prefix));
        },
        prefetch(map) { void mapDrops(preset, map).catch(() => { }); },
        async singleCandidates(readings, map) {
            if (preset !== 'mxdc' || readings.length < 2)
                return [];
            const names = [...new Set(readings.flat())];
            const near = (row) => names.some(name => name.length === row.name.length &&
                [...name].filter((ch, i) => ch !== row.name[i]).length <= Math.max(0, Math.min(2, name.length - 3)));
            const drops = map ? (await mapDrops(preset, map).catch(() => [])).filter(near) : [];
            if (drops.length)
                return drops;
            const fragments = new Set();
            for (const name of names)
                for (const size of [3, 2]) {
                    for (let i = name.length - size; i >= 0; i--) {
                        const part = name.slice(i, i + size);
                        if (readings.filter(frame => frame.some(other => other.includes(part))).length >= 2)
                            fragments.add(part);
                    }
                }
            const queries = [...fragments].sort((a, b) => b.length - a.length)
                .filter((part, i, all) => !all.slice(0, i).some(longer => longer.includes(part))).slice(0, 2);
            const found = new Map();
            for (const part of queries) {
                const page = await search(preset, part);
                if (!page.complete)
                    return [];
                for (const row of page.rows)
                    if (near(row))
                        found.set(row.id, row);
            }
            return [...found.values()];
        },
        async lookup(name, map, shortStack, verifiedIds) {
            if (!name.trim() || name.length > 80)
                return { name: null };
            let mapFailure;
            const drops = map ? await mapDrops(preset, map).catch(error => {
                mapFailure = failureOf(error, 'map-drops');
                return [];
            }) : [];
            const queries = [];
            try {
                const match = await matchRows(name, drops, queries, verifiedIds);
                if (preset === 'mxdc' && shortStack?.length && match.status === 'not-found' && drops.length) {
                    const candidates = drops.filter(row => /^\p{Script=Han}{2}$/u.test(row.name));
                    const candidateIds = [...new Set(candidates.map(row => row.id))];
                    const canonical = matchShortStack([...new Set(candidates.map(row => row.name))], shortStack);
                    const selected = candidates.filter(row => row.name === canonical);
                    if (selected.length && new Set(selected.map(row => row.id)).size === 1) {
                        return { name: canonical, item: await catalogItem(preset, selected[0], drops), status: 'map-confirmed', shortNameVerified: true, candidateIds, queries };
                    }
                    match.candidateIds = candidateIds;
                    if (candidateIds.length)
                        match.status = 'needs-glyph';
                }
                match.queries = queries;
                if (mapFailure && !match.failure)
                    match.failure = mapFailure;
                return match;
            }
            catch (error) {
                return { name: null, queries, status: 'lookup-failed', failure: failureOf(error, 'item-search') };
            }
        },
    };
    async function matchRows(name, drops, queries, verifiedIds) {
        async function read(query, source) {
            const page = await search(preset, query).catch(error => {
                queries.push({ source, query, pages: 0, ids: [], outcome: 'failed' });
                throw error;
            });
            queries.push({ query, source, pages: page.pages, ids: page.rows.filter(row => source === 'fragment'
                    ? oneLetter(keyName(name), keyName(row.name)) : [row.name, row.nameEn].some(n => n && keyName(n) === keyName(query))).map(row => row.id),
                outcome: page.limited ? 'page-limit' : !page.complete ? 'invalid-rows' : page.rows.length ? 'complete' : 'empty' });
            return page;
        }
        const lookup = keyName(name);
        const incomplete = (rows) => ({ name: null, status: 'ambiguous',
            candidateIds: [...new Set(rows.map(row => row.id))], failure: { stage: 'item-search', reason: 'incomplete-page' } });
        const names = (row) => [row.nameEn, row.name].filter((n) => !!n);
        const sameName = (row) => names(row).some(n => keyName(n) === lookup);
        // Long single-character substitutions go through the complete original
        // and fragment lookups below, even for a known OCR confusion.
        const corrected = new Set(preset === 'mxdc' ? pickupGlyphAlternates(name).filter(alias => !singleHanSubstitution(name, alias)) : []);
        if (preset === 'mxdc' && name === '枫叶会商币')
            corrected.add('枫叶商会币');
        const exactDrops = drops.filter(sameName);
        const local = exactDrops.length ? exactDrops : drops.filter(row => corrected.has(row.name));
        if (drops.length)
            queries.push({ source: 'map', query: name, pages: 1, ids: local.map(row => row.id), outcome: local.length ? 'complete' : 'empty' });
        if (local.length && new Set(local.map(row => row.id)).size === 1) {
            const row = local[0];
            const canonical = names(row).find(n => keyName(n) === lookup) ?? row.name;
            return { name: canonical, exact: !!exactDrops.length, item: await catalogItem(preset, row, drops), status: 'map-confirmed' };
        }
        if (local.length && !exactDrops.length) {
            if (new Set(local.map(row => row.name)).size === 1)
                return ambiguousItems(preset, local[0].name, local, false);
            return { name: null, candidateIds: local.map(row => row.id), status: 'ambiguous' };
        }
        const result = await read(name, 'original');
        const exact = result.rows.filter(sameName);
        if (result.complete && !exact.length && !local.length) {
            const correctedRows = [];
            let complete = true;
            for (const alias of corrected) {
                const page = await read(alias, 'corrected');
                correctedRows.push(...page.rows.filter(row => row.name === alias));
                complete &&= page.complete;
            }
            if (!complete)
                return incomplete(correctedRows);
            if (new Set(correctedRows.map(row => row.name)).size > 1)
                return { name: null, status: 'ambiguous', candidateIds: correctedRows.map(row => row.id) };
            exact.push(...correctedRows);
        }
        if (exact.length || local.length) {
            const canonical = exact.flatMap(names).find(n => keyName(n) === lookup) ?? exact[0]?.name ?? local[0].name;
            if (!result.complete)
                return { ...incomplete(exact), name: canonical };
            const exactSpelling = keyName(canonical) === lookup;
            if (local.length)
                return ambiguousItems(preset, canonical, [...local, ...exact], exactSpelling);
            // GCW map drops can have only a Chinese name. Join the English matches by item ID.
            const onMap = exact.filter(row => drops.some(drop => drop.id === row.id));
            const candidates = onMap.length ? onMap : exact;
            if (new Set(candidates.map(row => row.id)).size !== 1)
                return ambiguousItems(preset, canonical, candidates, exactSpelling);
            return { name: canonical, exact: exactSpelling, item: await catalogItem(preset, candidates[0], drops), status: onMap.length ? 'map-confirmed' : exactSpelling ? 'matched' : 'verified-alias' };
        }
        // A fragment may find several caps. Only consider complete searches and a unique ID.
        if (!result.complete)
            return incomplete([]);
        if (preset === 'mxdc' && verifiedIds?.size) {
            const near = drops.filter(row => singleHanSubstitution(name, row.name, 4));
            const row = near[0];
            if (row && near.every(other => other.id === row.id && other.name === row.name) && verifiedIds.has(row.id)) {
                return { name: row.name, item: await catalogItem(preset, row, drops), status: 'verified-alias', correctionEvidence: 'session-exact' };
            }
        }
        const wordMatches = new Map();
        for (const spelling of pickupSpellingCandidates(name)) {
            const page = await read(spelling, 'corrected');
            const rows = page.rows.filter(row => names(row).some(alias => keyName(alias) === keyName(spelling)));
            if (!page.complete)
                return incomplete(rows);
            for (const row of rows)
                wordMatches.set(row.id, { row, name: spelling });
        }
        if (wordMatches.size > 1)
            return { name: null, status: 'ambiguous', candidateIds: [...wordMatches.keys()] };
        if (wordMatches.size === 1) {
            const { row, name } = wordMatches.values().next().value;
            return { name, item: await catalogItem(preset, row, drops), status: 'verified-alias' };
        }
        if (name.length < 3)
            return { name: null, status: 'not-found' };
        const candidates = new Map();
        function consider(rows) {
            for (const row of rows)
                for (const alias of names(row))
                    if (oneLetter(lookup, keyName(alias)))
                        candidates.set(row.id, { row, alias });
        }
        consider(drops);
        const cut = Math.ceil(name.length / 2);
        let fragmentsComplete = true;
        for (const piece of new Set([name.slice(0, cut), name.slice(cut)])) {
            if (piece.length < 2)
                continue;
            const fragment = await read(piece, 'fragment');
            fragmentsComplete &&= fragment.complete;
            consider(fragment.rows);
        }
        if (!fragmentsComplete)
            return incomplete([...candidates.values()].map(entry => entry.row));
        if (candidates.size !== 1)
            return { name: null, candidateIds: [...candidates.keys()], status: candidates.size ? 'ambiguous' : 'not-found' };
        const { row, alias } = candidates.values().next().value;
        const candidate = await catalogItem(preset, row, drops);
        if (preset === 'mxdc' && singleHanSubstitution(name, alias) && drops.some(drop => drop.id === row.id)) {
            return { name: alias, item: candidate, status: 'map-confirmed', correctionEvidence: 'map-drop' };
        }
        return { name: alias, candidate, status: 'needs-glyph' };
    }
}
