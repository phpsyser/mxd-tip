// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { jobIdentities, normalizeJobText, resolveJobIdentity } from './job-name.js';
export const rankJobOptions = jobIdentities.map(({ jobKey, rankName }) => ({ jobKey, jobName: rankName }));
export const gcwJobNames = {
    '100': 'Warrior',
    '110': 'Fighter',
    '120': 'Page',
    '130': 'Spearman',
    '200': 'Magician',
    '210': 'Wizard (Fire/Poison)',
    '220': 'Wizard (Ice/Lightning)',
    '230': 'Cleric',
    '300': 'Bowman',
    '310': 'Hunter',
    '320': 'Crossbowman',
    '400': 'Thief',
    '410': 'Assassin',
    '420': 'Bandit',
    '111': 'Crusader',
    '121': 'White Knight',
    '131': 'Dragon Knight',
    '211': 'Mage (Fire/Poison)',
    '221': 'Mage (Ice/Lightning)',
    '231': 'Priest',
    '311': 'Ranger',
    '321': 'Sniper',
    '411': 'Hermit',
    '421': 'Chief Bandit',
};
function normalizeGcwJobName(value) {
    return normalizeJobText(value).replace(/\s*([()/])\s*/g, '$1').toLowerCase();
}
const gcwJobsByName = new Map(Object.entries(gcwJobNames).map(([jobKey, jobName]) => [normalizeGcwJobName(jobName), { jobKey, jobName }]));
// First-advancement names observed in GCW screenshots.
gcwJobsByName.set('swordsman', gcwJobsByName.get('warrior'));
gcwJobsByName.set('archer', gcwJobsByName.get('bowman'));
export const normalizeRankJobName = normalizeJobText;
export function matchRankJob(value, presetId = 'mxdc') {
    const job = resolveJobIdentity(value);
    if (presetId === 'gcw') {
        const englishJob = value ? gcwJobsByName.get(normalizeGcwJobName(value)) : undefined;
        if (englishJob)
            return englishJob;
        const jobName = job && gcwJobNames[job.jobKey];
        return job && jobName ? { jobKey: job.jobKey, jobName } : null;
    }
    return job ? { jobKey: job.jobKey, jobName: job.rankName } : null;
}
