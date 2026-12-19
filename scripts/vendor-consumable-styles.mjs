import fs from 'node:fs'
import postcss from 'postcss'

const text = fs.readFileSync('.reference/source/components/ConsumablePanel.vue', 'utf8')
const css = text.match(/<style scoped>([\s\S]*?)<\/style>/)[1]
const source = postcss.parse(css)
source.walkRules(rule => {
  if (/medicine-hover|is-just-saved|data-theme|medicine-tip|medicine-kbd|medicine-gaps|medicine-edit-input/.test(rule.selector)) { rule.remove(); return }
  rule.selector = rule.selector.replace(/:deep\(([^)]+)\)/g, '$1').replace(/\.item-icon/g, '.medicine-icon')
})
source.walkAtRules(rule => { if (rule.name === 'keyframes' && rule.params !== 'medicine-edit-enter') rule.remove(); else if (!rule.nodes?.length) rule.remove() })
source.walkComments(comment => comment.remove())
fs.writeFileSync('src/components/ConsumableStrip.original.css', '/* Published fj.need.run ConsumablePanel.vue styles; retained host selectors. */\n' + source.toString())
