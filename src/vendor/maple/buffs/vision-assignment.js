// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { overlap } from './vision-scale.js';
// Rectangular Hungarian assignment. Each target also has an unmatched column.
// Re-solving with an edge removed measures global ambiguity, not a greedy race.
function solve(weights, forbidden) {
    const n = weights.length, m = weights[0]?.length ?? 0, u = Array(n + 1).fill(0), v = Array(m + 1).fill(0), p = Array(m + 1).fill(0), way = Array(m + 1).fill(0);
    for (let i = 1; i <= n; i++) {
        p[0] = i;
        let j0 = 0;
        const min = Array(m + 1).fill(Infinity), used = Array(m + 1).fill(false);
        do {
            used[j0] = true;
            const i0 = p[j0];
            let delta = Infinity, j1 = 0;
            for (let j = 1; j <= m; j++)
                if (!used[j]) {
                    const cost = forbidden?.[0] === i0 - 1 && forbidden[1] === j - 1 ? 1000 : -weights[i0 - 1][j - 1];
                    const cur = cost - u[i0] - v[j];
                    if (cur < min[j]) {
                        min[j] = cur;
                        way[j] = j0;
                    }
                    if (min[j] < delta) {
                        delta = min[j];
                        j1 = j;
                    }
                }
            for (let j = 0; j <= m; j++)
                if (used[j]) {
                    u[p[j]] += delta;
                    v[j] -= delta;
                }
                else
                    min[j] -= delta;
            j0 = j1;
        } while (p[j0]);
        do {
            const j1 = way[j0];
            p[j0] = p[j1];
            j0 = j1;
        } while (j0);
    }
    const columns = Array(n).fill(-1);
    for (let j = 1; j <= m; j++)
        if (p[j])
            columns[p[j] - 1] = j - 1;
    return { columns, score: columns.reduce((sum, j, i) => sum + weights[i][j], 0) };
}
export function assignCandidates(ids, pools, score, seeds = {}) {
    const slots = [];
    for (const id of [...ids].sort())
        for (const box of pools[id] ?? []) {
            const matches = slots.map((slot, i) => slot.some(other => overlap(box, other) > .25) ? i : -1).filter(i => i >= 0);
            const merged = [box, ...matches.flatMap(i => slots[i])];
            for (const i of matches.reverse())
                slots.splice(i, 1);
            slots.push(merged);
        }
    const choices = ids.map(id => slots.map(slot => (pools[id] ?? []).filter(box => slot.some(other => overlap(box, other) > .25)).sort((a, b) => score(id, b) - score(id, a))[0]));
    const weights = choices.map((row, i) => [...row.map(box => box ? score(ids[i], box) - .7 + (seeds[ids[i]] && overlap(box, seeds[ids[i]]) > .5 ? .005 : 0) : -1000), ...ids.map(() => 0)]);
    const best = solve(weights), out = {};
    ids.forEach((id, i) => {
        const j = best.columns[i], box = choices[i][j];
        if (!box) {
            out[id] = { reason: 'unmatched' };
            return;
        }
        const alternative = solve(weights, [i, j]);
        const ambiguous = best.score - alternative.score < .035;
        out[id] = ambiguous ? { ambiguous: true, reason: 'assignment-ambiguous' } : { box, reason: 'identity-assigned' };
    });
    return out;
}
