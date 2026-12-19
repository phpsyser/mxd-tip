import fs from 'node:fs'
import postcss from 'postcss'
const source = postcss.parse(fs.readFileSync('.reference/styles/267b05e6fa2ef800.css', 'utf8'))
const result = postcss.root()
source.walkRules(rule => {
  if (!rule.selector.includes('.current-map-') || rule.selector.includes('[data-v-') || /\.el-|\.live-|\.has-current-map|\.route-page/.test(rule.selector)) return
  let clone = rule.clone()
  for (let parent = rule.parent; parent && parent.type !== 'root'; parent = parent.parent) {
    if (parent.type === 'atrule') { const wrapper = parent.clone({ nodes: [] }); wrapper.append(clone); clone = wrapper }
  }
  result.append(clone)
})
fs.writeFileSync('src/components/MapCard.original.css', '/* Published fj.need.run DashboardPanel-BM4D2-PJ.css, current-map rules. */\n' + result.toString())
