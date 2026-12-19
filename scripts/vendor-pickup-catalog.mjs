import { readFileSync, writeFileSync } from 'node:fs'
import ts from 'typescript'

const source = readFileSync('.reference/source/services/pickup-catalog.ts', 'utf8')
const ast = ts.createSourceFile('pickup-catalog.ts', source, ts.ScriptTarget.Latest, true)
const names = ['keyName', 'oneLetter', 'pickupCatalog']
const selected = names.map(name => {
  const node = ast.statements.find(node => node.name?.text === name || ts.isVariableStatement(node) && node.declarationList.declarations.some(declaration => declaration.name.getText(ast) === name))
  if (!node) throw Error(`Missing original catalog function: ${name}`)
  return node.getText(ast)
}).join('\n')
const imports = `import { pickupGlyphAlternates, singleHanSubstitution } from '../vendor/maple/pickups/presets.js'
import { pickupSpellingCandidates } from '../vendor/maple/pickups/ocr-words.js'
import { matchShortStack } from '../vendor/maple/pickups/catalog-glyphs.js'
import { mapDrops, search, catalogItem, ambiguousItems, failureOf } from './pickup-data'
`
writeFileSync('src/services/maple-pickup-catalog.js', '// Original fj.need.run catalog matching; transport uses the local static snapshot.\n' + ts.transpileModule(imports + selected, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText)
