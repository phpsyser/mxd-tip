import ts from 'typescript'
import fs from 'node:fs'
import path from 'node:path'
const root = path.resolve('.reference/source')
const modules = new Map(), missing = new Set()
const excluded = new Set(['services/ocr-engine.ts', 'services/performance-diagnostics.ts', 'services/ocr-resource-manifest.ts', 'presets/mxdc/layout-worker-client.ts', 'services/debug-capture.ts'])
let bundle = ts.createSourceFile('bundle.js', fs.readFileSync('.reference/layout-locator.js', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
let jsonNames = { P: 'presets/artale/layout-templates', B: 'presets/mxdc/layout-templates', Fn: 'presets/mxdc/compact-layout-templates', In: 'presets/mxdc/single-row-unit', J: 'presets/gcw/layout-templates' }
function literal(node) {
  if (ts.isNumericLiteral(node)) return Number(node.text)
  if (ts.isStringLiteralLike(node)) return node.text
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) return -literal(node.operand)
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literal)
  if (ts.isObjectLiteralExpression(node)) return Object.fromEntries(node.properties.map(p => [p.name.text, literal(p.initializer)]))
  throw new Error(`Nonliteral in template: ${node.getText(bundle).slice(0, 60)}`)
}
function extract(node) {
  if (ts.isVariableDeclaration(node) && jsonNames[node.name.getText(bundle)]) {
    const file = path.join(root, jsonNames[node.name.getText(bundle)] + '.json')
    const value = ts.isCallExpression(node.initializer) ? node.initializer.expression.expression : node.initializer
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(literal(value)))
  }
  ts.forEachChild(node, extract)
}
extract(bundle)
bundle = ts.createSourceFile('live.js', fs.readFileSync('.reference/live.js', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
jsonNames = { Ni: 'pickups/classic-digits', Pi: 'pickups/classic-five-six', Ki: 'pickups/classic-experience', qi: 'pickups/classic-prefixes', No: 'consumables/compressed-glyphs' }
extract(bundle)
function visit(relative) {
  if (modules.has(relative) || excluded.has(relative)) return
  const file = path.join(root, relative)
  if (!fs.existsSync(file)) { missing.add(relative); return }
  if (relative.endsWith('.json')) { modules.set(relative, fs.readFileSync(file, 'utf8')); return }
  const source = fs.readFileSync(file, 'utf8')
  const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, removeComments: false } }).outputText
  modules.set(relative, output)
  const ast = ts.createSourceFile(relative, output, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  for (const statement of ast.statements) {
    if (!(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) || !statement.moduleSpecifier) continue
    const specifier = statement.moduleSpecifier.text
    if (!specifier.startsWith('.') && !specifier.startsWith('@/')) continue
    let resolved = specifier.startsWith('@/') ? specifier.slice(2) : path.posix.normalize(path.posix.join(path.posix.dirname(relative), specifier))
    if (!path.posix.extname(resolved)) resolved += '.ts'
    visit(resolved)
  }
}
visit('presets/mxdc/index.ts')
visit('pickups/tracker.ts')
visit('pickups/summary.ts')
visit('pickups/placement.ts')
visit('pickups/map-evidence.ts')
visit('chat/vision.ts')
visit('chat/messages.ts')
visit('chat/locate.worker.ts')
visit('buffs/vision-core.js')
visit('buffs/tracker.ts')
visit('buffs/number-bank.json')
visit('consumables/vision.ts')
visit('consumables/digits.ts')
visit('core/session-engine.ts')
visit('core/game-state-engine.ts')
visit('core/reading-validator.ts')
visit('services/auxiliary-ocr.ts')
visit('services/frame-scheduler.ts')
visit('services/video-frame-source.ts')
visit('ui/experience-readout.ts')
visit('ui/exp-rate-chart.ts')
visit('ui/journey-chart-navigation.ts')
visit('ui/journey-chart-presentation.ts')
visit('core/live-insights.ts')
visit('core/performance-settings.ts')
console.log('Modules', modules.size, 'Missing', [...missing])
fs.writeFileSync('.reference/module-list.json', JSON.stringify([...modules.keys()], null, 2))
if (missing.size) process.exit(1)
for (let [relative, output] of modules) {
  const target = path.join('src/vendor/maple', relative.replace(/\.ts$/, '.js'))
  if (!relative.endsWith('.json')) {
    output = output.replace(/(from\s+["'])([^"']+)(["'])/g, (all, start, specifier, end) => {
      if (!specifier.startsWith('.') && !specifier.startsWith('@/')) return all
      const resolved = specifier.startsWith('@/') ? specifier.slice(2) : path.posix.normalize(path.posix.join(path.posix.dirname(relative), specifier))
      let result = path.posix.relative(path.posix.dirname(relative), resolved)
      if (!result.startsWith('.')) result = './' + result
      if (!path.posix.extname(result)) result += '.js'
      return start + result + end
    })
    output = '// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.\n' + output
  }
  fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, output)
}
