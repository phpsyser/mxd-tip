import fs from 'node:fs'
import ts from 'typescript'
import postcss from 'postcss'

const text = fs.readFileSync('.reference/source/ui/session-items.ts', 'utf8')
const ast = ts.createSourceFile('session-items.ts', text, ts.ScriptTarget.Latest, true)
const names = ['badgeQuantity', 'pickupAmount', 'groupPickupItems', 'pickupValuation']
const code = names.map(name => {
  const node = ast.statements.find(node => node.name?.text === name)
  if (!node) throw new Error(`Missing ${name}`)
  return node.getText(ast)
}).join('\n')
fs.writeFileSync('src/domain/maple-loot.js', '// Published fj.need.run grouping, quantity labels and bigint valuation.\n' + ts.transpileModule(`import { pickupGroupKey, repairedCatalogIds } from '../vendor/maple/pickups/summary.js'\n${code}`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText)
const types = fs.readFileSync('.reference/source/pickups/types.ts', 'utf8')
fs.writeFileSync('src/vendor/maple/pickups/types.d.ts', ts.transpileDeclaration(types, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText)
const files = ['PickupStats', 'LootTable']
const css = files.map(file => fs.readFileSync(`.reference/source/components/${file}.vue`, 'utf8').match(/<style scoped>([\s\S]*?)<\/style>/)[1]).join('\n')
const styles = postcss.parse(css)
styles.walkRules(rule => {
  if (rule.parent.type === 'atrule' && rule.parent.name === 'keyframes') return
  rule.selectors = rule.selectors.map(selector => `.pickup-ui ${selector.trim()}`)
})
fs.writeFileSync('src/components/PickupCard.original.css', '/* Published fj.need.run PickupStats.vue and LootTable.vue styles, scoped to the React host. */\n' + styles.toString())
const dialog = postcss.parse(fs.readFileSync('.reference/styles/255e5520a65af2cf.css', 'utf8'))
dialog.walkRules(rule => {
  if (rule.parent.type === 'atrule' && rule.parent.name === 'keyframes') return
  if (!/metric-detail-dialog|loot-dialog-tabs|loot-total|valuation-detail|loot-recent|loot-scroll/.test(rule.selector) || /el-scrollbar|el-dialog__|loot-fade/.test(rule.selector)) { rule.remove(); return }
  rule.selector = rule.selector.replace(/\.el-dialog\.metric-detail-dialog/g, '.pickup-dialog-host .ant-modal-container').replace(/\.metric-detail-dialog/g, '.pickup-dialog-host')
  rule.selectors = rule.selectors.map(part => part.includes('.pickup-dialog-host') ? part : `.pickup-dialog-host ${part}`)
})
dialog.walkAtRules(rule => { if (rule.name === 'keyframes' && !rule.params.startsWith('loot-') || !rule.nodes?.length) rule.remove() })
fs.appendFileSync('src/components/PickupCard.original.css', '\n/* Published loot dialog, with Ant Design container selectors. */\n' + dialog.toString())
