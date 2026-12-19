import { locateMxdcLayout } from './layout-locator.js'
// Already called inside the application's dedicated vision worker.
export async function locateMxdcLayoutAsync(frame, metrics, options) {
  return locateMxdcLayout(frame, metrics, options)
}
