import fs from 'node:fs'
import postcss from 'postcss'

// Preserve the published map dossier rules; exclude leaderboard-only controls.
const classes = new Set(['rank-dossier', 'rank-dossier-section', 'rank-dossier-identity', 'rank-dossier-art-frame', 'rank-dossier-art', 'rank-dossier-kicker-row', 'rank-kicker-pill', 'rank-dossier-title', 'rank-dossier-identity-body', 'rank-dossier-meta', 'rank-dossier-location', 'rank-efficiency-card', 'rank-card-header', 'rank-kicker', 'rank-subkicker', 'rank-catalog-section', 'rank-catalog-loading', 'rank-dossier-error', 'rank-dossier-note', 'rank-rack', 'rank-rack-empty-box', 'rank-rack-empty', 'rank-rack-grid', 'rank-rack-slot', 'rank-entity-trigger', 'rank-slot-card', 'rank-rack-thumb', 'rank-rack-icon', 'rank-rack-meta', 'rank-rack-name', 'rank-rack-caption', 'rank-drop-category', 'rank-page', 'is-drop', 'is-drops', 'has-drop-rate'])
const sheet = postcss.parse(fs.readFileSync('.reference/styles/127a748d6278f0c9.css', 'utf8'))
sheet.walkRules(rule => {
  const selectors = rule.selectors.filter(selector => !selector.includes(':root') && [...selector.matchAll(/\.([a-zA-Z][\w-]*)/g)].every(match => classes.has(match[1])))
  if (!selectors.length) { rule.remove(); return }
  rule.selectors = selectors.map(selector => `.map-detail-drawer ${selector}`)
})
sheet.walkAtRules(rule => { if (rule.name === 'keyframes' || !rule.nodes?.length) rule.remove() })
fs.writeFileSync('src/components/MapDossier.original.css', '/* Published fj.need.run map dossier styles, scoped to the React host. */\n' + sheet.toString())
