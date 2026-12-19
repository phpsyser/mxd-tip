// Host adapter: bounded diagnostics, without the original site's reporting services.
const counters = new Map(), timings = new Map()
const events = []
function record(type, detail) { events.push({ type, detail, at: Date.now() }); if (events.length > 100) events.shift() }
export const performanceDiagnostics = {
  acquire(key) { counters.set(key, (counters.get(key) ?? 0) + 1); return () => { counters.set(key, (counters.get(key) ?? 1) - 1) } },
  schedulerDelay(expectedAt, now) { timings.set('schedulerDelay', Math.max(0, now - expectedAt)) },
  samplingRecheck(before, after) { record('samplingRecheck', { before, after }) },
  increment(key) { counters.set(key, (counters.get(key) ?? 0) + 1) },
  measure(key, duration) { timings.set(key, duration) },
  beginOperation(key, startedAt = Date.now()) { return status => { timings.set(key, Date.now() - startedAt); if (status) record(key, status) } },
  error(...args) { record('error', args) },
  recognitionTimeout(...args) { record('timeout', args) },
  observeExpAdoptionDelay(ms) { timings.set('expAdoption', ms) },
  observeExpVerification(...args) { record('expVerification', args) },
  setMapConfirmation(state) { record('mapConfirmation', state) },
  breakContinuity(metric, reason) { record('continuity', { metric, reason }) },
  observeMesosAccounting(detail) { record('mesosAccounting', detail) },
}
