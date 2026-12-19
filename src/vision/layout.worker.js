import { locateMxdcLayout } from '../vendor/maple/presets/mxdc/layout-locator.js'

self.onmessage = ({ data: { id, frame, metrics, hint } }) => {
  try {
    const result = locateMxdcLayout(frame, metrics, { hint, deadlineAt: Date.now() + 6000, mesosBudgetMs: 1500 })
    self.postMessage({ id, result })
  } catch (error) {
    self.postMessage({ id, error: error.name === 'TimeoutError' ? '自动定位超时，请在识别校准中框选游戏内容区。' : error.message })
  }
}
